import { LOGO_MAX_BYTES } from '@az/shared';
import express, { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf } from '../../middleware/auth';
import { detectImageType } from '../academic/image-upload';
import { audit } from '../audit/audit';
import { assertManagesSchool } from './school-tools.routes';

const idParam = z.object({ id: z.uuid() });
// SVG fica de fora: pode carregar script.
const rawLogo = express.raw({
  type: ['image/png', 'image/jpeg', 'image/webp'],
  limit: LOGO_MAX_BYTES,
});

/** Troca e remoção do logo: só admin da escola ou owner (montado no adminRouter). */
export function schoolLogoAdminRouter(deps: AppDeps): Router {
  const r = Router();

  r.post('/schools/:id/logo', rawLogo, async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    assertManagesSchool(actor, id);
    const body: unknown = req.body;
    // O tipo vem da assinatura do arquivo, não do cabeçalho enviado.
    const type = Buffer.isBuffer(body) ? detectImageType(body) : null;
    if (!type) throw new AppError('UPLOAD_INVALID');
    await deps.db.system(async (c) => {
      const done = await c.query(
        `update public.schools set logo = $2, logo_type = $3, logo_updated_at = now() where id = $1`,
        [id, body, type],
      );
      if (!done.rowCount) throw new AppError('NOT_FOUND');
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.logo_changed',
        targetType: 'school',
        targetId: id,
        ipHash: req.ipHash,
      });
    });
    res.status(204).end();
  });

  r.delete('/schools/:id/logo', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    assertManagesSchool(actor, id);
    await deps.db.system(async (c) => {
      const done = await c.query(
        `update public.schools set logo = null, logo_type = null, logo_updated_at = null where id = $1`,
        [id],
      );
      if (!done.rowCount) throw new AppError('NOT_FOUND');
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.logo_removed',
        targetType: 'school',
        targetId: id,
        ipHash: req.ipHash,
      });
    });
    res.status(204).end();
  });

  return r;
}

/** Leitura do logo por qualquer conta da escola (o RLS limita à própria; owner vê todas). */
export function schoolLogoRouter(deps: AppDeps): Router {
  const r = Router();
  r.get('/:id/logo', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    const row = await deps.db.asUser(
      actor.userId,
      async (c) =>
        (
          await c.query<{ logo: Buffer; logo_type: string }>(
            'select logo, logo_type from public.schools where id = $1 and logo is not null',
            [id],
          )
        ).rows[0],
    );
    if (!row) throw new AppError('NOT_FOUND');
    // O endereço leva a versão do logo (?v=), então pode ficar em cache no navegador.
    res.setHeader('cache-control', 'private, max-age=86400');
    res.type(row.logo_type).send(row.logo);
  });
  return r;
}
