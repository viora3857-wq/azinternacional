import { CREDENTIAL_RANGES, type CredentialInput, type CredentialKind } from './credentials';

/**
 * Probabilidade de aprovação: REGRA DETERMINÍSTICA, explicável e testada.
 * A IA só fornece a dificuldade base da faculdade (1 a 10). Todo o resto é conta.
 *
 * 1. Só valem credenciais verificáveis: ENEM (Brasil); TOEFL/IELTS/Cambridge e SAT (exterior).
 *    TOEFL e IELTS valem 2 anos a partir da data do exame (regra das próprias provas).
 * 2. Cada nota é normalizada para 0..1 dentro da faixa oficial do exame.
 * 3. Força do aluno:
 *    - Brasil: a melhor nota do ENEM.
 *    - Exterior: média entre o melhor exame de idioma e o SAT; falta de um deles vale 0 nessa parte.
 * 4. Exigência = 0,35 + 0,06 x dificuldade (dificuldade 1 = 0,41; dificuldade 10 = 0,95).
 * 5. Probabilidade = curva logística da diferença (força - exigência), entre 3% e 97%,
 *    arredondada de 5 em 5. Sem credencial relevante: resultado "???" (null).
 */
export type Destination = 'brazil' | 'abroad';

export interface ProbabilityStep {
  key: 'normalized' | 'strength' | 'required' | 'result' | 'missing' | 'expired';
  kind?: CredentialKind;
  value?: number;
}

export interface ProbabilityResult {
  /** 0..100, ou null quando não há credencial suficiente ("???"). */
  percent: number | null;
  strength: number | null;
  required: number;
  steps: ProbabilityStep[];
}

const LANGUAGE: CredentialKind[] = ['TOEFL', 'IELTS', 'CAMBRIDGE'];
const EXPIRES_IN_YEARS: Partial<Record<CredentialKind, number>> = { TOEFL: 2, IELTS: 2 };

export function normalizeScore(kind: CredentialKind, score: number): number {
  const r = CREDENTIAL_RANGES[kind];
  return Math.min(1, Math.max(0, (score - r.min) / (r.max - r.min)));
}

function isExpired(c: CredentialInput, today: Date): boolean {
  const years = EXPIRES_IN_YEARS[c.kind];
  if (!years) return false;
  const limit = new Date(`${c.takenOn}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + years);
  return limit < today;
}

export function requiredScore(difficulty: number): number {
  const d = Math.min(10, Math.max(1, difficulty));
  return 0.35 + 0.06 * d;
}

export function admissionProbability(input: {
  destination: Destination;
  difficulty: number;
  credentials: CredentialInput[];
  today?: Date;
}): ProbabilityResult {
  const today = input.today ?? new Date();
  const steps: ProbabilityStep[] = [];
  const best = new Map<CredentialKind, number>();
  for (const c of input.credentials) {
    if (isExpired(c, today)) {
      steps.push({ key: 'expired', kind: c.kind });
      continue;
    }
    const n = normalizeScore(c.kind, c.score);
    if (n > (best.get(c.kind) ?? -1)) best.set(c.kind, n);
  }
  const required = Math.round(requiredScore(input.difficulty) * 100) / 100;

  let strength: number | null = null;
  if (input.destination === 'brazil') {
    const enem = best.get('ENEM');
    if (enem !== undefined) {
      steps.push({ key: 'normalized', kind: 'ENEM', value: enem });
      strength = enem;
    } else {
      steps.push({ key: 'missing', kind: 'ENEM' });
    }
  } else {
    const langs = LANGUAGE.filter((k) => best.has(k)).map((k) => ({ k, v: best.get(k)! }));
    const lang = langs.sort((a, b) => b.v - a.v)[0];
    const sat = best.get('SAT');
    if (lang) steps.push({ key: 'normalized', kind: lang.k, value: lang.v });
    else steps.push({ key: 'missing', kind: 'TOEFL' });
    if (sat !== undefined) steps.push({ key: 'normalized', kind: 'SAT', value: sat });
    else steps.push({ key: 'missing', kind: 'SAT' });
    if (lang || sat !== undefined) strength = ((lang?.v ?? 0) + (sat ?? 0)) / 2;
  }

  if (strength === null) return { percent: null, strength: null, required, steps };
  const s = Math.round(strength * 100) / 100;
  steps.push({ key: 'strength', value: s }, { key: 'required', value: required });
  const raw = 1 / (1 + Math.exp(-12 * (strength - required)));
  const percent = Math.round(Math.min(0.97, Math.max(0.03, raw)) * 20) * 5;
  steps.push({ key: 'result', value: percent });
  return { percent, strength: s, required, steps };
}
