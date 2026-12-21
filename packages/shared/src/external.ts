import { z } from 'zod';
import { LOCALES } from './locales';

const text = (max: number) => z.string().trim().min(1).max(max);

/** Busca de testes externos (TOEFL, SAT, IELTS...). Sem dado pessoal: vai para cache. */
export const externalTestSearchSchema = z.object({
  query: text(140),
  locale: z.enum(LOCALES).default('pt'),
});
export type ExternalTestSearch = z.infer<typeof externalTestSearchSchema>;

export const externalTestSchema = z.object({
  name: text(80),
  fullName: z.string().trim().max(160).nullable().default(null),
  purpose: text(500),
  acceptedFor: z.array(text(160)).max(5).default([]),
  sections: z.array(text(160)).max(8).default([]),
  durationMinutes: z.number().int().min(5).max(900).nullable().default(null),
  scoreScale: z.string().trim().max(120).nullable().default(null),
  typicalTargets: z.array(text(200)).max(4).default([]),
  cost: z
    .object({ amount: z.number().positive().max(100000), currency: z.string().trim().length(3) })
    .nullable()
    .default(null),
  validityYears: z.number().min(0.5).max(20).nullable().default(null),
  howToRegister: z.string().trim().max(300).nullable().default(null),
  prepTips: z.array(text(240)).max(5).default([]),
  /** Termo para buscar o site oficial. A IA nunca fornece URL. */
  officialQuery: text(120),
});
export type ExternalTest = z.infer<typeof externalTestSchema>;

export const externalTestResultSchema = z.object({
  results: z.array(externalTestSchema).max(5),
});
export type ExternalTestResult = z.infer<typeof externalTestResultSchema>;

/** Link de busca do site oficial (montado aqui, nunca pela IA). */
export const officialSearchUrl = (query: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(query)}`;

/* ---------------- Teste vocacional ---------------- */

/** Respostas do aluno por conversa. Mínimo para gerar resultado; máximo para conter custo. */
export const VOCATIONAL_MIN_ANSWERS = 4;
export const VOCATIONAL_MAX_ANSWERS = 12;
export const VOCATIONAL_MESSAGE_MAX = 1000;

export const vocationalMessageSchema = z.object({
  message: text(VOCATIONAL_MESSAGE_MAX),
});

export const vocationalTurnSchema = z.object({
  role: z.enum(['guide', 'student']),
  text: z.string().max(4000),
});
export type VocationalTurn = z.infer<typeof vocationalTurnSchema>;

/** Áreas de interesse no modelo de Holland (RIASEC), usado em orientação vocacional. */
export const RIASEC = ['R', 'I', 'A', 'S', 'E', 'C'] as const;
export type RiasecCode = (typeof RIASEC)[number];

export const vocationalResultSchema = z.object({
  summary: text(900),
  areas: z
    .array(z.object({ code: z.enum(RIASEC), level: z.number().int().min(1).max(5) }))
    .length(6)
    .refine((a) => new Set(a.map((x) => x.code)).size === 6),
  courses: z
    .array(
      z.object({
        name: text(120),
        why: text(400),
        careers: z.array(text(100)).max(5).default([]),
        subjects: z.array(text(80)).max(5).default([]),
      }),
    )
    .min(3)
    .max(6),
  nextSteps: z.array(text(240)).min(1).max(5),
});
export type VocationalResult = z.infer<typeof vocationalResultSchema>;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown, n: number, max: number) =>
  arr(v)
    .map((s) => str(s, max))
    .filter(Boolean)
    .slice(0, n);

/** Corrige desvios pequenos (listas longas, nível fora de 1-5, código em minúscula). */
export function normalizeVocationalDraft(raw: unknown): unknown {
  const root = obj(raw);
  const levels = new Map<string, number>();
  for (const a of arr(root.areas)) {
    const item = obj(a);
    const code = str(item.code, 2).toUpperCase();
    const level = Math.round(Number(item.level));
    if ((RIASEC as readonly string[]).includes(code) && Number.isFinite(level))
      levels.set(code, Math.min(5, Math.max(1, level)));
  }
  return {
    summary: str(root.summary, 900),
    // Área não citada pela IA não é inventada: o schema exige as 6 e recusa se faltar.
    areas: RIASEC.filter((c) => levels.has(c)).map((c) => ({ code: c, level: levels.get(c) })),
    courses: arr(root.courses)
      .slice(0, 6)
      .map((c) => {
        const item = obj(c);
        return {
          name: str(item.name, 120),
          why: str(item.why, 400),
          careers: strs(item.careers, 5, 100),
          subjects: strs(item.subjects, 5, 80),
        };
      }),
    nextSteps: strs(root.nextSteps, 5, 240),
  };
}

export type VocationalStatus = 'active' | 'finishing' | 'done';

export interface VocationalSession {
  id: string;
  status: VocationalStatus;
  turns: VocationalTurn[];
  answers: number;
  result: VocationalResult | null;
  /** Falha na última geração de resultado (a conversa continua guardada). */
  errorCode: string | null;
  createdAt: string;
}
