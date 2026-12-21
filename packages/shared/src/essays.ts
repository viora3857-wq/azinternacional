import { z } from 'zod';

export const ESSAY_KINDS = ['enem', 'essay_en'] as const;
export type EssayKind = (typeof ESSAY_KINDS)[number];

export const ESSAY_MIN = 300;
export const ESSAY_MAX = 6000;

/** Critérios por tipo. ENEM: 5 competências de 0 a 200 (passos de 40). Essay: 4 critérios de 0 a 10. */
export const ESSAY_CRITERIA: Record<
  EssayKind,
  { keys: readonly string[]; max: number; step: number }
> = {
  enem: { keys: ['c1', 'c2', 'c3', 'c4', 'c5'], max: 200, step: 40 },
  essay_en: { keys: ['ideas', 'organization', 'language', 'mechanics'], max: 10, step: 0.5 },
};

export const essayRequestSchema = z.object({
  kind: z.enum(ESSAY_KINDS),
  theme: z.string().trim().min(3).max(200),
  text: z.string().trim().min(ESSAY_MIN).max(ESSAY_MAX),
});
export type EssayRequest = z.infer<typeof essayRequestSchema>;

const text = (max: number) => z.string().trim().min(1).max(max);

export const essayResultSchema = z.object({
  criteria: z
    .array(z.object({ key: text(20), score: z.number().min(0).max(200), comment: text(600) }))
    .min(4)
    .max(5),
  summary: text(800),
  strengths: z.array(text(240)).max(4).default([]),
  improvements: z.array(text(240)).min(1).max(5),
});
export type EssayResult = z.infer<typeof essayResultSchema>;

/** Garante os critérios certos do tipo, sem faltar nem sobrar, e nota no passo oficial. */
export function essayResultFor(kind: EssayKind) {
  const spec = ESSAY_CRITERIA[kind];
  return essayResultSchema.refine(
    (r) =>
      r.criteria.length === spec.keys.length &&
      spec.keys.every((k) => r.criteria.some((c) => c.key === k)) &&
      r.criteria.every((c) => c.score <= spec.max),
    { path: ['criteria'] },
  );
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strs = (v: unknown, n: number, max: number) =>
  arr(v)
    .map((s) => str(s, max))
    .filter(Boolean)
    .slice(0, n);

/** Arredonda cada nota ao passo oficial e ordena os critérios; não inventa critério ausente. */
export function normalizeEssayDraft(kind: EssayKind, raw: unknown): unknown {
  const spec = ESSAY_CRITERIA[kind];
  const root = obj(raw);
  const byKey = new Map<string, { score: number; comment: string }>();
  for (const c of arr(root.criteria)) {
    const item = obj(c);
    const key = str(item.key, 20).toLowerCase();
    const score = Number(item.score);
    if (!spec.keys.includes(key) || !Number.isFinite(score)) continue;
    const stepped = Math.round(Math.min(spec.max, Math.max(0, score)) / spec.step) * spec.step;
    byKey.set(key, { score: stepped, comment: str(item.comment, 600) });
  }
  return {
    criteria: spec.keys.filter((k) => byKey.has(k)).map((k) => ({ key: k, ...byKey.get(k)! })),
    summary: str(root.summary, 800),
    strengths: strs(root.strengths, 4, 240),
    improvements: strs(root.improvements, 5, 240),
  };
}

export const essayTotal = (r: EssayResult) => r.criteria.reduce((n, c) => n + c.score, 0);
export const essayMaxTotal = (kind: EssayKind) =>
  ESSAY_CRITERIA[kind].max * ESSAY_CRITERIA[kind].keys.length;

export interface EssayRecord {
  id: string;
  kind: EssayKind;
  theme: string;
  text: string;
  status: 'pending' | 'graded' | 'failed';
  result: EssayResult | null;
  errorCode: string | null;
  createdAt: string;
}
