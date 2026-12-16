import {
  normalizeStudyPlanDraft,
  slidesSchema,
  studyPlanRequestSchema,
  studyPlanSchema,
  studyProgressSchema,
  topicRequestSchema,
  type StudyPlanRecord,
  type StudyPlanRequest,
} from '@az/shared';
import type express from 'express';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireActiveAccount } from '../../middleware/auth';
import type { AiService } from '../ai/ai.service';
import { audit } from '../audit/audit';

const MAX_PLANS = 20;

const PLAN_INSTRUCTIONS = `Você é um orientador de estudos para estudantes do ensino médio.
Monte um plano de estudos semanal com base no pedido em <dados>.
Devolva JSON {"title","summary","weeks":[{"week":1,"focus","tasks":[{"subject","topic","hours","kind"}],"resources":[{"kind","provider","title","query"}]}]}.
Regras:
- Exatamente o número de semanas pedido ("semanas"), numeradas a partir de 1.
- A soma de "hours" de cada semana deve ficar perto de "horas_por_semana" (nunca acima).
- Use só as matérias pedidas; dê mais tempo às listadas em "prioridade".
- "topic" é um tópico concreto do conteúdo (ex.: "Leis de Newton", "Funções do 2º grau"), não genérico.
- "kind": "study" (conteúdo novo), "review" (revisão) ou "practice" (exercícios). Intercale revisões.
- No máximo 6 tarefas por semana. "summary" em 2 a 3 frases explicando a lógica do plano.
- "resources": 1 a 3 indicações por semana sobre os tópicos dela. "kind": "video" ou "course".
  "provider": "youtube" (videoaulas), "khan_academy" (aulas e exercícios), "coursera" ou "edx" (cursos).
  "title": o que o aluno vai encontrar (ex.: "Videoaula: Leis de Newton com exercícios").
  "query": termo de busca curto e específico no idioma do aluno (ex.: "leis de newton aula ensino médio").
  NUNCA escreva URLs nem invente nomes de canais ou cursos específicos.
- Considere o "objetivo" (curso/vestibular) e as "observacoes" quando houver.
Escreva no idioma indicado em "idioma".`;

const EXPLAIN_INSTRUCTIONS = `Você é um professor do ensino médio. Explique o tópico em <dados> de forma curta e clara.
Estrutura: "## Ideia central" (2 a 4 frases), "## Passo a passo" (lista), "## Exemplo" (um exemplo resolvido curto)
e "## Erros comuns" (lista curta). No máximo 350 palavras. Seja correto; se o tópico for ambíguo,
explique o sentido mais comum no ensino médio. Escreva no idioma indicado em "idioma".`;

const SLIDES_INSTRUCTIONS = `Você cria material de revisão em slides para estudantes do ensino médio.
Sobre o tópico em <dados>, devolva JSON {"slides":[{"title","bullets":[...]}]} com 4 a 7 slides,
cada um com 2 a 5 frases curtas: definição, fórmulas ou regras, exemplo, erros comuns e um resumo final.
Escreva no idioma indicado em "idioma".`;

/** Geração presa além disso (ex.: servidor reiniciou no meio) é dada como falha. */
const STALE_MINUTES = 10;

interface PlanRow {
  id: string;
  request: unknown;
  plan: unknown;
  done: string[];
  status: 'pending' | 'ready' | 'failed';
  error_code: string | null;
  created_at: Date;
}
const PLAN_COLUMNS = 'id, request, plan, done, status, error_code, created_at';

function toRecord(r: PlanRow): StudyPlanRecord | null {
  const request = studyPlanRequestSchema.safeParse(r.request);
  if (!request.success) return null;
  const base = { id: r.id, request: request.data, createdAt: r.created_at.toISOString() };
  if (r.status === 'pending') return { ...base, status: 'pending' };
  if (r.status === 'failed')
    return { ...base, status: 'failed', errorCode: r.error_code ?? 'AI_FAILED' };
  const plan = studyPlanSchema.safeParse(r.plan);
  if (!plan.success) return null;
  return { ...base, status: 'ready', plan: plan.data, done: r.done };
}

const localeOf = (req: express.Request) =>
  z
    .enum(['pt', 'en', 'es'])
    .catch('pt')
    .parse((req.body as { locale?: unknown } | undefined)?.locale);

const topicCacheKey = (subject: string, topic: string, locale: string) => [
  subject.trim().toLowerCase(),
  topic.trim().toLowerCase(),
  locale,
];

export function studyRouter(deps: AppDeps, ai: AiService, aiLimit: express.RequestHandler): Router {
  const r = Router();
  r.use(requireActiveAccount);

  r.get('/plans', async (req, res) => {
    const auth = authOf(req);
    const rows = await deps.db.asUser(auth.userId, async (c) => {
      // Usa a própria visão do aluno (RLS) para achar gerações presas e marcá-las como falha.
      const stale = (
        await c.query<{ id: string }>(
          `select id from public.study_plans where user_id = $1 and status = 'pending'
           and created_at < now() - make_interval(mins => $2)`,
          [auth.userId, STALE_MINUTES],
        )
      ).rows.map((r) => r.id);
      if (stale.length) {
        await deps.db.system((s) =>
          s.query(
            `update public.study_plans set status = 'failed', error_code = 'AI_FAILED'
             where id = any($1::uuid[]) and status = 'pending'`,
            [stale],
          ),
        );
      }
      return (
        await c.query<PlanRow>(
          `select ${PLAN_COLUMNS} from public.study_plans where user_id = $1 order by created_at desc`,
          [auth.userId],
        )
      ).rows;
    });
    res.json({ items: rows.map(toRecord).filter(Boolean) });
  });

  /**
   * Cria o registro "pending" e responde na hora (202). A IA roda em segundo plano, porque
   * planos longos com modelos lentos passam do tempo máximo do proxy (Vercel) e o aluno
   * veria erro mesmo com o plano sendo criado.
   */
  r.post('/plans', aiLimit, async (req, res) => {
    const auth = authOf(req);
    const input = parseInput(studyPlanRequestSchema, req.body);
    const priority = z
      .array(z.string().trim().min(1).max(80))
      .max(12)
      .catch([])
      .parse((req.body as { priority?: unknown }).priority);
    const locale = localeOf(req);
    if (!ai.available) throw new AppError('AI_UNAVAILABLE', { status: 503 });

    const row = await deps.db.asUser(auth.userId, async (c) => {
      const counts = (
        await c.query<{ total: string; pending: string }>(
          `select count(*) as total, count(*) filter (where status = 'pending') as pending
           from public.study_plans where user_id = $1`,
          [auth.userId],
        )
      ).rows[0]!;
      if (Number(counts.total) >= MAX_PLANS)
        throw new AppError('VALIDATION_FAILED', { fields: ['limit'] });
      if (Number(counts.pending) > 0)
        throw new AppError('VALIDATION_FAILED', { status: 409, fields: ['pending'] });
      return (
        await c.query<PlanRow>(
          `insert into public.study_plans (user_id, request, status) values ($1, $2, 'pending')
           returning ${PLAN_COLUMNS}`,
          [auth.userId, JSON.stringify(input)],
        )
      ).rows[0]!;
    });
    res.status(202).json(toRecord(row));

    void generatePlan(row.id, auth.userId, req.ipHash ?? null, input, priority, locale);
  });

  async function generatePlan(
    id: string,
    userId: string,
    ipHash: string | null,
    input: StudyPlanRequest,
    priority: string[],
    locale: string,
  ) {
    try {
      const plan = await ai.runJson({
        userId,
        tier: 'strong',
        task: 'study_plan',
        instructions: PLAN_INSTRUCTIONS,
        data: {
          semestre: input.semester,
          objetivo: input.goal,
          horas_por_semana: input.weeklyHours,
          semanas: input.weeks,
          materias: input.subjects,
          prioridade: priority,
          observacoes: input.notes,
          idioma: locale,
        },
        // Corrige desvios pequenos do modelo; o schema continua sendo a palavra final.
        schema: z.preprocess(normalizeStudyPlanDraft, studyPlanSchema),
        maxTokens: 8000,
      });
      // Normaliza: semanas em ordem e numeração contínua, mesmo se a IA repetir números.
      const weeks = [...plan.weeks]
        .sort((a, b) => a.week - b.week)
        .slice(0, input.weeks)
        .map((w, i) => ({ ...w, week: i + 1 }));
      await deps.db.system(async (c) => {
        await c.query(
          `update public.study_plans set plan = $2, status = 'ready', error_code = null
           where id = $1 and status = 'pending'`,
          [id, JSON.stringify({ ...plan, weeks })],
        );
        await audit(c, {
          actorId: userId,
          action: 'study_plan.created',
          targetType: 'study_plan',
          targetId: id,
          ipHash,
        });
      });
    } catch (err) {
      const code = err instanceof AppError ? err.code : 'INTERNAL';
      if (!(err instanceof AppError))
        deps.logger.error({ err }, 'plano de estudos: falha inesperada');
      await deps.db
        .system((c) =>
          c.query(
            `update public.study_plans set status = 'failed', error_code = $2
             where id = $1 and status = 'pending'`,
            [id, code],
          ),
        )
        .catch((e: unknown) =>
          deps.logger.error({ err: e }, 'plano de estudos: falha ao gravar erro'),
        );
    }
  }

  r.patch('/plans/:id', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(z.object({ id: z.uuid() }), req.params);
    const { done } = parseInput(studyProgressSchema, req.body);
    const n = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (
          await c.query(
            "update public.study_plans set done = $2 where id = $1 and status = 'ready'",
            [id, JSON.stringify([...new Set(done)])],
          )
        ).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  r.delete('/plans/:id', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(z.object({ id: z.uuid() }), req.params);
    const n = await deps.db.asUser(
      auth.userId,
      async (c) => (await c.query('delete from public.study_plans where id = $1', [id])).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  r.post('/slides', aiLimit, async (req, res) => {
    const auth = authOf(req);
    const input = parseInput(topicRequestSchema, req.body);
    const locale = localeOf(req);
    const result = await ai.runJson({
      userId: auth.userId,
      tier: 'fast',
      task: 'slides',
      instructions: SLIDES_INSTRUCTIONS,
      data: { materia: input.subject, topico: input.topic, idioma: locale },
      schema: slidesSchema,
      maxTokens: 4000,
      // Tópico escolar genérico, sem dado pessoal: compartilhado entre alunos por 30 dias.
      cache: { key: topicCacheKey(input.subject, input.topic, locale), ttlHours: 24 * 30 },
    });
    res.json(result);
  });

  /**
   * Explicação em streaming (Server-Sent Events). Cada evento traz {"d": trecho};
   * termina com "event: done" ou "event: error" + {"code"}. Erros antes do 1º trecho
   * voltam como JSON normal, com status HTTP.
   */
  r.post('/explain', aiLimit, async (req, res) => {
    const auth = authOf(req);
    const input = parseInput(topicRequestSchema, req.body);
    const locale = localeOf(req);
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) abort.abort();
    });

    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      res.status(200);
      res.setHeader('content-type', 'text/event-stream; charset=utf-8');
      res.setHeader('cache-control', 'no-cache, no-transform');
      res.setHeader('x-accel-buffering', 'no');
      res.flushHeaders();
    };
    try {
      await ai.streamText({
        userId: auth.userId,
        tier: 'fast',
        task: 'explain',
        instructions: EXPLAIN_INSTRUCTIONS,
        data: { materia: input.subject, topico: input.topic, idioma: locale },
        // Folga para modelos que raciocinam antes de responder (o raciocínio conta no limite).
        maxTokens: 4000,
        // "v2": ignora explicações cortadas que entraram no cache antes da checagem de corte.
        cache: {
          key: ['v2', ...topicCacheKey(input.subject, input.topic, locale)],
          ttlHours: 24 * 30,
        },
        signal: abort.signal,
        onDelta: (d) => {
          start();
          res.write(`data: ${JSON.stringify({ d })}\n\n`);
        },
      });
      if (abort.signal.aborted) return;
      if (!started) throw new AppError('AI_FAILED', { status: 502 });
      res.write('event: done\ndata: {}\n\n');
      res.end();
    } catch (err) {
      if (!started) throw err;
      const code = err instanceof AppError ? err.code : 'AI_FAILED';
      res.write(`event: error\ndata: ${JSON.stringify({ code })}\n\n`);
      res.end();
    }
  });

  return r;
}
