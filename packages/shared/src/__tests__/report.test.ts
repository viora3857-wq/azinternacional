import { describe, expect, it } from 'vitest';
import { buildClassRows, isInactive, reportMonthSchema } from '../report';

const student = (className: string | null, examAverage: number | null) => ({
  className,
  used: examAverage !== null,
  exams: examAverage === null ? 0 : 1,
  examAverage,
});

describe('relatório mensal', () => {
  it('esconde a média com menos de 3 alunos avaliados e põe "sem turma" por último', () => {
    const rows = buildClassRows([
      student(null, 9),
      student('10A', 4),
      student('10A', 6),
      student('10A', 8),
      student('2A', 5),
      student('2A', 7),
    ]);
    expect(rows.map((r) => [r.className, r.students, r.average])).toEqual([
      ['2A', 2, null],
      ['10A', 3, 6],
      [null, 1, null],
    ]);
  });
  it('só aceita mês válido', () => {
    expect(reportMonthSchema.safeParse('2027-01').success).toBe(true);
    for (const bad of ['2027-13', '2027-1', "2027-01' or 1=1"])
      expect(reportMonthSchema.safeParse(bad).success).toBe(false);
  });
  it('parado: mais de 14 dias sem acesso, contando do cadastro se nunca entrou', () => {
    const now = Date.parse('2027-01-20T00:00:00Z');
    const createdAt = '2027-01-01T00:00:00Z';
    expect(isInactive({ lastSeenAt: '2027-01-10T00:00:00Z', createdAt }, now)).toBe(false);
    expect(isInactive({ lastSeenAt: null, createdAt }, now)).toBe(true);
  });
});
