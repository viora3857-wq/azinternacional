import type { DbClient } from '../../db/database';

/**
 * Escola a que um e-mail novo pertence: primeiro a lista de e-mails liberados
 * (ex.: aluno com Gmail), depois o domínio institucional. Null = não pode se cadastrar.
 */
export async function schoolForEmail(c: DbClient, email: string): Promise<string | null> {
  const e = email.trim().toLowerCase();
  const domain = e.split('@')[1] ?? '';
  const { rows } = await c.query<{ id: string }>(
    `select id from (
       select school_id as id, 0 as rank from public.school_allowed_emails where email = $1
       union all
       select id, 1 as rank from public.schools where email_domain = $2
     ) x order by rank limit 1`,
    [e, domain],
  );
  return rows[0]?.id ?? null;
}
