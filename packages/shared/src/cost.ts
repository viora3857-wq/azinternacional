import type { Tuition } from './universities';

export const COST_HORIZONS = ['3m', '6m', '1y', 'full'] as const;
export type CostHorizon = (typeof COST_HORIZONS)[number];

export type CostEstimate =
  | { kind: 'free' }
  | { kind: 'not_found' }
  | { kind: 'amount'; currency: string; values: Record<CostHorizon, number | null> };

/**
 * Calculadora de custo: só matemática, sem IA.
 * Converte mensalidade/anuidade em custo de 3 meses, 6 meses, 1 ano e curso completo.
 * "Curso completo" fica null se a duração não for conhecida.
 */
export function estimateCost(tuition: Tuition, durationYears: number | null): CostEstimate {
  if (tuition.kind !== 'amount') return { kind: tuition.kind };
  const monthly = tuition.period === 'month' ? tuition.amount : tuition.amount / 12;
  const money = (n: number) => Math.round(n * 100) / 100;
  return {
    kind: 'amount',
    currency: tuition.currency,
    values: {
      '3m': money(monthly * 3),
      '6m': money(monthly * 6),
      '1y': money(monthly * 12),
      full: durationYears === null ? null : money(monthly * 12 * durationYears),
    },
  };
}
