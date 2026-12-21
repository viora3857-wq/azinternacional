import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runRetention } from '../../src/modules/maintenance/retention';
import { createTestCtx, login, onboardAdult, uniqueStudentEmail, type TestCtx } from './helpers';

let ctx: TestCtx;
beforeAll(() => {
  ctx = createTestCtx();
});
afterAll(() => ctx.close());

describe('LGPD', () => {
  it('aluno baixa todos os próprios dados, e só os dele', async () => {
    const { c } = await login(ctx, uniqueStudentEmail());
    await onboardAdult(c);
    const other = (await login(ctx, uniqueStudentEmail())).c;
    await onboardAdult(other);
    await other.post('/api/guidance/vocational', {}).expect(201);
    await c.post('/api/guidance/vocational', {}).expect(201);

    const res = await c.get('/api/account/export').expect(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.headers['cache-control']).toBe('no-store');
    const me = (await c.get('/api/me').expect(200)).body;
    expect(res.body.account.email).toBe(me.email);
    expect(res.body.consents.length).toBeGreaterThan(0);
    expect(res.body.vocational).toHaveLength(1);
    for (const k of ['reportCards', 'credentials', 'savedUniversities', 'studyPlans', 'exams'])
      expect(Array.isArray(res.body[k])).toBe(true);
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('token_hash');
    expect(raw).not.toContain('password');
  });

  it('limpeza automática apaga só registros técnicos vencidos', async () => {
    const { c } = await login(ctx, uniqueStudentEmail());
    await onboardAdult(c);
    const me = (await c.get('/api/me').expect(200)).body;
    await ctx.pool.query(
      `insert into private.ai_usage (user_id, day, tokens) values
       ($1, current_date - 100, 50), ($1, current_date, 10)`,
      [me.id],
    );
    await ctx.pool.query(
      `insert into private.ai_cache (key, value, expires_at) values
       ('velho-${me.id}', '1', now() - interval '1 hour'), ('novo-${me.id}', '1', now() + interval '1 day')`,
    );
    await ctx.pool.query(
      `insert into private.audit_logs (actor_id, action, created_at)
       values ($1, 'teste.antigo', now() - interval '13 months'), ($1, 'teste.novo', now())`,
      [me.id],
    );
    const counts = await runRetention(ctx.pool);
    expect(counts.ai_usage).toBeGreaterThanOrEqual(1);
    const usage = await ctx.pool.query('select day from private.ai_usage where user_id = $1', [
      me.id,
    ]);
    expect(usage.rows).toHaveLength(1);
    const cache = await ctx.pool.query(
      `select key from private.ai_cache where key like '%${me.id}'`,
    );
    expect(cache.rows.map((r) => r.key)).toEqual([`novo-${me.id}`]);
    const logs = await ctx.pool.query(
      `select action from private.audit_logs where actor_id = $1 and action like 'teste.%'`,
      [me.id],
    );
    expect(logs.rows.map((r) => r.action)).toEqual(['teste.novo']);
    // Cadastro abandonado há mais de 30 dias some; o ativo fica.
    const { c: ghost } = await login(ctx, uniqueStudentEmail());
    const ghostId = (await ghost.get('/api/me').expect(200)).body.id as string;
    await ctx.pool.query(
      `update public.users set created_at = now() - interval '31 days' where id = $1`,
      [ghostId],
    );
    await runRetention(ctx.pool);
    expect(
      (await ctx.pool.query('select 1 from public.users where id = $1', [ghostId])).rows,
    ).toHaveLength(0);
    expect(
      (await ctx.pool.query('select 1 from public.users where id = $1', [me.id])).rows,
    ).toHaveLength(1);
    // A sessão atual (válida) continua funcionando.
    await c.get('/api/me').expect(200);
  });
});
