import { z } from 'zod';

/** Nota de uma disciplina num período; null quando o boletim não traz a nota. */
const grade = z.number().min(0).max(1000).nullable();

export const reportCardSubjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  grades: z.array(grade).min(1).max(6),
});
export type ReportCardSubject = z.infer<typeof reportCardSubjectSchema>;

/** Formato que a IA deve devolver ao ler a foto. Validado antes de qualquer uso. */
export const reportCardExtractionSchema = z.object({
  /** Nota máxima da escala do boletim (ex.: 10 ou 100). */
  scaleMax: z.number().positive().max(1000),
  /** Quantos períodos o boletim tem (bimestres, trimestres...). */
  terms: z.number().int().min(1).max(6),
  subjects: z.array(reportCardSubjectSchema).min(1).max(30),
  /** A IA indica se a imagem não parece um boletim. */
  readable: z.boolean(),
});
export type ReportCardExtraction = z.infer<typeof reportCardExtractionSchema>;

/** O que o aluno confirma (e pode corrigir) antes de salvar. */
export const reportCardSaveSchema = z
  .object({
    label: z.string().trim().min(1).max(60),
    scaleMax: z.number().positive().max(1000),
    terms: z.number().int().min(1).max(6),
    subjects: z.array(reportCardSubjectSchema).min(1).max(30),
  })
  .refine((v) => v.subjects.every((s) => s.grades.length === v.terms), {
    path: ['subjects'],
    message: 'terms',
  })
  .refine((v) => v.subjects.every((s) => s.grades.every((g) => g === null || g <= v.scaleMax)), {
    path: ['subjects'],
    message: 'scale',
  });
export type ReportCardSave = z.infer<typeof reportCardSaveSchema>;

export type Strength = 'strong' | 'medium' | 'weak';

export interface AnalyzedSubject {
  name: string;
  grades: (number | null)[];
  /** Média das notas existentes, na escala original. null se não houver nota. */
  average: number | null;
  /** Posição na turma de disciplinas do próprio aluno (1 = melhor). */
  rank: number | null;
  strength: Strength | null;
}

export interface ReportCardAnalysis {
  subjects: AnalyzedSubject[];
  /** Média geral (média das médias), na escala original. */
  overall: number | null;
  scaleMax: number;
}

/**
 * Regra determinística (sem IA): média, ranking das disciplinas e classificação.
 * Forte: >= 80% da escala. Médio: >= 60%. Fraco: abaixo de 60%.
 */
export function analyzeReportCard(input: {
  scaleMax: number;
  subjects: ReportCardSubject[];
}): ReportCardAnalysis {
  const round = (n: number) => Math.round(n * 100) / 100;
  const base = input.subjects.map((s) => {
    const present = s.grades.filter((g): g is number => g !== null);
    const average = present.length
      ? round(present.reduce((a, b) => a + b, 0) / present.length)
      : null;
    let strength: Strength | null = null;
    if (average !== null) {
      const pct = average / input.scaleMax;
      strength = pct >= 0.8 ? 'strong' : pct >= 0.6 ? 'medium' : 'weak';
    }
    return { name: s.name, grades: s.grades, average, strength, rank: null as number | null };
  });
  const ranked = base
    .map((s, i) => ({ i, avg: s.average }))
    .filter((x): x is { i: number; avg: number } => x.avg !== null)
    .sort((a, b) => b.avg - a.avg);
  ranked.forEach((x, pos) => {
    // Empate divide a mesma posição.
    const prev = ranked[pos - 1];
    base[x.i]!.rank = prev && prev.avg === x.avg ? base[prev.i]!.rank : pos + 1;
  });
  const avgs = base.map((s) => s.average).filter((a): a is number => a !== null);
  return {
    subjects: base,
    overall: avgs.length ? round(avgs.reduce((a, b) => a + b, 0) / avgs.length) : null,
    scaleMax: input.scaleMax,
  };
}

export interface ReportCardRecord {
  id: string;
  label: string;
  scaleMax: number;
  terms: number;
  subjects: ReportCardSubject[];
  createdAt: string;
}

/** Compara nomes sem acento, caixa ou espaço extra. */
export const nameKey = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');

export type MergeResult =
  | { ok: true; draft: { scaleMax: number; terms: number; subjects: ReportCardSubject[] } }
  | { ok: false; reason: 'too_many_terms' | 'too_many_subjects' };

/**
 * Junta boletins (ex.: um por trimestre) num só, na ordem recebida.
 * Disciplinas com o mesmo nome (sem acento/maiúscula) viram uma linha; período sem nota fica null.
 * Escalas diferentes são convertidas para a escala do primeiro boletim.
 */
export function mergeReportCards(
  cards: { scaleMax: number; terms: number; subjects: ReportCardSubject[] }[],
): MergeResult {
  const terms = cards.reduce((n, c) => n + c.terms, 0);
  if (terms > 6) return { ok: false, reason: 'too_many_terms' };
  const scaleMax = cards[0]?.scaleMax ?? 10;
  const rows = new Map<string, ReportCardSubject>();
  let offset = 0;
  for (const c of cards) {
    const factor = scaleMax / c.scaleMax;
    for (const s of c.subjects) {
      const key = nameKey(s.name);
      let row = rows.get(key);
      if (!row) {
        row = { name: s.name, grades: Array<number | null>(terms).fill(null) };
        rows.set(key, row);
      }
      s.grades.forEach((g, i) => {
        row.grades[offset + i] = g === null ? null : Math.round(g * factor * 100) / 100;
      });
    }
    offset += c.terms;
  }
  if (rows.size > 30) return { ok: false, reason: 'too_many_subjects' };
  return { ok: true, draft: { scaleMax, terms, subjects: [...rows.values()] } };
}
