import { describe, expect, it } from 'vitest';
import { analyzeReportCard, estimateCost, reportCardSaveSchema, universitySchema } from '../index';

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

describe('indicações de vídeos e cursos', () => {
  it('monta só links de busca de plataformas aceitas, com o termo codificado', async () => {
    const { resourceUrl, studyResourceSchema } = await import('../study');
    expect(resourceUrl({ provider: 'youtube', query: 'leis de newton & atrito' })).toBe(
      'https://www.youtube.com/results?search_query=leis%20de%20newton%20%26%20atrito',
    );
    expect(
      studyResourceSchema.safeParse({
        kind: 'video',
        provider: 'site-qualquer',
        title: 'x',
        query: 'y',
      }).success,
    ).toBe(false);
  });
});
