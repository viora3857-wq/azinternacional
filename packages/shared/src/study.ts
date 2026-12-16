import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);

/** O que o aluno pede ao gerar um plano. */
export const studyPlanRequestSchema = z.object({
  semester: text(60),
  goal: z.string().trim().max(200).default(''),
  weeklyHours: z.number().int().min(2).max(40),
  weeks: z.number().int().min(4).max(20),
  subjects: z.array(text(80)).min(1).max(12),
  notes: z.string().trim().max(300).default(''),
});
export type StudyPlanRequest = z.infer<typeof studyPlanRequestSchema>;

export const STUDY_TASK_KINDS = ['study', 'review', 'practice'] as const;

export const studyTaskSchema = z.object({
  subject: text(80),
  topic: text(140),
  hours: z.number().min(0.25).max(20),
  kind: z.enum(STUDY_TASK_KINDS),
});
export type StudyTask = z.infer<typeof studyTaskSchema>;

/**
 * Plataformas aceitas para indicações. A IA NUNCA fornece URL (modelos inventam links);
 * ela sugere título e termo de busca, e o link é montado aqui para a busca da plataforma.
 */
export const RESOURCE_PROVIDERS = ['youtube', 'khan_academy', 'coursera', 'edx'] as const;
export type ResourceProvider = (typeof RESOURCE_PROVIDERS)[number];

const SEARCH_URLS: Record<ResourceProvider, string> = {
  youtube: 'https://www.youtube.com/results?search_query=',
  khan_academy: 'https://pt.khanacademy.org/search?page_search_query=',
  coursera: 'https://www.coursera.org/search?query=',
  edx: 'https://www.edx.org/search?q=',
};

export const studyResourceSchema = z.object({
  kind: z.enum(['video', 'course']),
  provider: z.enum(RESOURCE_PROVIDERS),
  title: text(140),
  query: text(120),
});
export type StudyResource = z.infer<typeof studyResourceSchema>;

export function resourceUrl(r: Pick<StudyResource, 'provider' | 'query'>): string {
  return SEARCH_URLS[r.provider] + encodeURIComponent(r.query);
}

/** Formato que a IA deve devolver. Validado antes de qualquer uso ou gravação. */
export const studyPlanSchema = z.object({
  title: text(120),
  summary: text(600),
  weeks: z
    .array(
      z.object({
        week: z.number().int().min(1).max(20),
        focus: text(160),
        tasks: z.array(studyTaskSchema).min(1).max(8),
        resources: z.array(studyResourceSchema).max(4).default([]),
      }),
    )
    .min(1)
    .max(20),
});
export type StudyPlan = z.infer<typeof studyPlanSchema>;

/** Chave estável de uma tarefa dentro do plano, usada no progresso. */
export const taskKey = (week: number, index: number) => `${week}-${index}`;

export const studyProgressSchema = z.object({
  done: z.array(z.string().regex(/^\d{1,2}-\d$/)).max(200),
});

/** Pedido de explicação ou de slides de um tópico. Sem dado pessoal: pode ir para cache. */
export const topicRequestSchema = z.object({
  subject: text(80),
  topic: text(140),
});
export type TopicRequest = z.infer<typeof topicRequestSchema>;

export const slidesSchema = z.object({
  slides: z
    .array(
      z.object({
        title: text(120),
        bullets: z.array(text(240)).min(1).max(6),
      }),
    )
    .min(3)
    .max(10),
});
export type Slides = z.infer<typeof slidesSchema>;

/** Limite de tamanho da explicação em texto corrido (caracteres). */
export const EXPLANATION_MAX_CHARS = 8000;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const KIND_ALIASES: Record<string, StudyTask['kind']> = {
  study: 'study',
  estudo: 'study',
  estudio: 'study',
  learn: 'study',
  review: 'review',
  revisao: 'review',
  revisão: 'review',
  repaso: 'review',
  practice: 'practice',
  exercicios: 'practice',
  exercícios: 'practice',
  ejercicios: 'practice',
  exercise: 'practice',
  exercises: 'practice',
};

/**
 * Corrige desvios pequenos e seguros da IA antes da validação (listas longas demais,
 * textos acima do limite, tipo de tarefa com outro nome, horas fora da faixa).
 * Não inventa conteúdo: tarefa sem tópico ou matéria é descartada, e o schema
 * continua decidindo se o resultado é aceitável.
 */
export function normalizeStudyPlanDraft(raw: unknown): unknown {
  const root = obj(raw);
  const weeks = arr(root.weeks)
    .slice(0, 20)
    .map((w, i) => {
      const week = obj(w);
      const tasks = arr(week.tasks)
        .map((t) => {
          const task = obj(t);
          const hours = Number(task.hours);
          return {
            subject: str(task.subject, 80),
            topic: str(task.topic, 140),
            hours: Number.isFinite(hours) ? Math.min(20, Math.max(0.25, hours)) : 1,
            kind: KIND_ALIASES[str(task.kind, 20).toLowerCase()] ?? 'study',
          };
        })
        .filter((t) => t.subject && t.topic)
        .slice(0, 8);
      const resources = arr(week.resources)
        .map((r) => {
          const res = obj(r);
          return {
            kind: res.kind === 'course' ? 'course' : 'video',
            provider: str(res.provider, 30)
              .toLowerCase()
              .replace(/[\s-]+/g, '_'),
            title: str(res.title, 140),
            query: str(res.query, 120),
          };
        })
        .filter(
          (r) =>
            r.title && r.query && (RESOURCE_PROVIDERS as readonly string[]).includes(r.provider),
        )
        .slice(0, 4);
      const n = Number(week.week);
      return {
        week: Number.isInteger(n) && n >= 1 && n <= 20 ? n : i + 1,
        focus: str(week.focus, 160) || tasks[0]?.topic || '',
        tasks,
        resources,
      };
    })
    .filter((w) => w.tasks.length > 0);
  return {
    title: str(root.title, 120),
    summary: str(root.summary, 600) || str(root.title, 600),
    weeks,
  };
}

interface StudyPlanBase {
  id: string;
  request: StudyPlanRequest;
  createdAt: string;
}
/** Plano pronto: tem conteúdo e progresso. */
export type ReadyStudyPlan = StudyPlanBase & { status: 'ready'; plan: StudyPlan; done: string[] };
/**
 * A geração roda em segundo plano (pode levar minutos com modelos lentos);
 * o site consulta até o status sair de "pending".
 */
export type StudyPlanRecord =
  | ReadyStudyPlan
  | (StudyPlanBase & { status: 'pending' })
  | (StudyPlanBase & { status: 'failed'; errorCode: string });

/** Progresso: horas concluídas / horas totais. */
export function planProgress(plan: StudyPlan, done: string[]) {
  const set = new Set(done);
  let total = 0;
  let completed = 0;
  let tasks = 0;
  let doneTasks = 0;
  for (const w of plan.weeks) {
    w.tasks.forEach((t, i) => {
      total += t.hours;
      tasks += 1;
      if (set.has(taskKey(w.week, i))) {
        completed += t.hours;
        doneTasks += 1;
      }
    });
  }
  return {
    tasks,
    doneTasks,
    hours: Math.round(total * 10) / 10,
    doneHours: Math.round(completed * 10) / 10,
    percent: total ? Math.round((completed / total) * 100) : 0,
  };
}

/**
 * Formato seguro da explicação: só títulos (## ), listas (- ), parágrafos e **negrito**.
 * Qualquer outra marcação vira texto puro na tela (nunca HTML).
 */
export type ExplanationBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'paragraph'; text: string };

export function parseExplanation(raw: string): ExplanationBlock[] {
  const blocks: ExplanationBlock[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'paragraph', text: para.join(' ') });
    para = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ kind: 'list', items: list });
    list = [];
  };
  for (const line of raw.slice(0, EXPLANATION_MAX_CHARS).split(/\r?\n/)) {
    const l = line.trim();
    if (!l) {
      flushPara();
      flushList();
    } else if (/^#{1,6}\s+/.test(l)) {
      flushPara();
      flushList();
      blocks.push({ kind: 'heading', text: l.replace(/^#{1,6}\s+/, '') });
    } else if (/^([-*•]|\d+[.)])\s+/.test(l)) {
      flushPara();
      list.push(l.replace(/^([-*•]|\d+[.)])\s+/, ''));
    } else {
      flushList();
      para.push(l);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** Divide "texto **negrito** texto" em trechos; o resto é texto puro. */
export function splitBold(s: string): { text: string; bold: boolean }[] {
  return s
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((p) =>
      p.startsWith('**') && p.endsWith('**') && p.length > 4
        ? { text: p.slice(2, -2), bold: true }
        : { text: p, bold: false },
    );
}
