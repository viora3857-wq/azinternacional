import { z } from 'zod';
import { CREDENTIAL_KINDS, CREDENTIAL_RANGES, type CredentialKind } from './credentials';

export const ACHIEVEMENT_KINDS = ['diploma', 'certificate', 'olympiad', 'exam', 'other'] as const;
export type AchievementKind = (typeof ACHIEVEMENT_KINDS)[number];
export const RELEVANCES = ['high', 'medium', 'low'] as const;
export type Relevance = (typeof RELEVANCES)[number];

export const ACHIEVEMENTS_MAX = 100;

const fields = {
  kind: z.enum(ACHIEVEMENT_KINDS),
  title: z.string().trim().min(2).max(160),
  issuer: z.string().trim().min(1).max(120).nullable(),
  /** Resultado como está no documento: "Medalha de ouro", "92/100". */
  result: z.string().trim().min(1).max(120).nullable(),
  hours: z.number().int().min(1).max(10000).nullable(),
  issuedOn: z.iso.date().nullable(),
  /** Peso estimado pela IA em candidaturas; null quando o aluno cadastra sem foto. */
  relevance: z.enum(RELEVANCES).nullable(),
  relevanceNote: z.string().trim().min(1).max(300).nullable(),
};

export const achievementInputSchema = z.object(fields);
export type AchievementInput = z.infer<typeof achievementInputSchema>;

export type Verification = 'none' | 'requested' | 'verified' | 'rejected';

export interface AchievementRecord extends AchievementInput {
  id: string;
  verification: Verification;
  createdAt: string;
}

/** O que a IA devolve ao ler o documento. Quando é um exame oficial, "official" traz a nota. */
export const documentExtractionSchema = z.discriminatedUnion('readable', [
  z.object({ readable: z.literal(false) }),
  z.object({
    readable: z.literal(true),
    document: achievementInputSchema,
    official: z
      .object({
        kind: z.enum(CREDENTIAL_KINDS),
        score: z.number(),
        takenOn: z.iso.date().nullable(),
      })
      .nullable(),
  }),
]);
export type DocumentExtraction = z.infer<typeof documentExtractionSchema>;

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) || null : null;
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null =>
  list.find((x) => x.toLowerCase() === String(v ?? '').toLowerCase()) ?? null;

/** Aceita YYYY-MM-DD e DD/MM/YYYY; qualquer outra coisa (só o ano, data impossível) vira null. */
export function normalizeDate(v: unknown): string | null {
  const s = String(v ?? '').trim();
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const iso = br ? `${br[3]}-${br[2]!.padStart(2, '0')}-${br[1]!.padStart(2, '0')}` : s;
  return z.iso.date().safeParse(iso).success ? iso : null;
}

/** Corrige pequenos desvios de formato da IA. Não inventa: campo duvidoso vira null. */
export function normalizeDocumentDraft(raw: unknown): unknown {
  const root = obj(raw);
  if (root.readable !== true) return { readable: false };
  const d = obj(root.document ?? root);
  const o = obj(root.official);
  const hours = Math.round(Number(d.hours));
  const kind: CredentialKind | null = oneOf(o.kind, CREDENTIAL_KINDS);
  const score = o.score === null || o.score === '' ? NaN : Number(o.score);
  const range = kind && CREDENTIAL_RANGES[kind];
  const relevance = oneOf(d.relevance, RELEVANCES);
  return {
    readable: true,
    document: {
      kind: oneOf(d.kind, ACHIEVEMENT_KINDS) ?? 'other',
      title: str(d.title, 160),
      issuer: str(d.issuer, 120),
      result: str(d.result, 120),
      hours: hours >= 1 && hours <= 10000 ? hours : null,
      issuedOn: normalizeDate(d.issuedOn),
      relevance,
      relevanceNote: relevance ? str(d.relevanceNote, 300) : null,
    },
    official:
      range && score >= range.min && score <= range.max
        ? { kind, score, takenOn: normalizeDate(o.takenOn) }
        : null,
  };
}
