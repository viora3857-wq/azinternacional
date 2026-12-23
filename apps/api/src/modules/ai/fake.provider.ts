import type {
  CompletionRequest,
  CompletionResult,
  StreamChunk,
  StreamingAiProvider,
} from './ai.types';

/**
 * SOMENTE DESENVOLVIMENTO E TESTES. Respostas fixas, por tarefa, para exercitar o fluxo sem custo.
 * A configuração recusa AI_PROVIDER=fake em produção. Nada aqui é mostrado como resultado real.
 */
const EXPLANATION = `## Ideia central
Este é um texto **simulado** para testes: explica o tópico em poucas linhas.

## Passo a passo
- Primeiro, identifique o que o problema pede.
- Depois, aplique a fórmula certa.
- Por fim, confira as unidades.

## Exemplo
Se um carro anda 100 km em 2 h, a velocidade média é 50 km/h.`;

const FIXTURES: Record<string, unknown> = {
  study_plan: {
    title: 'Plano do 1º semestre (simulado)',
    summary: 'Plano fictício para testes: revisão de Física e prática de Matemática.',
    weeks: [
      {
        week: 1,
        focus: 'Base de cinemática',
        tasks: [
          { subject: 'Física', topic: 'Velocidade média', hours: 2, kind: 'study' },
          { subject: 'Matemática', topic: 'Funções do 1º grau', hours: 1.5, kind: 'practice' },
        ],
        resources: [
          {
            kind: 'video',
            provider: 'youtube',
            title: 'Videoaula: velocidade média (simulado)',
            query: 'velocidade média aula ensino médio',
          },
          {
            kind: 'course',
            provider: 'khan_academy',
            title: 'Curso: cinemática unidimensional',
            query: 'cinemática',
          },
        ],
      },
      {
        week: 2,
        focus: 'Revisão e exercícios',
        tasks: [{ subject: 'Física', topic: 'Movimento uniforme', hours: 2, kind: 'review' }],
      },
    ],
  },
  slides: {
    slides: [
      { title: 'O que é (simulado)', bullets: ['Definição curta do tópico.'] },
      { title: 'Fórmula', bullets: ['v = Δs / Δt', 'Unidade: m/s ou km/h'] },
      { title: 'Erros comuns', bullets: ['Esquecer de converter unidades.'] },
    ],
  },
  exam: {
    title: 'Prova simulada: velocidade média',
    questions: [
      {
        type: 'mc',
        prompt: 'Um carro anda 100 km em 2 h. Qual a velocidade média? (simulado)',
        options: ['25 km/h', '50 km/h', '100 km/h', '200 km/h'],
        answer: 1,
        explanation: 'v = Δs / Δt = 100 / 2 = 50 km/h.',
      },
      {
        type: 'mc',
        prompt: 'Qual a unidade de velocidade no SI? (simulado)',
        options: ['km/h', 'm/s', 'm/s²', 'N'],
        answer: 1,
        explanation: 'No SI, velocidade é medida em metros por segundo.',
      },
      {
        type: 'open',
        prompt: 'Explique a diferença entre velocidade média e instantânea. (simulado)',
        rubric: 'Média: deslocamento total / tempo total. Instantânea: velocidade em um instante.',
      },
    ],
  },
  exam_grading: {
    grades: [
      {
        index: 2,
        score: 7,
        feedback: 'Correção simulada: explicou a média, mas faltou a instantânea.',
        improvements: ['Defina velocidade instantânea.'],
      },
    ],
  },
  external_tests: {
    results: [
      {
        name: 'TOEFL iBT',
        fullName: 'Test of English as a Foreign Language (simulado)',
        purpose: 'Comprova inglês acadêmico para universidades no exterior.',
        acceptedFor: ['Universidades dos EUA e Canadá'],
        sections: ['Reading', 'Listening', 'Speaking', 'Writing'],
        durationMinutes: 120,
        scoreScale: '0 a 120',
        typicalTargets: ['100+ para universidades seletivas'],
        cost: { amount: 250, currency: 'USD' },
        validityYears: 2,
        howToRegister: 'Inscrição online no site oficial.',
        prepTips: ['Faça simulados cronometrados.'],
        officialQuery: 'TOEFL iBT site oficial',
      },
    ],
  },
  vocational_result: {
    summary: 'Resultado simulado: você gosta de entender como as coisas funcionam.',
    areas: [
      { code: 'R', level: 3 },
      { code: 'I', level: 5 },
      { code: 'A', level: 2 },
      { code: 'S', level: 3 },
      { code: 'E', level: 2 },
      { code: 'C', level: 4 },
    ],
    courses: [
      {
        name: 'Engenharia de Computação',
        why: 'Gosta de lógica.',
        careers: ['Desenvolvedor'],
        subjects: ['Matemática'],
      },
      {
        name: 'Física',
        why: 'Curiosidade científica.',
        careers: ['Pesquisador'],
        subjects: ['Física'],
      },
      {
        name: 'Estatística',
        why: 'Gosta de dados.',
        careers: ['Analista de dados'],
        subjects: ['Matemática'],
      },
    ],
    nextSteps: ['Converse com um engenheiro.'],
  },
  essay_enem: {
    criteria: [
      { key: 'c1', score: 160, comment: 'Correção simulada: poucos desvios.' },
      { key: 'c2', score: 150, comment: 'Repertório pertinente.' },
      { key: 'c3', score: 120, comment: 'Argumentos poderiam ser mais aprofundados.' },
      { key: 'c4', score: 160, comment: 'Boa coesão.' },
      { key: 'c5', score: 80, comment: 'Proposta sem detalhamento.' },
    ],
    summary: 'Texto simulado com boa estrutura.',
    strengths: ['Introdução clara'],
    improvements: ['Detalhe a proposta de intervenção.'],
  },
  essay_essay_en: {
    criteria: [
      { key: 'ideas', score: 7, comment: 'Simulated feedback.' },
      { key: 'organization', score: 8, comment: 'Clear paragraphs.' },
      { key: 'language', score: 6.5, comment: 'Vary your vocabulary.' },
      { key: 'mechanics', score: 7.5, comment: 'Few mistakes.' },
    ],
    summary: 'Simulated essay feedback.',
    strengths: ['Clear thesis'],
    improvements: ['Add examples.'],
  },
  report_card: {
    readable: true,
    scaleMax: 10,
    terms: 3,
    subjects: [
      { name: 'Matemática', grades: [8.5, 9, 9.5] },
      { name: 'Português', grades: [7, 7.5, 8] },
      { name: 'Física', grades: [6, 5.5, 6.5] },
      { name: 'História', grades: [9, 9, null] },
    ],
  },
  document: {
    readable: true,
    document: {
      kind: 'olympiad',
      title: 'Olimpíada de Matemática (simulado)',
      issuer: 'Instituto Exemplo',
      result: 'Medalha de prata',
      hours: null,
      issuedOn: '12/11/2025',
      relevance: 'high',
      relevanceNote: 'Premiação nacional em exatas (simulado).',
    },
    official: null,
  },
  universities: {
    results: [
      {
        name: 'Universidade Exemplo (dados fictícios)',
        country: 'Brasil',
        city: 'São Paulo',
        course: 'Engenharia de Computação',
        destination: 'brazil',
        subjects: ['Cálculo', 'Algoritmos', 'Física'],
        cutoff: { value: 780, exam: 'ENEM' },
        tuition: { kind: 'free' },
        durationYears: 5,
        studentProfile: 'Bom desempenho em matemática e física.',
        keyExams: ['ENEM (peso maior em Matemática)', 'Vestibular próprio'],
        boostExams: ['OBMEP', 'Olimpíada Brasileira de Física'],
        volunteering: null,
        scholarships: ['Cotas da Lei 12.711', 'Auxílio permanência'],
        difficulty: 8,
      },
      {
        name: 'Example College (fictional data)',
        country: 'Estados Unidos',
        city: 'Boston',
        course: 'Computer Science',
        destination: 'abroad',
        subjects: ['Programming', 'Discrete Math'],
        cutoff: null,
        tuition: { kind: 'amount', amount: 58000, currency: 'USD', period: 'year' },
        durationYears: 4,
        studentProfile: 'Strong math and English proficiency.',
        keyExams: ['SAT', 'TOEFL', 'Essays'],
        boostExams: ['AP Calculus'],
        volunteering: 'Valorizado: cerca de 100 horas em projetos contínuos.',
        scholarships: ['Need-based financial aid', 'Merit scholarship'],
        difficulty: 7,
      },
    ],
  },
};

export class FakeAiProvider implements StreamingAiProvider {
  readonly name = 'fake';
  calls: CompletionRequest[] = [];
  /** Permite simular respostas ruins nos testes (ex.: JSON inválido nas primeiras tentativas). */
  queue: string[] = [];

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    this.calls.push(req);
    const queued = this.queue.shift();
    if (queued !== undefined) return { content: queued, totalTokens: 100 };
    const system = typeof req.messages[0]?.content === 'string' ? req.messages[0].content : '';
    const task = /\[task:(\w+)\]/.exec(system)?.[1] ?? '';
    return { content: JSON.stringify(FIXTURES[task] ?? {}), totalTokens: 500 };
  }

  /** Fila de respostas de streaming para os testes; vazia = texto padrão em pedaços. */
  streamQueue: string[][] = [];

  async *stream(req: CompletionRequest): AsyncIterable<StreamChunk> {
    this.calls.push(req);
    const parts = this.streamQueue.shift() ?? EXPLANATION.match(/[\s\S]{1,40}/g) ?? [];
    for (const delta of parts) {
      // "[finish:length]" simula o provedor cortando a resposta pelo limite.
      if (delta.startsWith('[finish:')) yield { finish: delta.slice(8, -1) };
      else yield { delta };
    }
    yield { totalTokens: 400 };
  }
}
