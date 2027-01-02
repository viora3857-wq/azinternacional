import { LEGAL_VERSIONS, type AccountStatus, type Role } from '@az/shared';
import type { RequestHandler } from 'express';
import type { AppDeps } from '../deps';
import { hashToken } from '../lib/crypto';
import { AppError } from '../lib/errors';

export interface AuthContext {
  userId: string;
  sessionId: string;
  role: Role;
  status: AccountStatus;
  schoolId: string | null;
}

interface SessionRow {
  session_id: string;
  user_id: string;
  role: Role;
  school_id: string | null;
  onboarded_at: Date | null;
  legal_ok: boolean;
  stale: boolean;
}

export function accountStatus(u: {
  onboarded_at: Date | null;
  /** Aceitou a versão atual dos termos e da política. */
  legal_ok: boolean;
}): AccountStatus {
  if (!u.onboarded_at) return 'onboarding_required';
  return u.legal_ok ? 'active' : 'consent_required';
}

/** Lê o cookie de sessão e popula req.auth. Não bloqueia: quem bloqueia é requireAuth. */
export function loadSession(deps: AppDeps): RequestHandler {
  return async (req, _res, next) => {
    const token: unknown = req.cookies?.[deps.config.sessionCookieName];
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return next();
    const { rows } = await deps.db.pool.query<SessionRow>(
      `select s.id as session_id, u.id as user_id, u.role, u.school_id, u.onboarded_at,
              s.last_seen_at < now() - interval '5 minutes' as stale,
              -- Contas da demonstração são fictícias: não há quem aceite.
              coalesce(sc.is_demo, false) or (
                select count(distinct c.kind) = 2 from public.consents c
                 where c.user_id = u.id and c.granted
                   and ((c.kind = 'terms' and c.document_version = $2)
                     or (c.kind = 'privacy' and c.document_version = $3))
              ) as legal_ok
         from private.sessions s
         join public.users u on u.id = s.user_id
         left join public.schools sc on sc.id = u.school_id
        where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now()
          and u.disabled_at is null`,
      [hashToken(token), LEGAL_VERSIONS.terms, LEGAL_VERSIONS.privacy],
    );
    const row = rows[0];
    if (!row) return next();
    if (row.stale) {
      await deps.db.pool.query(
        `with s as (update private.sessions set last_seen_at = now() where id = $1 returning user_id)
         update public.users u set last_seen_at = now() from s where u.id = s.user_id`,
        [row.session_id],
      );
    }
    req.auth = {
      userId: row.user_id,
      sessionId: row.session_id,
      role: row.role,
      status: accountStatus(row),
      schoolId: row.school_id,
    };
    next();
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) return next(new AppError('UNAUTHENTICATED'));
  next();
};

/** Papel verificado no servidor a cada requisição (lido do banco em loadSession). */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(new AppError('UNAUTHENTICATED'));
    if (!roles.includes(req.auth.role)) return next(new AppError('FORBIDDEN'));
    next();
  };
}

/** Bloqueia funcionalidades enquanto faltar o onboarding (aceite dos termos). */
export const requireActiveAccount: RequestHandler = (req, _res, next) => {
  if (!req.auth) return next(new AppError('UNAUTHENTICATED'));
  if (req.auth.status === 'onboarding_required') return next(new AppError('ONBOARDING_REQUIRED'));
  if (req.auth.status === 'consent_required') return next(new AppError('CONSENT_REQUIRED'));
  next();
};

export function authOf(req: { auth?: AuthContext }): AuthContext {
  if (!req.auth) throw new AppError('UNAUTHENTICATED');
  return req.auth;
}
