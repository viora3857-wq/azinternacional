import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireAuth, requireRole } from '../../middleware/auth';
import { audit } from '../audit/audit';
import { createSession, setSessionCookie } from '../auth/sessions';
import { DEMO_LOGINS } from './demo-data';
import { createDemo, removeDemo } from './demo.service';

/** Escola de demonstração: só o owner cria, recria e apaga. */
export function demoRouter(deps: AppDeps): Router {
  const r = Router();

  r.post('/', requireRole('owner'), async (req, res) => {
    const actor = authOf(req);
    const id = await deps.db.system(async (c) => {
      const schoolId = await createDemo(c);
      await audit(c, {
        actorId: actor.userId,
        action: 'demo.created',
        targetType: 'school',
        targetId: schoolId,
        ipHash: req.ipHash,
      });
      return schoolId;
    });
    res.status(201).json({ id });
  });

  r.delete('/', requireRole('owner'), async (req, res) => {
    const actor = authOf(req);
    await deps.db.system(async (c) => {
      if (!(await removeDemo(c))) throw new AppError('NOT_FOUND');
      await audit(c, { actorId: actor.userId, action: 'demo.removed', ipHash: req.ipHash });
    });
    res.status(204).end();
  });

  /**
   * Abre a demonstração como coordenação, professor ou aluno, sem senha. Vale para o owner e para quem já
   * está dentro dela. A sessão atual é encerrada: da demonstração não há caminho de volta ao
   * owner sem login, então a tela pode ficar com o cliente.
   */
  r.post('/open', requireAuth, async (req, res) => {
    const actor = authOf(req);
    const { as } = parseInput(z.object({ as: z.enum(['admin', 'teacher', 'student']) }), req.body);
    const session = await deps.db.system(async (c) => {
      const school = (await c.query<{ id: string }>('select id from public.schools where is_demo'))
        .rows[0];
      if (actor.role !== 'owner' && (!school || actor.schoolId !== school.id))
        throw new AppError('FORBIDDEN');
      // Papel e escola conferidos no banco: nunca abre conta de fora da demonstração.
      const target = (
        await c.query<{ id: string }>(
          `select u.id from public.users u join public.schools s on s.id = u.school_id
            where s.is_demo and u.email = $1 and u.role = $2::public.user_role
              and u.disabled_at is null`,
          [DEMO_LOGINS[as], as],
        )
      ).rows[0];
      if (!target) throw new AppError('NOT_FOUND');
      await c.query(
        `update private.sessions set revoked_at = now(), revoked_reason = 'logout' where id = $1`,
        [actor.sessionId],
      );
      await audit(c, {
        actorId: actor.userId,
        action: 'demo.opened',
        targetType: 'user',
        targetId: target.id,
        ipHash: req.ipHash,
        metadata: { as },
      });
      return createSession(c, deps.config, target.id);
    });
    setSessionCookie(res, deps.config, session);
    res.status(204).end();
  });

  return r;
}
