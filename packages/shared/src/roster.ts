import { z } from 'zod';
import { emailSchema } from './auth';
import { nameKey } from './reportCard';

/** Linhas por requisição; a tela divide planilhas maiores em lotes. */
export const ROSTER_BATCH = 200;
/** Total de e-mails que a própria escola pode liberar (cada aluno gera custo de IA). */
export const SCHOOL_ROSTER_MAX = 1000;
/** Abaixo disso a média de uma matéria identificaria o aluno. */
export const MIN_STUDENTS_FOR_STATS = 3;

export const classNameSchema = z.string().trim().min(1).max(40);
export const rosterSchema = z.object({
  rows: z
    .array(z.object({ email: emailSchema, className: classNameSchema.nullable() }))
    .min(1)
    .max(ROSTER_BATCH),
});
export interface RosterRow {
  email: string;
  className: string | null;
}

const EMAIL_HEADER = /^(e ?mail|correo|correo electronico)$/;
const CLASS_HEADER = /^(turma|serie|classe|class|grupo|curso)$/;
const headerKey = (v: unknown) => nameKey(String(v ?? '').replace(/[-_]/g, ' '));

/**
 * Interpreta a planilha da escola. Acha as colunas pelo título (E-mail, Turma); sem título,
 * usa a célula que tiver "@". Só e-mail e turma saem daqui: outras colunas são ignoradas.
 */
export function rosterFromTable(table: unknown[][]): { rows: RosterRow[]; invalid: string[] } {
  const headerAt = table
    .slice(0, 10)
    .findIndex((r) => r.some((c) => EMAIL_HEADER.test(headerKey(c))));
  const header = headerAt >= 0 ? table[headerAt]!.map(headerKey) : [];
  const emailCol = header.findIndex((h) => EMAIL_HEADER.test(h));
  const classCol = header.findIndex((h) => CLASS_HEADER.test(h));
  const rows = new Map<string, RosterRow>();
  const invalid: string[] = [];
  for (const line of table.slice(headerAt + 1)) {
    const cell = emailCol >= 0 ? line[emailCol] : line.find((c) => String(c ?? '').includes('@'));
    const raw = String(cell ?? '').trim();
    if (!raw) continue;
    const email = emailSchema.safeParse(raw);
    if (!email.success) {
      invalid.push(raw.slice(0, 80));
      continue;
    }
    const name =
      classCol >= 0
        ? String(line[classCol] ?? '')
            .trim()
            .slice(0, 40)
            .trim()
        : '';
    rows.set(email.data, { email: email.data, className: name || null });
  }
  return { rows: [...rows.values()], invalid };
}

/** CSV do Excel brasileiro usa ";" e o internacional usa ",": decide pela primeira linha. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = first.includes(';') ? ';' : first.includes('\t') ? '\t' : ',';
  const out: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === sep || ch === '\n') {
      out.at(-1)!.push(cell.trim());
      cell = '';
      if (ch === '\n') out.push([]);
    } else cell += ch;
  }
  out.at(-1)!.push(cell.trim());
  return out.filter((r) => r.some(Boolean));
}

export interface SubjectSample {
  userId: string;
  subject: string;
  /** Nota de 0 a 10. */
  score: number;
}
export interface SubjectStat {
  subject: string;
  average: number;
  students: number;
  /** Alunos com média abaixo de 6 nessa matéria. */
  weak: number;
}

/** Média por matéria, com cada aluno valendo o mesmo. Grupos pequenos demais ficam de fora. */
export function subjectStats(samples: SubjectSample[]): { items: SubjectStat[]; hidden: number } {
  const bySubject = new Map<string, { label: string; users: Map<string, number[]> }>();
  for (const s of samples) {
    const key = nameKey(s.subject);
    if (!key || !Number.isFinite(s.score)) continue;
    const cur = bySubject.get(key) ?? { label: s.subject.trim(), users: new Map() };
    cur.users.set(s.userId, [...(cur.users.get(s.userId) ?? []), s.score]);
    bySubject.set(key, cur);
  }
  const mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;
  const visible = [...bySubject.values()].filter((v) => v.users.size >= MIN_STUDENTS_FOR_STATS);
  const items = visible.map(({ label, users }) => {
    const each = [...users.values()].map(mean);
    return {
      subject: label,
      average: Math.round(mean(each) * 10) / 10,
      students: each.length,
      weak: each.filter((n) => n < 6).length,
    };
  });
  items.sort((a, b) => a.average - b.average);
  return { items, hidden: bySubject.size - visible.length };
}
