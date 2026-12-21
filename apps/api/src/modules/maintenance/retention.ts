import type pg from 'pg';

/**
 * Limpeza automática conforme o mapa de dados (docs/mapa-de-dados.md).
 * Só apaga registros técnicos vencidos; dados do aluno ficam até ele apagar ou excluir a conta.
 */
export const RETENTION_RULES = [
  [
    'email_tokens',
    `delete from private.email_tokens where expires_at < now() - interval '30 days'`,
  ],
  [
    'magic_link_tokens',
    `delete from private.magic_link_tokens where expires_at < now() - interval '30 days'`,
  ],
  [
    'mfa_challenges',
    `delete from private.mfa_challenges where expires_at < now() - interval '30 days'`,
  ],
  [
    'sessions',
    `delete from private.sessions
     where expires_at < now() - interval '30 days'
        or (revoked_at is not null and revoked_at < now() - interval '30 days')`,
  ],
  // Mês atual e anterior bastam para a cota mensal e para conferir a conta do provedor.
  ['ai_usage', `delete from private.ai_usage where day < (current_date - interval '62 days')`],
  ['ai_cache', `delete from private.ai_cache where expires_at < now()`],
  // Cadastro iniciado e nunca concluído (sem onboarding): sem dados de uso; apaga após 30 dias.
  [
    'abandoned_signups',
    `delete from public.users
     where role = 'student' and onboarded_at is null and created_at < now() - interval '30 days'`,
  ],
  ['audit_logs', `delete from private.audit_logs where created_at < now() - interval '12 months'`],
] as const;

export async function runRetention(pool: pg.Pool): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const [name, sql] of RETENTION_RULES) {
    out[name] = (await pool.query(sql)).rowCount ?? 0;
  }
  return out;
}
