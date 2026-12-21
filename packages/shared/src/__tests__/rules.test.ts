import { describe, expect, it } from 'vitest';
import { analyzeReportCard, estimateCost, reportCardSaveSchema, universitySchema } from '../index';
import {
  averagesBySubject,
  examRequestSchema,
  finalizeResult,
  generatedExamSchema,
  gradeMultipleChoice,
  normalizeExamDraft,
  normalizeGradingDraft,
  publicQuestions,
  normalizeVocationalDraft,
  officialSearchUrl,
  vocationalResultSchema,
} from '../index';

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

describe('normalizeStudyPlanDraft', () => {
  it('corrige desvios pequenos da IA sem inventar conteúdo', async () => {
    const { normalizeStudyPlanDraft, studyPlanSchema } = await import('../study');
    const raw = {
      title: 'Plano',
      summary: '',
      weeks: [
        {
          week: '1',
          focus: 'x'.repeat(300),
          tasks: [
            ...Array.from({ length: 10 }, (_, i) => ({
              subject: 'Física',
              topic: `Tópico ${i}`,
              hours: 50,
              kind: 'Revisão',
            })),
            { subject: '', topic: 'sem matéria', hours: 1, kind: 'study' },
          ],
          resources: [
            { kind: 'video', provider: 'YouTube', title: 'Aula', query: 'aula' },
            { kind: 'video', provider: 'site-pirata', title: 'X', query: 'x' },
          ],
        },
        { week: 2, focus: 'vazia', tasks: [] },
      ],
    };
    const r = studyPlanSchema.safeParse(normalizeStudyPlanDraft(raw));
    expect(r.success).toBe(true);
    const plan = r.data!;
    expect(plan.summary).toBe('Plano');
    expect(plan.weeks).toHaveLength(1);
    expect(plan.weeks[0]!.focus).toHaveLength(160);
    expect(plan.weeks[0]!.tasks).toHaveLength(8);
    expect(plan.weeks[0]!.tasks[0]).toMatchObject({ hours: 20, kind: 'review' });
    expect(plan.weeks[0]!.resources).toEqual([
      { kind: 'video', provider: 'youtube', title: 'Aula', query: 'aula' },
    ]);
  });

  it('continua recusando resposta sem conteúdo útil', async () => {
    const { normalizeStudyPlanDraft, studyPlanSchema } = await import('../study');
    expect(studyPlanSchema.safeParse(normalizeStudyPlanDraft({ title: 'x' })).success).toBe(false);
    expect(studyPlanSchema.safeParse(normalizeStudyPlanDraft('lixo')).success).toBe(false);
  });
});

describe('provas', () => {
  const exam = {
    title: 't',
    questions: [
      {
        type: 'mc' as const,
        prompt: 'p',
        options: ['a', 'b', 'c', 'd'],
        answer: 2,
        explanation: 'e',
      },
      { type: 'open' as const, prompt: 'p', rubric: 'r' },
    ],
  };

  it('corrige objetivas e deixa dissertativas para a IA', () => {
    const parts = gradeMultipleChoice(exam, [2, 'texto']);
    expect(parts[0]!.score).toBe(10);
    expect(parts[1]).toBeNull();
    expect(gradeMultipleChoice(exam, [null, null])[0]!.score).toBe(0);
    expect(() => finalizeResult(parts)).toThrow();
    parts[1] = { score: 5, feedback: '', improvements: [], byAi: true };
    expect(finalizeResult(parts).score).toBe(7.5);
  });

  it('esconde gabarito, explicação e critérios antes da entrega', () => {
    const pub = JSON.stringify(publicQuestions(exam));
    expect(pub).not.toContain('answer');
    expect(pub).not.toContain('explanation');
    expect(pub).not.toContain('rubric');
  });

  it('normaliza letra da alternativa e tipo, sem inventar conteúdo', () => {
    const n = normalizeExamDraft({
      title: 'x',
      questions: [
        {
          type: 'multiple_choice',
          prompt: 'p',
          options: ['a', 'b', 'c', 'd'],
          answer: 'C',
          explanation: 'e',
        },
        { type: 'mc', prompt: 'p', options: ['a', 'b'], answer: 'Z', explanation: 'e' },
      ],
    });
    const parsed = generatedExamSchema.safeParse(n);
    expect(parsed.success).toBe(false);
    const first = (n as { questions: { answer: number }[] }).questions[0]!;
    expect(first.answer).toBe(2);
    expect(
      examRequestSchema.safeParse({
        subject: 'a',
        topic: 'b',
        difficulty: 'easy',
        mcCount: 0,
        openCount: 0,
      }).success,
    ).toBe(false);
  });

  it('aceita nomes de campo alternativos que modelos costumam usar', () => {
    const n = normalizeExamDraft(
      {
        prova: {
          questoes: [
            {
              tipo: 'multiple-choice',
              question: 'Quanto é 2+2?',
              alternatives: ['A) 3', 'B) 4', { text: 'C) 5' }, 'D) 6'],
              correct_answer: '4',
              justificativa: 'Soma simples.',
            },
            { pergunta: 'Explique a soma.', criteria: ['define soma', 'dá exemplo'] },
          ],
        },
      },
      'Matemática: soma',
    );
    const parsed = generatedExamSchema.parse(n);
    expect(parsed.title).toBe('Matemática: soma');
    const [mc, open] = parsed.questions;
    expect(mc).toMatchObject({ type: 'mc', answer: 1, options: ['3', '4', '5', '6'] });
    expect(open).toMatchObject({ type: 'open', rubric: 'define soma; dá exemplo' });
  });

  it('limita a nota da correção a 0-10', () => {
    const g = normalizeGradingDraft({ grades: [{ index: 0, score: 15, feedback: 'ok' }] }) as {
      grades: { score: number }[];
    };
    expect(g.grades[0]!.score).toBe(10);
  });

  it('calcula média por matéria', () => {
    expect(
      averagesBySubject([
        { subject: 'Física', score: 6 },
        { subject: 'física ', score: 9 },
        { subject: 'Química', score: 7 },
      ]),
    ).toEqual([
      { subject: 'Física', average: 7.5, count: 2 },
      { subject: 'Química', average: 7, count: 1 },
    ]);
  });
});

describe('orientação', () => {
  it('normaliza resultado vocacional sem inventar áreas', () => {
    const full = normalizeVocationalDraft({
      summary: 's',
      areas: ['r', 'i', 'a', 's', 'e', 'c'].map((code) => ({ code, level: 9 })),
      courses: [1, 2, 3].map((n) => ({ name: `c${n}`, why: 'w', careers: [], subjects: [] })),
      nextSteps: ['x'],
    });
    const ok = vocationalResultSchema.parse(full);
    expect(ok.areas.every((a) => a.level === 5)).toBe(true);
    const partial = normalizeVocationalDraft({
      ...(full as object),
      areas: [{ code: 'R', level: 3 }],
    });
    expect(vocationalResultSchema.safeParse(partial).success).toBe(false);
  });

  it('monta link de busca do site oficial, nunca vindo da IA', () => {
    expect(officialSearchUrl('TOEFL site oficial')).toBe(
      'https://www.google.com/search?q=TOEFL%20site%20oficial',
    );
  });
});
