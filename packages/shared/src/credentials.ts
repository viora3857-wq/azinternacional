import { z } from 'zod';

/** Únicas credenciais usadas no cálculo de probabilidade: todas verificáveis por documento oficial. */
export const CREDENTIAL_KINDS = ['ENEM', 'TOEFL', 'IELTS', 'CAMBRIDGE', 'SAT'] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];

/** Faixa oficial de cada exame (nota total). */
export const CREDENTIAL_RANGES: Record<CredentialKind, { min: number; max: number; step: number }> =
  {
    ENEM: { min: 0, max: 1000, step: 0.1 },
    TOEFL: { min: 0, max: 120, step: 1 },
    IELTS: { min: 0, max: 9, step: 0.5 },
    CAMBRIDGE: { min: 80, max: 230, step: 1 },
    SAT: { min: 400, max: 1600, step: 10 },
  };

export const credentialInputSchema = z
  .object({
    kind: z.enum(CREDENTIAL_KINDS),
    score: z.number(),
    /** Data do exame (YYYY-MM-DD). */
    takenOn: z.iso.date(),
  })
  .refine(
    (c) => c.score >= CREDENTIAL_RANGES[c.kind].min && c.score <= CREDENTIAL_RANGES[c.kind].max,
    {
      path: ['score'],
      message: 'range',
    },
  );
export type CredentialInput = z.infer<typeof credentialInputSchema>;

export interface CredentialRecord extends CredentialInput {
  id: string;
  createdAt: string;
}
