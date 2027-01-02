import { z } from 'zod';
import { MIN_STUDENTS_FOR_STATS, type SubjectStat } from './roster';

/** Sem acesso há mais que isso, o aluno aparece como parado. */
export const INACTIVE_DAYS = 14;
/** O mês do relatório segue o horário de Brasília. */
export const REPORT_TIME_ZONE = 'America/Sao_Paulo';
export const reportMonthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
/** Logo já reduzido no navegador. */
export const LOGO_MAX_BYTES = 300_000;

/** Conta que nunca registrou acesso conta a partir do cadastro. */
export function isInactive(
  s: { lastSeenAt: string | null; createdAt: string },
  now = Date.now(),
): boolean {
  return now - Date.parse(s.lastSeenAt ?? s.createdAt) > INACTIVE_DAYS * 86_400_000;
}

export interface ReportClassRow {
  /** null: alunos sem turma definida. */
  className: string | null;
  students: number;
  used: number;
  exams: number;
  /** Média das provas do mês; null com menos de 3 alunos avaliados, para não identificar ninguém. */
  average: number | null;
}
export interface SchoolReport {
  school: { id: string; name: string; logo: string | null };
  month: string;
  totals: {
    students: number;
    used: number;
    inactive: number;
    exams: number;
    plans: number;
    essays: number;
    reportCards: number;
  };
  classes: ReportClassRow[];
  subjects: SubjectStat[];
}

export function buildClassRows(
  students: {
    className: string | null;
    used: boolean;
    exams: number;
    examAverage: number | null;
  }[],
): ReportClassRow[] {
  const groups = new Map<string | null, typeof students>();
  for (const s of students) groups.set(s.className, [...(groups.get(s.className) ?? []), s]);
  return [...groups]
    .map(([className, list]) => {
      const scores = list.flatMap((s) => s.examAverage ?? []);
      return {
        className,
        students: list.length,
        used: list.filter((s) => s.used).length,
        exams: list.reduce((n, s) => n + s.exams, 0),
        average:
          scores.length >= MIN_STUDENTS_FOR_STATS
            ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
            : null,
      };
    })
    .sort((a, b) =>
      a.className === null
        ? 1
        : b.className === null
          ? -1
          : a.className.localeCompare(b.className, undefined, { numeric: true }),
    );
}
