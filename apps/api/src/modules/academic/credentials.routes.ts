import { credentialInputSchema, type CredentialKind, type CredentialRecord } from '@az/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireActiveAccount } from '../../middleware/auth';

interface Row {
  id: string;
  kind: CredentialKind;
  score: string;
  taken_on: string;
  created_at: Date;
}
export const toCredential = (r: Row): CredentialRecord => ({
  id: r.id,
  kind: r.kind,
  score: Number(r.score),
  takenOn: r.taken_on,
  createdAt: r.created_at.toISOString(),
});
export const CREDENTIAL_COLUMNS = `id, kind, score, to_char(taken_on, 'YYYY-MM-DD') as taken_on, created_at`;

/** Credenciais verificáveis (ENEM, TOEFL, IELTS, Cambridge, SAT): notas registradas pelo aluno. */
export function credentialsRouter(deps: AppDeps): Router {
  const r = Router();
  r.use(requireActiveAccount);

  r.get('/', async (req, res) => {
    const auth = authOf(req);
    const rows = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (
          await c.query<Row>(
            `select ${CREDENTIAL_COLUMNS} from public.credentials where user_id = $1 order by taken_on desc`,
            [auth.userId],
          )
        ).rows,
    );
    res.json({ items: rows.map(toCredential) });
  });

  r.post('/', async (req, res) => {
    const auth = authOf(req);
    const input = parseInput(credentialInputSchema, req.body);
    if (input.takenOn > new Date().toISOString().slice(0, 10)) {
      throw new AppError('VALIDATION_FAILED', { fields: ['takenOn'] });
    }
    const row = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (
          await c.query<Row>(
            `insert into public.credentials (user_id, kind, score, taken_on) values ($1, $2, $3, $4)
           returning ${CREDENTIAL_COLUMNS}`,
            [auth.userId, input.kind, input.score, input.takenOn],
          )
        ).rows[0]!,
    );
    res.status(201).json(toCredential(row));
  });

  r.delete('/:id', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(z.object({ id: z.uuid() }), req.params);
    const n = await deps.db.asUser(
      auth.userId,
      async (c) => (await c.query('delete from public.credentials where id = $1', [id])).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  return r;
}
