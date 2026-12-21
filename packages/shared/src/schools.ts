import { z } from 'zod';
import { emailSchema } from './auth';

/** Provedores públicos: liberar o domínio inteiro abriria a plataforma para qualquer pessoa. */
export const PUBLIC_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.com.br',
  'icloud.com',
  'me.com',
  'bol.com.br',
  'uol.com.br',
  'terra.com.br',
  'proton.me',
  'protonmail.com',
] as const;

export const SCHOOL_MAX_EMAILS = 500;
export const DISCOUNT_MIN = 1;
export const DISCOUNT_MAX = 100;

/** Aceita "@escola.com.br", "https://www.escola.com.br/", maiúsculas e espaços. */
export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^.*@/, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '');
}

/** Lista de e-mails colada em texto: separa por quebra de linha, vírgula, ponto e vírgula ou espaço. */
export function splitEmails(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export const schoolDomainSchema = z
  .string()
  .transform(normalizeDomain)
  .pipe(
    z
      .string()
      .max(120)
      .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)
      .refine((d) => !(PUBLIC_EMAIL_DOMAINS as readonly string[]).includes(d), {
        message: 'public_domain',
      }),
  );

export const schoolEmailsSchema = z.array(emailSchema).max(SCHOOL_MAX_EMAILS);

export const schoolCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    emailDomain: z
      .string()
      .optional()
      .transform((d) => (d && d.trim() ? d : undefined))
      .pipe(schoolDomainSchema.optional()),
    emails: schoolEmailsSchema.default([]),
    discountPercent: z.number().int().min(DISCOUNT_MIN).max(DISCOUNT_MAX).default(10),
  })
  .refine((s) => !!s.emailDomain || s.emails.length > 0, {
    path: ['emailDomain'],
    message: 'domain_or_emails',
  });
export type SchoolCreate = z.input<typeof schoolCreateSchema>;

export const schoolEmailsAddSchema = z.object({ emails: schoolEmailsSchema.min(1) });
