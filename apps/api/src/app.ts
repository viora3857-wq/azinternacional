import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AppDeps } from './deps';
import { loadSession } from './middleware/auth';
import { errorHandler, notFound } from './middleware/error-handler';
import { requireSameOrigin } from './middleware/origin';
import { requireAuth } from './middleware/auth';
import { limiter, MINUTE } from './middleware/rate-limit';
import { requestContext } from './middleware/request-context';
import { achievementsRouter } from './modules/academic/achievements.routes';
import { credentialsRouter } from './modules/academic/credentials.routes';
import { reportCardsRouter } from './modules/academic/report-cards.routes';
import { universitiesRouter } from './modules/academic/universities.routes';
import { studyRouter } from './modules/study/study.routes';
import { examsRouter } from './modules/exams/exams.routes';
import { guidanceRouter } from './modules/guidance/guidance.routes';
import { essaysRouter } from './modules/essays/essays.routes';
import { accountRouter } from './modules/account/account.routes';
import { AiService } from './modules/ai/ai.service';
import { adminRouter } from './modules/admin/admin.routes';
import { schoolLogoRouter } from './modules/admin/school-logo.routes';
import { authRouter } from './modules/auth/auth.routes';
import { demoRouter } from './modules/demo/demo.routes';
import { devRouter } from './modules/dev/dev.routes';
import { DevOutboxProvider } from './modules/email/dev.provider';
import { healthRouter } from './modules/health/health.routes';

export const JSON_BODY_LIMIT = '64kb';

export function createApp(deps: AppDeps): express.Express {
  const { config, logger } = deps;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY_HOPS);

  app.use(helmet());
  app.use(requestContext(config.HASH_PEPPER));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      // Sem IP, cabeçalhos ou query string nos logs.
      serializers: {
        req: (req: { method: string; url: string }) => ({
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => req.url?.startsWith('/api/health') ?? false },
    }),
  );
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(cookieParser());

  const api = express.Router();
  // Por IP o teto é alto: numa escola todos os alunos saem pela mesma rede.
  api.use(
    limiter({
      windowMs: MINUTE,
      limit: 3000,
      key: 'ip',
      pepper: config.HASH_PEPPER,
      prefix: 'global',
    }),
  );
  api.use('/health', healthRouter(deps));
  api.use(requireSameOrigin(config.appOrigin, logger));
  api.use(loadSession(deps));
  // O teto normal é por pessoa; sem login, vale por IP.
  api.use(
    limiter({
      windowMs: MINUTE,
      limit: 300,
      key: 'user',
      pepper: config.HASH_PEPPER,
      prefix: 'global-u',
    }),
  );
  api.use('/auth', authRouter(deps));
  api.use('/admin', adminRouter(deps));
  api.use('/schools', requireAuth, schoolLogoRouter(deps));
  api.use('/demo', demoRouter(deps));
  if (!config.isProduction && deps.email instanceof DevOutboxProvider) {
    api.use('/dev', devRouter(deps.email));
  }
  // IA: limites por usuário e por IP, além da cota diária de tokens no AiService.
  const ai = new AiService(deps, deps.ai);
  const aiUser = limiter({
    windowMs: MINUTE,
    limit: 10,
    key: 'user',
    pepper: config.HASH_PEPPER,
    prefix: 'ai-u',
  });
  // Por escola, e não por IP: numa escola todos saem pelo mesmo IP e dividiriam um teto pequeno.
  const aiSchool = limiter({
    windowMs: MINUTE,
    limit: config.AI_SCHOOL_PER_MINUTE,
    key: 'school',
    pepper: config.HASH_PEPPER,
    prefix: 'ai-s',
  });
  const aiLimit: express.RequestHandler = (req, res, next) =>
    aiSchool(req, res, (err) => (err ? next(err) : aiUser(req, res, next)));
  // Uso de IA do próprio aluno (hoje e no mês), para ele acompanhar a cota.
  api.get('/ai/usage', requireAuth, async (req, res) => {
    const used = await ai.usage(req.auth!.userId);
    res.json({
      today: used.today,
      dailyLimit: config.AI_DAILY_TOKEN_LIMIT,
      month: used.month,
      monthlyLimit: config.AI_MONTHLY_TOKEN_LIMIT,
    });
  });
  api.use('/report-cards', requireAuth, reportCardsRouter(deps, ai, aiLimit));
  api.use('/achievements', requireAuth, achievementsRouter(deps, ai, aiLimit));
  api.use('/credentials', requireAuth, credentialsRouter(deps));
  api.use('/universities', requireAuth, universitiesRouter(deps, ai, aiLimit));
  api.use('/study', requireAuth, studyRouter(deps, ai, aiLimit));
  api.use('/exams', requireAuth, examsRouter(deps, ai, aiLimit));
  api.use('/guidance', requireAuth, guidanceRouter(deps, ai, aiLimit));
  api.use('/essays', requireAuth, essaysRouter(deps, ai, aiLimit));
  api.use(accountRouter(deps));

  app.use('/api', api);
  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
