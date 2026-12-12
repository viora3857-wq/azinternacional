import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { AppError } from '../lib/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Proteção CSRF: toda requisição que altera estado precisa vir da origem do app.
 * Complementa o cookie SameSite=Lax. Navegadores sempre enviam Origin em POST/PATCH/DELETE via fetch.
 * Ao recusar, registra a origem recebida e a esperada (endereços de site, não dados pessoais)
 * para diagnosticar APP_URL configurado errado.
 */
export function requireSameOrigin(appOrigin: string, logger?: Logger): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin !== appOrigin) {
      logger?.warn(
        { receivedOrigin: origin ?? '(ausente)', expectedOrigin: appOrigin, path: req.path },
        'CSRF: origem recusada. Confira se APP_URL é exatamente o endereço do site.',
      );
      return next(new AppError('CSRF_REJECTED'));
    }
    next();
  };
}
