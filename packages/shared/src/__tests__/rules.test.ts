import { describe, expect, it } from 'vitest';
import {
  admissionProbability,
  analyzeReportCard,
  estimateCost,
  normalizeScore,
  reportCardSaveSchema,
  requiredScore,
  universitySchema,
} from '../index';

const today = new Date('2026-12-01T00:00:00Z');

describe('probabilidade de aprovação (regra determinística)', () => {
  it('sem credencial relevante devolve ??? (null)', () => {
    const r = admissionProbability({
      destination: 'brazil',
      difficulty: 5,
      credentials: [],
      today,
    });
    expect(r.percent).toBeNull();
    expect(r.steps).toContainEqual({ key: 'missing', kind: 'ENEM' });
  });

  it('Brasil usa só o ENEM; credencial de idioma não conta', () => {
    const r = admissionProbability({
      destination: 'brazil',
      difficulty: 5,
      credentials: [{ kind: 'TOEFL', score: 120, takenOn: '2026-01-01' }],
      today,
    });
    expect(r.percent).toBeNull();
  });

  it('é monotônica: nota maior nunca baixa a chance; dificuldade maior nunca aumenta', () => {
    const p = (score: number, difficulty: number) =>
      admissionProbability({
        destination: 'brazil',
        difficulty,
        credentials: [{ kind: 'ENEM', score, takenOn: '2025-11-10' }],
        today,
      }).percent!;
    for (let s = 400; s < 1000; s += 50) expect(p(s + 50, 6)).toBeGreaterThanOrEqual(p(s, 6));
    for (let d = 1; d < 10; d++) expect(p(750, d + 1)).toBeLessThanOrEqual(p(750, d));
  });

  it('limitada a 3%-97% e arredondada de 5 em 5 (resultado entre 5% e 95%)', () => {
    for (const score of [0, 300, 650, 800, 1000]) {
      for (const difficulty of [1, 5, 10]) {
        const { percent } = admissionProbability({
          destination: 'brazil',
          difficulty,
          credentials: [{ kind: 'ENEM', score, takenOn: '2025-11-10' }],
          today,
        });
        expect(percent).toBeGreaterThanOrEqual(5);
        expect(percent).toBeLessThanOrEqual(95);
        expect(percent! % 5).toBe(0);
      }
    }
  });

  it('valor conhecido: ENEM 760 e dificuldade 7 dá 45%', () => {
    // força 0,76; exigência 0,35 + 0,06x7 = 0,77; logística(12 x -0,01) ≈ 0,47 -> arredonda para 45%.
    const r = admissionProbability({
      destination: 'brazil',
      difficulty: 7,
      credentials: [{ kind: 'ENEM', score: 760, takenOn: '2025-11-10' }],
      today,
    });
    expect(r.strength).toBe(0.76);
    expect(r.required).toBe(0.77);
    expect(r.percent).toBe(45);
  });

  it('exterior: média entre idioma e SAT; sem SAT conta 0 nessa parte', () => {
    const both = admissionProbability({
      destination: 'abroad',
      difficulty: 5,
      credentials: [
        { kind: 'TOEFL', score: 108, takenOn: '2026-03-01' },
        { kind: 'SAT', score: 1480, takenOn: '2026-05-01' },
      ],
      today,
    });
    const langOnly = admissionProbability({
      destination: 'abroad',
      difficulty: 5,
      credentials: [{ kind: 'TOEFL', score: 108, takenOn: '2026-03-01' }],
      today,
    });
    expect(both.strength).toBe(0.9);
    expect(langOnly.strength).toBe(0.45);
    expect(both.percent!).toBeGreaterThan(langOnly.percent!);
  });

  it('usa o melhor exame de idioma e descarta TOEFL com mais de 2 anos', () => {
    const r = admissionProbability({
      destination: 'abroad',
      difficulty: 5,
      credentials: [
        { kind: 'TOEFL', score: 120, takenOn: '2023-01-01' },
        { kind: 'IELTS', score: 7, takenOn: '2026-01-01' },
        { kind: 'SAT', score: 1000, takenOn: '2026-01-01' },
      ],
      today,
    });
    expect(r.steps).toContainEqual({ key: 'expired', kind: 'TOEFL' });
    expect(r.steps).toContainEqual({ key: 'normalized', kind: 'IELTS', value: 7 / 9 });
  });

  it('normalização usa a faixa oficial de cada exame', () => {
    expect(normalizeScore('CAMBRIDGE', 80)).toBe(0);
    expect(normalizeScore('CAMBRIDGE', 230)).toBe(1);
    expect(normalizeScore('SAT', 1000)).toBe(0.5);
    expect(requiredScore(1)).toBeCloseTo(0.41);
    expect(requiredScore(10)).toBeCloseTo(0.95);
  });
});

describe('calculadora de custo (sem IA)', () => {
  it('mensalidade em reais', () => {
    const r = estimateCost({ kind: 'amount', amount: 2500, currency: 'BRL', period: 'month' }, 5);
    expect(r).toEqual({
      kind: 'amount',
      currency: 'BRL',
      values: { '3m': 7500, '6m': 15000, '1y': 30000, full: 150000 },
    });
  });
  it('anuidade em dólares e duração desconhecida', () => {
    const r = estimateCost(
      { kind: 'amount', amount: 60000, currency: 'USD', period: 'year' },
      null,
    );
    expect(r).toEqual({
      kind: 'amount',
      currency: 'USD',
      values: { '3m': 15000, '6m': 30000, '1y': 60000, full: null },
    });
  });
  it('pública e não encontrada não viram número', () => {
    expect(estimateCost({ kind: 'free' }, 4)).toEqual({ kind: 'free' });
    expect(estimateCost({ kind: 'not_found' }, 4)).toEqual({ kind: 'not_found' });
  });
});

describe('análise de boletim (regra determinística)', () => {
  it('média, ranking com empate e classificação por faixa', () => {
    const r = analyzeReportCard({
      scaleMax: 10,
      subjects: [
        { name: 'Matemática', grades: [9, 8.5, 9.5] },
        { name: 'História', grades: [6, 7, null] },
        { name: 'Física', grades: [5, 5, 5] },
        { name: 'Química', grades: [9, 9, 9] },
        { name: 'Artes', grades: [null, null, null] },
      ],
    });
    const by = Object.fromEntries(r.subjects.map((s) => [s.name, s]));
    expect(by['Matemática']).toMatchObject({ average: 9, rank: 1, strength: 'strong' });
    expect(by['Química']).toMatchObject({ average: 9, rank: 1, strength: 'strong' });
    expect(by['História']).toMatchObject({ average: 6.5, rank: 3, strength: 'medium' });
    expect(by['Física']).toMatchObject({ average: 5, rank: 4, strength: 'weak' });
    expect(by['Artes']).toMatchObject({ average: null, rank: null, strength: null });
    expect(r.overall).toBe(7.38);
  });

  it('salvar exige o mesmo número de notas que de períodos e notas dentro da escala', () => {
    const base = { label: '2º ano', scaleMax: 10, terms: 2 };
    expect(
      reportCardSaveSchema.safeParse({ ...base, subjects: [{ name: 'Mat', grades: [8, 9] }] })
        .success,
    ).toBe(true);
    expect(
      reportCardSaveSchema.safeParse({ ...base, subjects: [{ name: 'Mat', grades: [8] }] }).success,
    ).toBe(false);
    expect(
      reportCardSaveSchema.safeParse({ ...base, subjects: [{ name: 'Mat', grades: [8, 11] }] })
        .success,
    ).toBe(false);
  });
});

describe('schema de faculdade (formato exigido da IA)', () => {
  const ok = {
    name: 'Universidade X',
    country: 'Brasil',
    city: 'São Paulo',
    course: 'Medicina',
    destination: 'brazil',
    subjects: ['Anatomia'],
    cutoff: { value: 780, exam: 'ENEM' },
    tuition: { kind: 'free' },
    durationYears: 6,
    studentProfile: 'Alto desempenho em biologia.',
    difficulty: 9,
  };
  it('aceita formato válido e recusa mensalidade sem moeda ou dificuldade fora de 1..10', () => {
    expect(universitySchema.safeParse(ok).success).toBe(true);
    expect(
      universitySchema.safeParse({
        ...ok,
        tuition: { kind: 'amount', amount: 10, period: 'month' },
      }).success,
    ).toBe(false);
    expect(universitySchema.safeParse({ ...ok, difficulty: 11 }).success).toBe(false);
  });
});

describe('mergeReportCards', () => {
  it('junta trimestres por disciplina, preenche lacunas e converte escala', async () => {
    const { mergeReportCards } = await import('../reportCard');
    const r = mergeReportCards([
      { scaleMax: 10, terms: 1, subjects: [{ name: 'Matemática', grades: [8] }] },
      {
        scaleMax: 100,
        terms: 1,
        subjects: [
          { name: 'matematica ', grades: [90] },
          { name: 'História', grades: [70] },
        ],
      },
      { scaleMax: 10, terms: 1, subjects: [{ name: 'MATEMÁTICA', grades: [null] }] },
    ]);
    expect(r).toEqual({
      ok: true,
      draft: {
        scaleMax: 10,
        terms: 3,
        subjects: [
          { name: 'Matemática', grades: [8, 9, null] },
          { name: 'História', grades: [null, 7, null] },
        ],
      },
    });
  });
  it('recusa mais de 6 períodos', async () => {
    const { mergeReportCards } = await import('../reportCard');
    const c = { scaleMax: 10, terms: 4, subjects: [{ name: 'A', grades: [1, 2, 3, 4] }] };
    expect(mergeReportCards([c, c])).toEqual({ ok: false, reason: 'too_many_terms' });
  });
});
