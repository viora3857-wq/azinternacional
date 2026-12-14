import type { AiProvider, CompletionRequest, CompletionResult } from './ai.types';

/**
 * SOMENTE DESENVOLVIMENTO E TESTES. Respostas fixas, por tarefa, para exercitar o fluxo sem custo.
 * A configuração recusa AI_PROVIDER=fake em produção. Nada aqui é mostrado como resultado real.
 */
const FIXTURES: Record<string, unknown> = {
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

export class FakeAiProvider implements AiProvider {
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
}
