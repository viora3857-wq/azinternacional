import {
  savedUniversitySchema,
  universitySchema,
  universitySearchResultSchema,
  universitySearchSchema,
  type University,
} from '@az/shared';
import type express from 'express';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireActiveAccount } from '../../middleware/auth';
import type { AiService } from '../ai/ai.service';

const INSTRUCTIONS = `Você ajuda estudantes do ensino médio a pesquisar faculdades e cursos.
Com base no pedido em <dados>, devolva JSON {"results": [...]} com até 6 opções reais e relevantes.
Cada item: {"name","country","city"|null,"course","destination":"brazil"|"abroad","subjects":[matérias principais do curso],
"cutoff": {"value": número, "exam": "ENEM"|"SAT"|outro} | null, "tuition": {...}, "durationYears": número|null,
"studentProfile": "perfil de aluno buscado em 2 a 3 frases, citando as provas e testes que mais influenciam a admissão nessa área e instituição e o que eles avaliam",
"keyExams": [até 5 provas/testes que mais pesam na admissão, do mais ao menos importante, cada um com o peso ou a etapa quando souber; ex.: "ENEM (peso maior em Matemática)", "Vestibular próprio (Fuvest)", "SAT", "TOEFL", "Redação/essays"],
"boostExams": [até 5 provas, olimpíadas ou certificações opcionais que fortalecem o currículo para esse curso/instituição; ex.: "OBMEP", "Olimpíada Brasileira de Física", "AP Calculus", "Cambridge C1 Advanced"],
"volunteering": "se trabalho voluntário conta na admissão, que tipo e quantas horas costumam ser valorizadas" | null quando não pesa ou não souber,
"scholarships": [tipos de bolsa ou auxílio que a instituição aceita; ex.: "ProUni", "FIES", "Cotas da Lei 12.711", "Bolsa por mérito", "Need-based financial aid", "Auxílio permanência"],
"difficulty": inteiro 1 a 10 (dificuldade de admissão)}.
Inclua só itens que você conhece para essa instituição; em caso de dúvida, use lista vazia ou null. Nunca invente bolsas nem números de horas.
Regras de "tuition": {"kind":"amount","amount":número,"currency":"BRL"|"USD"|...,"period":"month"|"year"} quando souber o valor;
{"kind":"free"} para instituição pública gratuita; {"kind":"not_found"} quando não souber. Nunca invente um valor.
Nota de corte desconhecida: null. Escreva textos no idioma indicado em "idioma".`;

interface SavedRow {
  id: string;
  data: University;
  created_at: Date;
}

export function universitiesRouter(
  deps: AppDeps,
  ai: AiService,
  aiLimit: express.RequestHandler,
): Router {
  const r = Router();
  r.use(requireActiveAccount);

  r.post('/search', aiLimit, async (req, res) => {
    const auth = authOf(req);
    const input = parseInput(universitySearchSchema, req.body);
    const normalized = input.query.toLowerCase().replace(/\s+/g, ' ');
    const result = await ai.runJson({
      userId: auth.userId,
      tier: 'fast',
      task: 'universities',
      instructions: INSTRUCTIONS,
      data: { busca: input.query, destino: input.destination, idioma: input.locale },
      schema: universitySearchResultSchema,
      maxTokens: 5000,
      // Busca genérica, sem dado pessoal: pode ser compartilhada entre alunos por 7 dias.
      cache: { key: [normalized, input.destination, input.locale], ttlHours: 24 * 7 },
    });
    res.json(result);
  });

  r.get('/saved', async (req, res) => {
    const auth = authOf(req);
    const saved = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (
          await c.query<SavedRow>(
            `select id, data, created_at from public.saved_universities where user_id = $1 order by created_at desc`,
            [auth.userId],
          )
        ).rows,
    );
    res.json({
      items: saved
        .map((s) => ({ row: s, parsed: universitySchema.safeParse(s.data) }))
        .filter((x) => x.parsed.success)
        .map(({ row, parsed }) => ({
          id: row.id,
          university: parsed.data!,
          createdAt: row.created_at.toISOString(),
        })),
    });
  });

  r.post('/saved', async (req, res) => {
    const auth = authOf(req);
    const { university } = parseInput(savedUniversitySchema, req.body);
    const row = await deps.db.asUser(auth.userId, async (c) => {
      const count = await c.query('select 1 from public.saved_universities where user_id = $1', [
        auth.userId,
      ]);
      if ((count.rowCount ?? 0) >= 30)
        throw new AppError('VALIDATION_FAILED', { fields: ['limit'] });
      return (
        await c.query<{ id: string }>(
          'insert into public.saved_universities (user_id, data) values ($1, $2) returning id',
          [auth.userId, JSON.stringify(university)],
        )
      ).rows[0]!;
    });
    res.status(201).json({ id: row.id });
  });

  r.delete('/saved/:id', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(z.object({ id: z.uuid() }), req.params);
    const n = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (await c.query('delete from public.saved_universities where id = $1', [id])).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  return r;
}
