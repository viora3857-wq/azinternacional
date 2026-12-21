import { runRetention } from './modules/maintenance/retention';
import { loadConfig } from './config/env';
import { createApp } from './app';
import { FakeAiProvider } from './modules/ai/fake.provider';
import { HttpAiProvider } from './modules/ai/http.provider';
import { createPool, Database } from './db/database';
import { createLogger } from './lib/logger';
import { BrevoProvider } from './modules/email/brevo.provider';
import { ResendProvider } from './modules/email/resend.provider';
import { DevOutboxProvider } from './modules/email/dev.provider';
import type { EmailProvider } from './modules/email/email.types';

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const pool = createPool({
  connectionString: config.DATABASE_URL,
  ssl: config.DATABASE_SSL,
  ca: config.DATABASE_SSL_CA,
  max: config.DATABASE_POOL_MAX,
});
pool.on('error', (err) => logger.error({ err }, 'erro em conexão ociosa do pool'));

const email: EmailProvider =
  config.EMAIL_PROVIDER === 'resend'
    ? new ResendProvider({
        apiKey: config.RESEND_API_KEY!,
        fromAddress: config.EMAIL_FROM_ADDRESS,
        fromName: config.EMAIL_FROM_NAME,
      })
    : config.EMAIL_PROVIDER === 'brevo'
      ? new BrevoProvider({
          apiKey: config.BREVO_API_KEY!,
          fromAddress: config.EMAIL_FROM_ADDRESS,
          fromName: config.EMAIL_FROM_NAME,
        })
      : new DevOutboxProvider(logger);

if (email instanceof DevOutboxProvider) {
  logger.warn(
    'EMAIL_PROVIDER=dev: nenhum e-mail real é enviado. Links ficam em GET /api/dev/outbox.',
  );
}

const ai =
  config.AI_PROVIDER === 'http'
    ? new HttpAiProvider({
        baseUrl: config.AI_BASE_URL,
        apiKey: config.AI_API_KEY!,
        appOrigin: config.appOrigin,
        timeoutMs: config.AI_TIMEOUT_MS,
      })
    : config.AI_PROVIDER === 'fake'
      ? new FakeAiProvider()
      : null;
if (ai instanceof FakeAiProvider) {
  logger.warn('AI_PROVIDER=fake: respostas de IA são fixas e fictícias (só desenvolvimento).');
}

const app = createApp({ config, db: new Database(pool), email, logger, ai });
const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, 'API no ar'));

// Limpeza de registros vencidos (LGPD): ao subir e a cada 6 horas. Falha só gera log.
const retention = () =>
  runRetention(pool)
    .then((counts) => logger.info({ counts }, 'retenção: limpeza concluída'))
    .catch((err: unknown) => logger.error({ err }, 'retenção: falha na limpeza'));
void retention();
setInterval(() => void retention(), 6 * 60 * 60 * 1000).unref();

function shutdown(signal: string) {
  logger.info({ signal }, 'encerrando');
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
