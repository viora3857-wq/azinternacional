import {
  finalizeResult,
  gradeMultipleChoice,
  type AchievementInput,
  type CredentialInput,
  type EssayRequest,
  type EssayResult,
  type ExamAnswer,
  type ExamRequest,
  type ExamResult,
  type GeneratedExam,
  type ReportCardSave,
  type StudyPlan,
  type StudyPlanRequest,
  type University,
  type Verification,
  type VocationalResult,
  type VocationalTurn,
} from '@az/shared';

/**
 * Conteúdo FICTÍCIO da escola de demonstração. Nenhuma pessoa, nota ou documento é real.
 * O teste unitário valida tudo com os mesmos schemas usados para dados de verdade.
 */
export const DEMO_SCHOOL_NAME = 'Colégio Demonstração';
// Domínio reservado (RFC 2606): nunca recebe e-mail.
export const DEMO_DOMAIN = 'demo.example';
export const DEMO_LOGINS = {
  admin: `coordenacao@${DEMO_DOMAIN}`,
  teacher: `professor@${DEMO_DOMAIN}`,
  student: `marina.duarte@${DEMO_DOMAIN}`,
} as const;
export const DEMO_TEACHER_CLASS = '3A';

export interface DemoExam {
  request: ExamRequest;
  exam: GeneratedExam;
  answers: ExamAnswer[];
  result: ExamResult;
  daysAgo: number;
}
export interface DemoStudent {
  name: string;
  email: string;
  className: string;
  lastSeenDaysAgo: number;
  aiTokens: number;
  reportCards: (ReportCardSave & { daysAgo: number })[];
  exams: DemoExam[];
  plans: { request: StudyPlanRequest; plan: StudyPlan; done: string[]; daysAgo: number }[];
  essays: { request: EssayRequest; result: EssayResult; daysAgo: number }[];
  vocational: { turns: VocationalTurn[]; result: VocationalResult; daysAgo: number }[];
  achievements: (Omit<AchievementInput, 'issuedOn'> & {
    issuedDaysAgo: number;
    verification: Verification;
  })[];
  credentials: (Omit<CredentialInput, 'takenOn'> & { takenDaysAgo: number })[];
  universities: University[];
}

const mc = (prompt: string, options: string[], answer: number, explanation: string) => ({
  type: 'mc' as const,
  prompt,
  options,
  answer,
  explanation,
});

const EXAMS = {
  matematica: {
    request: {
      subject: 'Matemática',
      topic: 'Função do 1º grau',
      difficulty: 'medium',
      mcCount: 4,
      openCount: 0,
    },
    exam: {
      title: 'Função do 1º grau',
      questions: [
        mc(
          'Qual é o valor de f(3) na função f(x) = 2x + 1?',
          ['5', '6', '7', '9'],
          2,
          'Substituindo x por 3: 2 · 3 + 1 = 7.',
        ),
        mc(
          'Qual é a raiz da função f(x) = 3x − 12?',
          ['−4', '3', '4', '12'],
          2,
          'A raiz é o valor de x que zera a função: 3x = 12, logo x = 4.',
        ),
        mc(
          'Um táxi cobra R$ 6,00 fixos mais R$ 3,00 por quilômetro. Quanto custa uma corrida de 8 km?',
          ['R$ 24,00', 'R$ 27,00', 'R$ 30,00', 'R$ 33,00'],
          2,
          'O preço é 6 + 3 · 8 = 30 reais.',
        ),
        mc(
          'Em f(x) = −2x + 5, a função é:',
          ['crescente', 'decrescente', 'constante', 'quadrática'],
          1,
          'O coeficiente de x é negativo (−2), então a função é decrescente.',
        ),
      ],
    },
  },
  fisica: {
    request: {
      subject: 'Física',
      topic: 'Leis de Newton',
      difficulty: 'medium',
      mcCount: 4,
      openCount: 0,
    },
    exam: {
      title: 'Leis de Newton',
      questions: [
        mc(
          'Qual força resultante dá a um corpo de 4 kg uma aceleração de 3 m/s²?',
          ['7 N', '10 N', '12 N', '16 N'],
          2,
          'Pela 2ª lei, F = m · a = 4 · 3 = 12 N.',
        ),
        mc(
          'Um livro em repouso sobre a mesa está em equilíbrio porque:',
          [
            'nenhuma força atua sobre ele',
            'a força resultante sobre ele é zero',
            'seu peso é zero',
            'a mesa não exerce força',
          ],
          1,
          'O peso e a força normal se equilibram, e a resultante é zero.',
        ),
        mc(
          'Ao empurrar uma parede, você sente a parede empurrar de volta. Isso ilustra:',
          ['a 1ª lei de Newton', 'a 2ª lei de Newton', 'a 3ª lei de Newton', 'a lei de Hooke'],
          2,
          'É o par de ação e reação, descrito pela 3ª lei.',
        ),
        mc(
          'Com a mesma força, dobrar a massa de um corpo faz sua aceleração:',
          ['dobrar', 'cair pela metade', 'não mudar', 'quadruplicar'],
          1,
          'Como a = F / m, o dobro da massa resulta em metade da aceleração.',
        ),
      ],
    },
  },
  quimica: {
    request: {
      subject: 'Química',
      topic: 'Balanceamento de equações',
      difficulty: 'easy',
      mcCount: 4,
      openCount: 0,
    },
    exam: {
      title: 'Balanceamento de equações',
      questions: [
        mc(
          'Em 2 H₂ + O₂ → 2 X, qual substância é X?',
          ['H₂O₂', 'H₂O', 'OH', 'HO₂'],
          1,
          'São 4 átomos de H e 2 de O de cada lado, o que corresponde a 2 H₂O.',
        ),
        mc(
          'Balancear uma equação garante a conservação:',
          ['do volume', 'da cor', 'dos átomos', 'da temperatura'],
          2,
          'O número de átomos de cada elemento é igual nos dois lados.',
        ),
        mc(
          'Qual coeficiente completa N₂ + __ H₂ → 2 NH₃?',
          ['1', '2', '3', '6'],
          2,
          'Há 6 átomos de H no produto, portanto são necessários 3 H₂.',
        ),
        mc(
          'Ao balancear uma equação, podemos alterar:',
          ['os índices', 'os coeficientes', 'os símbolos', 'os produtos'],
          1,
          'Mudar os índices mudaria a substância; só os coeficientes podem mudar.',
        ),
      ],
    },
  },
  biologia: {
    request: {
      subject: 'Biologia',
      topic: 'Citologia',
      difficulty: 'easy',
      mcCount: 4,
      openCount: 0,
    },
    exam: {
      title: 'Citologia',
      questions: [
        mc(
          'Qual organela é a principal responsável pela produção de ATP?',
          ['Ribossomo', 'Mitocôndria', 'Lisossomo', 'Complexo golgiense'],
          1,
          'A respiração celular, que produz a maior parte do ATP, ocorre na mitocôndria.',
        ),
        mc(
          'Qual estrutura existe em células vegetais, mas não em animais?',
          ['Membrana plasmática', 'Ribossomo', 'Parede de celulose', 'Mitocôndria'],
          2,
          'A parede celular de celulose é característica das células vegetais.',
        ),
        mc(
          'Onde ocorre a síntese de proteínas?',
          ['Nos ribossomos', 'Nos lisossomos', 'No vacúolo', 'No centríolo'],
          0,
          'Os ribossomos unem aminoácidos e formam as proteínas.',
        ),
        mc(
          'Células procariontes não possuem:',
          ['DNA', 'membrana plasmática', 'núcleo delimitado', 'ribossomos'],
          2,
          'Nas procariontes o DNA fica no citoplasma, sem envoltório nuclear.',
        ),
      ],
    },
  },
} satisfies Record<string, { request: ExamRequest; exam: GeneratedExam }>;
type ExamKey = keyof typeof EXAMS;

/** Prova com as primeiras `right` questões certas e as demais erradas. */
function solved(key: ExamKey, right: number, daysAgo: number): DemoExam {
  const { request, exam } = EXAMS[key];
  const answers = exam.questions.map((q, i) => (i < right ? q.answer : (q.answer + 1) % 4));
  return {
    request,
    exam,
    answers,
    result: finalizeResult(gradeMultipleChoice(exam, answers)),
    daysAgo,
  };
}

const SUBJECTS = [
  'Matemática',
  'Física',
  'Química',
  'Biologia',
  'Português',
  'História',
  'Geografia',
  'Inglês',
];
/** Metade da variação entre os bimestres, na ordem de SUBJECTS. */
const TREND = [0.4, 0.2, -0.3, 0.1, 0.3, 0, -0.1, 0.2];
const clamp = (n: number) => Math.round(Math.min(10, Math.max(0, n)) * 10) / 10;

/** Boletim de 2 bimestres; `averages` segue a ordem de SUBJECTS. */
function card(averages: number[], daysAgo = 20) {
  return {
    label: '1º semestre',
    scaleMax: 10,
    terms: 2,
    subjects: SUBJECTS.map((name, i) => ({
      name,
      grades: [clamp(averages[i]! - TREND[i]!), clamp(averages[i]! + TREND[i]!)],
    })),
    daysAgo,
  };
}

const PLAN_REQUEST: StudyPlanRequest = {
  semester: 'Próximo semestre',
  goal: 'Reforçar exatas para o ENEM',
  weeklyHours: 6,
  weeks: 4,
  subjects: ['Física', 'Matemática', 'Química'],
  notes: '',
};
const PLAN: StudyPlan = {
  title: 'Reforço de exatas para o ENEM',
  summary:
    'Foco em Física e Matemática, as matérias com menor média no boletim, com revisão semanal de Química.',
  weeks: [
    {
      week: 1,
      focus: 'Movimento e funções',
      tasks: [
        { subject: 'Física', topic: 'Velocidade média', hours: 2, kind: 'study' },
        { subject: 'Matemática', topic: 'Função do 1º grau', hours: 2, kind: 'study' },
        { subject: 'Química', topic: 'Balanceamento de equações', hours: 2, kind: 'practice' },
      ],
      resources: [
        {
          kind: 'video',
          provider: 'khan_academy',
          title: 'Introdução às funções',
          query: 'função do primeiro grau',
        },
      ],
    },
    {
      week: 2,
      focus: 'Forças e função quadrática',
      tasks: [
        { subject: 'Física', topic: 'Leis de Newton', hours: 2.5, kind: 'study' },
        { subject: 'Matemática', topic: 'Função quadrática', hours: 2, kind: 'study' },
        { subject: 'Química', topic: 'Estequiometria', hours: 1.5, kind: 'practice' },
      ],
      resources: [
        {
          kind: 'video',
          provider: 'youtube',
          title: 'Leis de Newton',
          query: 'leis de newton ensino médio',
        },
      ],
    },
    {
      week: 3,
      focus: 'Energia e probabilidade',
      tasks: [
        { subject: 'Física', topic: 'Trabalho e energia', hours: 2.5, kind: 'study' },
        { subject: 'Matemática', topic: 'Probabilidade', hours: 2, kind: 'practice' },
        { subject: 'Química', topic: 'Soluções', hours: 1.5, kind: 'study' },
      ],
      resources: [],
    },
    {
      week: 4,
      focus: 'Revisão geral',
      tasks: [
        { subject: 'Física', topic: 'Revisão de mecânica', hours: 2, kind: 'review' },
        { subject: 'Matemática', topic: 'Questões de funções', hours: 2, kind: 'practice' },
        { subject: 'Química', topic: 'Revisão de cálculos químicos', hours: 2, kind: 'review' },
      ],
      resources: [],
    },
  ],
};
const plan = (done: string[], daysAgo = 10) => ({
  request: PLAN_REQUEST,
  plan: PLAN,
  done,
  daysAgo,
});

const ESSAY: DemoStudent['essays'][number] = {
  request: {
    kind: 'enem',
    theme: 'Caminhos para ampliar o acesso à leitura entre jovens no Brasil',
    text: `A leitura amplia o repertório e a autonomia de quem está em formação. Apesar disso, muitos jovens brasileiros têm pouco contato com livros fora das tarefas escolares. Esse cenário se relaciona à oferta desigual de bibliotecas e à falta de incentivo no cotidiano.

Em primeiro lugar, o acesso aos livros depende de onde o jovem mora. Quando o bairro não tem biblioteca e a escola conta com um acervo antigo, ler por vontade própria se torna difícil. Assim, o hábito acaba restrito a quem pode comprar livros.

Além disso, a leitura costuma ser apresentada apenas como obrigação. Sem espaço para escolher o que ler e conversar sobre as obras, o estudante associa o livro à prova, e não à descoberta.

Portanto, as prefeituras devem ampliar os acervos das escolas e abrir esses espaços à comunidade nos fins de semana, por meio de parcerias com bibliotecas públicas. As escolas, por sua vez, podem criar clubes de leitura com títulos escolhidos pelos alunos, a fim de transformar a leitura em um hábito.`,
  },
  result: {
    criteria: [
      { key: 'c1', score: 160, comment: 'Bom domínio da norma-padrão, com poucos desvios.' },
      { key: 'c2', score: 160, comment: 'Tema bem compreendido. Falta repertório sociocultural.' },
      { key: 'c3', score: 120, comment: 'Argumentos coerentes, mas ainda pouco desenvolvidos.' },
      { key: 'c4', score: 160, comment: 'Conectivos adequados entre os parágrafos.' },
      { key: 'c5', score: 160, comment: 'Proposta com agente, ação, meio e finalidade.' },
    ],
    summary:
      'Texto claro e bem organizado. O próximo passo é sustentar os argumentos com dados ou referências.',
    strengths: ['Estrutura bem definida', 'Proposta de intervenção detalhada'],
    improvements: [
      'Inclua um repertório sociocultural, como um livro ou dado de fonte confiável',
      'Aprofunde o segundo argumento com um exemplo concreto',
    ],
  },
  daysAgo: 6,
};

const VOCATIONAL: DemoStudent['vocational'][number] = {
  turns: [
    { role: 'guide', text: 'Que tipo de atividade faz você perder a noção do tempo?' },
    { role: 'student', text: 'Montar coisas e entender como elas funcionam.' },
    { role: 'guide', text: 'E quais matérias mais despertam sua curiosidade?' },
    { role: 'student', text: 'Biologia e Química, principalmente as aulas de laboratório.' },
    { role: 'guide', text: 'Você prefere trabalhar com pessoas, ideias ou equipamentos?' },
    { role: 'student', text: 'Com ideias e equipamentos, mas quero que ajude as pessoas.' },
    { role: 'guide', text: 'Como você se vê daqui a dez anos?' },
    { role: 'student', text: 'Criando algo para a área da saúde.' },
  ],
  result: {
    summary:
      'Seu perfil une curiosidade científica, gosto por construir e vontade de ajudar. Cursos que ligam tecnologia e saúde combinam com esse conjunto.',
    areas: [
      { code: 'R', level: 4 },
      { code: 'I', level: 5 },
      { code: 'A', level: 2 },
      { code: 'S', level: 4 },
      { code: 'E', level: 2 },
      { code: 'C', level: 3 },
    ],
    courses: [
      {
        name: 'Engenharia Biomédica',
        why: 'Une construção de equipamentos e saúde, os dois temas que você mais citou.',
        careers: ['Equipamentos médicos', 'Pesquisa em saúde'],
        subjects: ['Física', 'Biologia', 'Matemática'],
      },
      {
        name: 'Biotecnologia',
        why: 'Aproveita seu interesse por laboratório, Biologia e Química.',
        careers: ['Pesquisa', 'Indústria farmacêutica'],
        subjects: ['Biologia', 'Química'],
      },
      {
        name: 'Farmácia',
        why: 'Trabalho de laboratório com efeito direto na vida das pessoas.',
        careers: ['Análises clínicas', 'Desenvolvimento de medicamentos'],
        subjects: ['Química', 'Biologia'],
      },
    ],
    nextSteps: [
      'Converse com alguém que estude Engenharia Biomédica',
      'Reforce Física, que tem peso nesses cursos',
    ],
  },
  daysAgo: 12,
};

const university = (
  u: Pick<University, 'name' | 'country' | 'city' | 'course' | 'destination'> & Partial<University>,
): University => ({
  subjects: ['Física', 'Matemática', 'Biologia'],
  cutoff: null,
  tuition: { kind: 'not_found' },
  durationYears: 5,
  studentProfile: 'Exemplo fictício para demonstração.',
  keyExams: ['ENEM'],
  boostExams: ['Olimpíadas científicas'],
  volunteering: null,
  scholarships: [],
  difficulty: 7,
  ...u,
});

type Extra = Partial<Omit<DemoStudent, 'name' | 'email' | 'className'>>;
function student(name: string, className: string, averages: number[], extra: Extra): DemoStudent {
  const email = `${name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, '.')}@${DEMO_DOMAIN}`;
  return {
    name,
    email,
    className,
    lastSeenDaysAgo: 1,
    aiTokens: 60_000,
    reportCards: averages.length ? [card(averages)] : [],
    exams: [],
    plans: [],
    essays: [],
    vocational: [],
    achievements: [],
    credentials: [],
    universities: [],
    ...extra,
  };
}

export const DEMO_STUDENTS: DemoStudent[] = [
  student('Marina Duarte', '3A', [6.2, 5.3, 7.1, 8.6, 8.2, 7.9, 7.5, 9], {
    lastSeenDaysAgo: 0,
    aiTokens: 180_000,
    exams: [
      solved('matematica', 2, 15),
      solved('fisica', 2, 9),
      solved('matematica', 3, 5),
      solved('biologia', 4, 2),
    ],
    plans: [plan(['1-0', '1-1', '1-2', '2-0'])],
    essays: [ESSAY],
    vocational: [VOCATIONAL],
    achievements: [
      {
        kind: 'olympiad',
        title: 'Olimpíada de Ciências (exemplo)',
        issuer: 'Organização fictícia',
        result: 'Medalha de prata',
        hours: null,
        issuedDaysAgo: 120,
        relevance: 'high',
        relevanceNote: 'Medalhas em olimpíadas científicas fortalecem candidaturas em exatas.',
        verification: 'verified',
      },
      {
        kind: 'certificate',
        title: 'Curso de programação para iniciantes (exemplo)',
        issuer: 'Instituto fictício',
        result: null,
        hours: 40,
        issuedDaysAgo: 60,
        relevance: 'medium',
        relevanceNote: 'Mostra iniciativa e interesse por tecnologia.',
        verification: 'requested',
      },
    ],
    credentials: [{ kind: 'TOEFL', score: 88, takenDaysAgo: 90 }],
    universities: [
      university({
        name: 'Universidade Exemplo do Brasil',
        country: 'Brasil',
        city: 'São Paulo',
        course: 'Engenharia Biomédica',
        destination: 'brazil',
        cutoff: { value: 745, exam: 'ENEM' },
        tuition: { kind: 'free' },
      }),
      university({
        name: 'Example State University',
        country: 'Estados Unidos',
        city: null,
        course: 'Biomedical Engineering',
        destination: 'abroad',
        tuition: { kind: 'amount', amount: 32000, currency: 'USD', period: 'year' },
        durationYears: 4,
        keyExams: ['SAT', 'TOEFL'],
        scholarships: ['Bolsa por mérito acadêmico'],
      }),
    ],
  }),
  student('Caio Prado', '3A', [4.8, 4.4, 5.6, 6.8, 7, 7.2, 6.9, 6.5], {
    lastSeenDaysAgo: 2,
    exams: [solved('fisica', 1, 8), solved('matematica', 2, 4)],
    plans: [plan(['1-0'])],
  }),
  student('Lia Monteiro', '3A', [9.1, 8.7, 8.9, 9.2, 8.4, 8.8, 8.5, 9.4], {
    exams: [solved('fisica', 4, 7), solved('quimica', 4, 3)],
    plans: [plan(['1-0', '1-1', '1-2', '2-0', '2-1', '2-2'])],
    vocational: [VOCATIONAL],
    achievements: [
      {
        kind: 'certificate',
        title: 'Feira de ciências (exemplo)',
        issuer: 'Instituto fictício',
        result: '1º lugar',
        hours: 20,
        issuedDaysAgo: 45,
        relevance: null,
        relevanceNote: null,
        verification: 'requested',
      },
    ],
  }),
  student('Theo Bastos', '3A', [5.5, 5, 6.1, 7.3, 6.4, 7, 7.1, 7.8], {
    lastSeenDaysAgo: 19,
    exams: [solved('quimica', 2, 20)],
  }),
  student('Nina Falcão', '3A', [6.9, 6, 6.6, 7.7, 8.9, 8.6, 8, 8.3], {
    lastSeenDaysAgo: 3,
    plans: [plan([])],
    essays: [ESSAY],
  }),
  student('Davi Rocha', '2A', [7.4, 6.8, 7, 7.5, 6.2, 6.6, 7.2, 6], {
    exams: [solved('matematica', 3, 6)],
  }),
  student('Helena Braga', '2A', [5.1, 4.7, 5.4, 6.9, 7.8, 8.1, 7.7, 7.4], {
    lastSeenDaysAgo: 5,
    exams: [solved('fisica', 1, 11), solved('biologia', 3, 5)],
    plans: [plan(['1-0', '1-2'])],
  }),
  student('Igor Salles', '2A', [8.2, 7.9, 7.6, 7.1, 6.7, 6.3, 6.8, 7], {
    exams: [solved('fisica', 3, 4)],
  }),
  student('Júlia Nogueira', '2A', [6.4, 5.7, 6.2, 8, 8.5, 8.2, 8.1, 8.8], {
    lastSeenDaysAgo: 34,
    aiTokens: 0,
  }),
  student('Otávio Lemos', '2B', [4.2, 3.9, 4.8, 5.9, 6.1, 6.5, 6.4, 5.2], {
    lastSeenDaysAgo: 16,
    exams: [solved('quimica', 1, 17)],
  }),
  student('Bianca Torres', '2B', [7.8, 7.2, 8.1, 8.8, 7.9, 8.3, 7.6, 8], {
    exams: [solved('biologia', 4, 3), solved('quimica', 3, 1)],
    plans: [plan(['1-0', '1-1'])],
  }),
  student('Rafael Pinho', '2B', [6, 5.2, 5.8, 6.7, 7.3, 7.1, 7, 6.9], {
    lastSeenDaysAgo: 4,
    exams: [solved('matematica', 2, 7)],
  }),
];
