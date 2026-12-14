import { z } from 'zod';
import { localeSchema } from './locales';

/** Mensalidade: valor, gratuita (pública) ou não encontrada. Nunca um número inventado. */
export const tuitionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('amount'),
    amount: z.number().positive().max(10_000_000),
    currency: z.string().regex(/^[A-Z]{3}$/),
    period: z.enum(['month', 'year']),
  }),
  z.object({ kind: z.literal('free') }),
  z.object({ kind: z.literal('not_found') }),
]);
export type Tuition = z.infer<typeof tuitionSchema>;

export const universitySchema = z.object({
  name: z.string().trim().min(2).max(160),
  country: z.string().trim().min(2).max(60),
  city: z.string().trim().max(80).nullable(),
  course: z.string().trim().min(2).max(120),
  destination: z.enum(['brazil', 'abroad']),
  subjects: z.array(z.string().trim().min(1).max(80)).max(12),
  /** Nota de corte estimada; null quando não encontrada. */
  cutoff: z
    .object({ value: z.number().nonnegative().max(10_000), exam: z.string().trim().min(2).max(40) })
    .nullable(),
  tuition: tuitionSchema,
  durationYears: z.number().positive().max(10).nullable(),
  studentProfile: z.string().trim().max(500),
  /** Provas e testes que mais pesam na admissão, do mais ao menos importante. */
  keyExams: z.array(z.string().trim().min(1).max(80)).max(6).default([]),
  /** Dificuldade de admissão estimada pela IA, 1 a 10. */
  difficulty: z.number().int().min(1).max(10),
});
export type University = z.infer<typeof universitySchema>;

export const universitySearchResultSchema = z.object({ results: z.array(universitySchema).max(8) });

export const universitySearchSchema = z.object({
  query: z.string().trim().min(2).max(120),
  destination: z.enum(['brazil', 'abroad', 'any']).default('any'),
  locale: localeSchema.default('pt'),
});

export const savedUniversitySchema = z.object({ university: universitySchema });

export interface SavedUniversity {
  id: string;
  university: University;
  createdAt: string;
}
