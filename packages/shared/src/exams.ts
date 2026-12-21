import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);

export const EXAM_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type ExamDifficulty = (typeof EXAM_DIFFICULTIES)[number];

/** Pedido do aluno para gerar uma prova. */
export const examRequestSchema = z
  .object({
    subject: text(80),
    topic: text(140),
    difficulty: z.enum(EXAM_DIFFICULTIES),
    mcCount: z.number().int().min(0).max(10),
    openCount: z.number().int().min(0).max(5),
  })
  .refine((v) => v.mcCount + v.openCount >= 1, { path: ['mcCount'] });
export type ExamRequest = z.infer<typeof examRequestSchema>;

/** Questão objetiva: 4 alternativas, uma correta (índice 0 a 3). */
const mcQuestionSchema = z.object({
  type: z.literal('mc'),
  prompt: text(800),
  options: z.array(text(300)).length(4),
  answer: z.number().int().min(0).max(3),
  explanation: text(800),
});

/** Questão dissertativa: "rubric" descreve o que uma resposta completa deve conter. */
const openQuestionSchema = z.object({
  type: z.literal('open'),
  prompt: text(800),
  rubric: text(800),
});

export const examQuestionSchema = z.discriminatedUnion('type', [
  mcQuestionSchema,
  openQuestionSchema,
]);
export type ExamQuestion = z.infer<typeof examQuestionSchema>;

/** Formato que a IA devolve ao gerar a prova (com gabarito). Validado antes de gravar. */
export const generatedExamSchema = z.object({
  title: text(120),
  questions: z.array(examQuestionSchema).min(1).max(15),
});
export type GeneratedExam = z.infer<typeof generatedExamSchema>;

/** O que o aluno vê antes de entregar: sem gabarito, explicação nem critérios. */
export type PublicQuestion =
  { type: 'mc'; prompt: string; options: string[] } | { type: 'open'; prompt: string };

export function publicQuestions(exam: GeneratedExam): PublicQuestion[] {
  return exam.questions.map((q) =>
    q.type === 'mc'
      ? { type: 'mc', prompt: q.prompt, options: q.options }
      : { type: 'open', prompt: q.prompt },
  );
}

export const OPEN_ANSWER_MAX = 3000;

/** Respostas: índice da alternativa (objetiva), texto (dissertativa) ou null (em branco). */
export const examAnswersSchema = z.object({
  answers: z
    .array(z.union([z.number().int().min(0).max(3), z.string().max(OPEN_ANSWER_MAX), z.null()]))
    .min(1)
    .max(15),
});
export type ExamAnswer = z.infer<typeof examAnswersSchema>['answers'][number];

/** O que a IA devolve ao corrigir as dissertativas. */
export const openGradingSchema = z.object({
  grades: z
    .array(
      z.object({
        index: z.number().int().min(0).max(14),
        score: z.number().min(0).max(10),
        feedback: text(800),
        improvements: z.array(text(300)).max(4).default([]),
      }),
    )
    .max(5),
});
export type OpenGrading = z.infer<typeof openGradingSchema>;

/** Resultado por questão, guardado após a correção. Nota de 0 a 10. */
export const questionResultSchema = z.object({
  score: z.number().min(0).max(10),
  feedback: z.string().max(800),
  improvements: z.array(z.string().max(300)).max(4).default([]),
  byAi: z.boolean(),
});
export type QuestionResult = z.infer<typeof questionResultSchema>;

export const examResultSchema = z.object({
  questions: z.array(questionResultSchema),
  /** Média das questões, 0 a 10, uma casa decimal. */
  score: z.number().min(0).max(10),
});
export type ExamResult = z.infer<typeof examResultSchema>;

/** Corrige as objetivas sem IA. Dissertativas ficam null para a IA preencher. */
export function gradeMultipleChoice(
  exam: GeneratedExam,
  answers: ExamAnswer[],
): (QuestionResult | null)[] {
  return exam.questions.map((q, i) => {
    if (q.type !== 'mc') return null;
    const a = answers[i];
    const right = a === q.answer;
    return { score: right ? 10 : 0, feedback: q.explanation, improvements: [], byAi: false };
  });
}

/** Junta tudo e calcula a média. Exige um resultado para cada questão. */
export function finalizeResult(parts: (QuestionResult | null)[]): ExamResult {
  if (parts.some((p) => p === null)) throw new Error('questão sem correção');
  const questions = parts as QuestionResult[];
  const avg = questions.reduce((s, q) => s + q.score, 0) / Math.max(questions.length, 1);
  return { questions, score: Math.round(avg * 10) / 10 };
}

/** Dissertativa em branco vale 0 sem passar pela IA. */
export const isBlank = (a: ExamAnswer | undefined) =>
  a === null || a === undefined || (typeof a === 'string' && a.trim() === '');

/** Média por matéria das provas corrigidas, para acompanhar a evolução. */
export function averagesBySubject(
  items: { subject: string; score: number }[],
): { subject: string; average: number; count: number }[] {
  const map = new Map<string, { label: string; sum: number; count: number }>();
  for (const it of items) {
    const key = it.subject.trim().toLowerCase();
    const cur = map.get(key) ?? { label: it.subject.trim(), sum: 0, count: 0 };
    cur.sum += it.score;
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()]
    .map((v) => ({
      subject: v.label,
      average: Math.round((v.sum / v.count) * 10) / 10,
      count: v.count,
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));
}

export type ExamStatus = 'pending' | 'failed' | 'ready' | 'grading' | 'graded';

interface ExamBase {
  id: string;
  request: ExamRequest;
  createdAt: string;
}
/** Como a API devolve uma prova. O gabarito só aparece depois de corrigida. */
export type ExamRecord =
  | (ExamBase & { status: 'pending' })
  | (ExamBase & { status: 'failed'; errorCode: string })
  | (ExamBase & {
      status: 'ready' | 'grading';
      title: string;
      questions: PublicQuestion[];
      answers: ExamAnswer[] | null;
      /** Falha na última correção (respostas guardadas; pode reenviar). */
      errorCode: string | null;
    })
  | (ExamBase & {
      status: 'graded';
      title: string;
      questions: ExamQuestion[];
      answers: ExamAnswer[];
      result: ExamResult;
      gradedAt: string;
    });

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Aceita "B", "b", 1 ou "1" como alternativa correta; devolve índice 0-3 ou NaN. */
function answerIndex(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const s = v
      .trim()
      .toUpperCase()
      .replace(/^(LETRA|OPÇÃO|OPCAO|OPTION|OPCIÓN)\s+/, '')
      .replace(/[).:]$/, '');
    if (/^[A-D]$/.test(s)) return s.charCodeAt(0) - 65;
    if (/^\d$/.test(s)) return Number(s);
  }
  return Number.NaN;
}

/** Primeiro campo presente entre os nomes aceitos (a IA às vezes troca o nome). */
const pick = (o: Record<string, unknown>, keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};

/** Tira "A)", "a.", "(B)" do início: a tela já mostra a letra. */
const stripLetter = (s: string) => s.replace(/^\(?[A-Da-d][).:-]\s+/, '');

const optionText = (o: unknown) =>
  stripLetter(
    str(
      typeof o === 'string' ? o : pick(obj(o), ['text', 'texto', 'option', 'label', 'value']),
      300,
    ),
  );

const MC_TYPES = [
  'mc',
  'multiple_choice',
  'multiple-choice',
  'multiplechoice',
  'objetiva',
  'objective',
  'choice',
  'opcion_multiple',
];
const OPEN_TYPES = [
  'open',
  'open_ended',
  'open-ended',
  'essay',
  'dissertativa',
  'discursiva',
  'abierta',
  'written',
];

/**
 * Corrige desvios pequenos da IA na prova gerada: nomes de campo trocados
 * (question/enunciado, alternatives, correct_answer...), tipo com outro nome,
 * alternativa correta em letra ou pelo texto, letra repetida no início da alternativa.
 * Não inventa conteúdo; o schema decide no fim.
 */
export function normalizeExamDraft(raw: unknown, fallbackTitle = ''): unknown {
  let root = obj(raw);
  const inner = pick(root, ['exam', 'prova', 'quiz']);
  if (inner && typeof inner === 'object' && !Array.isArray(inner)) root = obj(inner);
  const list = Array.isArray(raw)
    ? raw
    : arr(pick(root, ['questions', 'questoes', 'questões', 'items']));
  return {
    title: str(pick(root, ['title', 'titulo', 'título']), 120) || fallbackTitle.slice(0, 120),
    questions: list.slice(0, 15).map((q) => {
      const item = obj(q);
      const type = str(pick(item, ['type', 'tipo', 'kind']), 30).toLowerCase();
      const rawOptions = pick(item, [
        'options',
        'alternatives',
        'alternativas',
        'choices',
        'opciones',
      ]);
      const prompt = str(
        pick(item, [
          'prompt',
          'question',
          'enunciado',
          'pergunta',
          'statement',
          'text',
          'pregunta',
        ]),
        800,
      );
      const isMc =
        MC_TYPES.includes(type) || (!OPEN_TYPES.includes(type) && Array.isArray(rawOptions));
      if (isMc) {
        const options = arr(rawOptions).map(optionText);
        const rawAnswer = pick(item, [
          'answer',
          'correct',
          'correct_answer',
          'correctAnswer',
          'correct_index',
          'correctIndex',
          'resposta',
          'gabarito',
        ]);
        // Texto igual a uma alternativa vence (ex.: "4" quando a alternativa é "4").
        const byText =
          typeof rawAnswer === 'string'
            ? options.findIndex(
                (o) => o.toLowerCase() === stripLetter(rawAnswer.trim()).toLowerCase(),
              )
            : -1;
        const answer = byText >= 0 ? byText : answerIndex(rawAnswer);
        return {
          type: 'mc',
          prompt,
          options,
          answer,
          explanation: str(
            pick(item, [
              'explanation',
              'explicacao',
              'explicação',
              'justification',
              'justificativa',
              'explicacion',
            ]),
            800,
          ),
        };
      }
      const rubric = pick(item, [
        'rubric',
        'criteria',
        'criterios',
        'critérios',
        'expected',
        'expected_answer',
        'resposta_esperada',
        'model_answer',
      ]);
      return {
        type: 'open',
        prompt,
        rubric: Array.isArray(rubric)
          ? rubric
              .map((r) => str(r, 200))
              .filter(Boolean)
              .join('; ')
              .slice(0, 800)
          : str(rubric, 800),
      };
    }),
  };
}

/** Limita nota a 0-10 e corta textos longos na correção devolvida pela IA. */
export function normalizeGradingDraft(raw: unknown): unknown {
  return {
    grades: arr(obj(raw).grades)
      .slice(0, 5)
      .map((g) => {
        const item = obj(g);
        const score = Number(item.score);
        return {
          index: Number(item.index),
          score: Number.isFinite(score) ? Math.min(10, Math.max(0, score)) : Number.NaN,
          feedback: str(item.feedback, 800),
          improvements: arr(item.improvements)
            .map((s) => str(s, 300))
            .filter(Boolean)
            .slice(0, 4),
        };
      }),
  };
}
