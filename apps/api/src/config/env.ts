import { z } from 'zod';

const base64Key32 = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'deve ser 32 bytes em base64');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** Origem pública do front-end. Usada nos links de e-mail e na checagem de Origin (CSRF). */
    APP_URL: z.url(),
    /** Saltos de proxy confiáveis (Cloudflare + plataforma). Define de onde vem o IP real. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),

    DATABASE_URL: z
      .string()
      .min(1)
      // Falha na inicialização com mensagem clara (senha com caractere especial quebra a URL).
      .refine((v) => {
        try {
          return ['postgres:', 'postgresql:'].includes(new URL(v).protocol);
        } catch {
          return false;
        }
      }, 'endereço inválido: confira a senha (só letras e números) e se não sobraram colchetes ou espaços'),
    DATABASE_SSL: z.enum(['disable', 'require']).default('disable'),
    /**
     * Certificado raiz do Supabase (PEM). O Supabase assina com CA própria, que o Node não conhece.
     * Supabase > Project Settings > Database > SSL Configuration > Download certificate.
     * Pode ser colado com quebras de linha reais ou com \n literais.
     */
    DATABASE_SSL_CA: z
      .string()
      .transform((v) => v.replace(/\\n/g, '\n').trim())
      .refine(
        (v) =>
          v.startsWith('-----BEGIN CERTIFICATE-----') && v.includes('-----END CERTIFICATE-----'),
        'deve ser um certificado PEM (-----BEGIN CERTIFICATE----- ...)',
      )
      .optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

    /** Pedidos às rotas públicas de auth/consentimento por IP a cada 15 min. */
    // Por IP, e uma escola inteira usa o mesmo. Força bruta é barrada pelo limite por e-mail.
    AUTH_RATE_LIMIT_PER_15MIN: z.coerce.number().int().min(1).default(300),

    SESSION_TTL_HOURS: z.coerce
      .number()
      .int()
      .min(1)
      .max(24 * 30)
      .default(24 * 7),
    DATA_ENCRYPTION_KEY: base64Key32,
    HASH_PEPPER: z.string().min(32),

    EMAIL_PROVIDER: z.enum(['resend', 'brevo', 'dev']),
    RESEND_API_KEY: z.string().min(1).optional(),
    BREVO_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM_ADDRESS: z.email(),
    EMAIL_FROM_NAME: z.string().min(1).default('LOFY'),

    /**
     * IA. "http": qualquer API compatível com OpenAI (OpenRouter por padrão).
     * "fake": respostas fixas, SÓ desenvolvimento/testes (proibido em produção).
     * "off": rotas de IA respondem AI_UNAVAILABLE.
     */
    AI_PROVIDER: z.enum(['http', 'fake', 'off']).default('off'),
    AI_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
    AI_API_KEY: z.string().min(1).optional(),
    /** Modelo rápido: buscas simples. */
    AI_MODEL_FAST: z.string().min(1).optional(),
    /** Modelo forte: visão (boletim), provas, planos, correção. */
    AI_MODEL_STRONG: z.string().min(1).optional(),
    /** Limite de tokens por aluno por dia (soma de entrada e saída). */
    AI_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).default(200_000),
    /** Teto mensal por aluno (controle de custo). Ex.: 3 milhões ≈ US$ 1 com Flash-Lite. */
    AI_MONTHLY_TOKEN_LIMIT: z.coerce.number().int().min(10_000).default(3_000_000),
    /** Pedidos de IA por minuto somando todos os alunos de uma escola (mesma rede/IP na escola). */
    /** Preço médio (entrada+saída) por milhão de tokens, só para estimar custo no painel. */
    AI_PRICE_PER_MILLION_TOKENS_USD: z.coerce.number().min(0).max(1000).optional(),
    AI_SCHOOL_PER_MINUTE: z.coerce.number().int().min(10).max(10_000).default(300),
    AI_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120_000).default(60_000),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'obrigatória com EMAIL_PROVIDER=resend',
      });
    }
    if (env.EMAIL_PROVIDER === 'brevo' && !env.BREVO_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['BREVO_API_KEY'],
        message: 'obrigatória com EMAIL_PROVIDER=brevo',
      });
    }
    if (env.AI_PROVIDER === 'http') {
      for (const key of ['AI_API_KEY', 'AI_MODEL_FAST', 'AI_MODEL_STRONG'] as const) {
        if (!env[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'obrigatória com AI_PROVIDER=http',
          });
      }
    }
    if (env.NODE_ENV === 'production') {
      if (env.AI_PROVIDER === 'fake') {
        ctx.addIssue({
          code: 'custom',
          path: ['AI_PROVIDER'],
          message: '"fake" é proibido em produção',
        });
      }
      if (env.EMAIL_PROVIDER === 'dev') {
        ctx.addIssue({
          code: 'custom',
          path: ['EMAIL_PROVIDER'],
          message: '"dev" é proibido em produção',
        });
      }
      if (!env.APP_URL.startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'deve ser https em produção' });
      }
      if (env.DATABASE_SSL !== 'require') {
        ctx.addIssue({
          code: 'custom',
          path: ['DATABASE_SSL'],
          message: 'deve ser "require" em produção',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

export interface Config extends Env {
  appOrigin: string;
  isProduction: boolean;
  encryptionKey: Buffer;
  sessionCookieName: string;
}

export class ConfigError extends Error {}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  // Linha "CHAVE=" sem valor no .env equivale a não definida (senão opcionais vazias falham na validação).
  const defined = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ''),
  );
  const parsed = envSchema.safeParse(defined);
  if (!parsed.success) {
    // Lista só nomes e motivos; nunca os valores (podem ser segredos).
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new ConfigError(`Configuração inválida: ${problems}`);
  }
  const env = parsed.data;
  const isProduction = env.NODE_ENV === 'production';
  return {
    ...env,
    appOrigin: new URL(env.APP_URL).origin,
    isProduction,
    encryptionKey: Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64'),
    // __Host- exige Secure, Path=/ e sem Domain: o cookie não vaza para subdomínios.
    sessionCookieName: isProduction ? '__Host-az_session' : 'az_session',
  };
}
