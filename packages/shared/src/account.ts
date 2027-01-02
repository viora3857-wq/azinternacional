import { z } from 'zod';
import { emailSchema } from './auth';
import { localeSchema, type Locale } from './locales';
import type { Role } from './roles';

export const ACCOUNT_STATUSES = ['onboarding_required', 'consent_required', 'active'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface Me {
  id: string;
  email: string;
  displayName: string | null;
  role: Role;
  locale: Locale;
  status: AccountStatus;
  mfaEnabled: boolean;
  hasPassword: boolean;
  /** isDemo: conta da escola de demonstração, com dados fictícios. */
  /** logo: versão da imagem, ou null sem logo. */
  school: { id: string; name: string; isDemo: boolean; logo: string | null } | null;
  createdAt: string;
}

export const displayNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  // Letras (qualquer idioma), espaços, hífen, apóstrofo e ponto. Bloqueia markup e caracteres de controle.
  .regex(/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u);

export const onboardingSchema = z.object({
  displayName: displayNameSchema,
  locale: localeSchema,
  acceptTerms: z.literal(true),
  acceptPrivacy: z.literal(true),
});
/** Novo aceite quando os termos ou a política mudam. */
export const consentSchema = onboardingSchema.pick({ acceptTerms: true, acceptPrivacy: true });
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const updateProfileSchema = z
  .object({ displayName: displayNameSchema.optional(), locale: localeSchema.optional() })
  .refine((v) => v.displayName !== undefined || v.locale !== undefined, { message: 'empty' });

export const deleteAccountSchema = z.object({ confirmEmail: emailSchema });
