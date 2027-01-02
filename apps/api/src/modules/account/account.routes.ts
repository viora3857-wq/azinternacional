import {
  consentSchema,
  deleteAccountSchema,
  onboardingSchema,
  updateProfileSchema,
} from '@az/shared';
import { Router } from 'express';
import type { AppDeps } from '../../deps';
import { parseInput } from '../../lib/errors';
import { authOf, requireAuth } from '../../middleware/auth';
import { clearSessionCookie } from '../auth/sessions';
import { audit } from '../audit/audit';
import {
  completeOnboarding,
  deleteAccount,
  getMe,
  renewConsent,
  updateProfile,
} from './account.service';

export function accountRouter(deps: AppDeps): Router {
  const r = Router();

  r.get('/me', requireAuth, async (req, res) => {
    res.json(await getMe(deps, authOf(req)));
  });

  r.patch('/account/profile', requireAuth, async (req, res) => {
    const input = parseInput(updateProfileSchema, req.body);
    await updateProfile(deps, authOf(req), input);
    res.status(204).end();
  });

  r.post('/account/onboarding', requireAuth, async (req, res) => {
    const input = parseInput(onboardingSchema, req.body);
    await completeOnboarding(deps, authOf(req), input, req.ipHash);
    res.status(204).end();
  });

  r.post('/account/consent', requireAuth, async (req, res) => {
    parseInput(consentSchema, req.body);
    await renewConsent(deps, authOf(req), req.ipHash);
    res.status(204).end();
  });

  /**
   * Portabilidade (LGPD art. 18, V): tudo o que o aluno guardou na plataforma, em JSON.
   * Lido com o papel do próprio aluno (RLS). Fica de fora só o que é técnico e não identifica
   * conteúdo (hash de sessão, tokens, auditoria).
   */
  r.get('/account/export', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const data = await deps.db.asUser(auth.userId, async (c) => {
      const q = async (sql: string) => (await c.query(sql, [auth.userId])).rows;
      const [user] = await q(
        `select u.email, u.display_name, u.role, u.class_name, u.locale, u.onboarded_at, u.created_at, u.last_seen_at,
                s.name as school
         from public.users u left join public.schools s on s.id = u.school_id where u.id = $1`,
      );
      return {
        exportedAt: new Date().toISOString(),
        account: user,
        consents: await q(
          `select kind, document_version, granted, created_at
           from public.consents where user_id = $1 order by created_at`,
        ),
        reportCards: await q(
          'select * from public.report_cards where user_id = $1 order by created_at',
        ),
        credentials: await q(
          'select * from public.credentials where user_id = $1 order by created_at',
        ),
        achievements: await q(
          'select * from public.achievements where user_id = $1 order by created_at',
        ),
        savedUniversities: await q(
          'select * from public.saved_universities where user_id = $1 order by created_at',
        ),
        studyPlans: await q(
          'select * from public.study_plans where user_id = $1 order by created_at',
        ),
        exams: await q('select * from public.exams where user_id = $1 order by created_at'),
        essays: await q('select * from public.essays where user_id = $1 order by created_at'),
        vocational: await q(
          'select * from public.vocational_sessions where user_id = $1 order by created_at',
        ),
      };
    });
    await deps.db.system((c) =>
      audit(c, { actorId: auth.userId, action: 'account.exported', ipHash: req.ipHash ?? null }),
    );
    res.setHeader('content-disposition', 'attachment; filename="lofy-meus-dados.json"');
    res.setHeader('cache-control', 'no-store');
    res.json(data);
  });

  r.post('/account/delete', requireAuth, async (req, res) => {
    const { confirmEmail } = parseInput(deleteAccountSchema, req.body);
    await deleteAccount(deps, authOf(req), confirmEmail, req.ipHash);
    clearSessionCookie(res, deps.config);
    res.status(204).end();
  });

  return r;
}
