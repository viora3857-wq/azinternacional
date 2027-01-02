import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestCtx, login, SEED, uniqueStudentEmail, type TestCtx } from './helpers';

let ctx: TestCtx;
// Uma sessão só: há limite de links de acesso por e-mail por hora.
let c: Awaited<ReturnType<typeof login>>['c'];
beforeAll(async () => {
  ctx = createTestCtx();
  c = (await login(ctx, SEED.owner)).c;
});
afterAll(async () => {
  await c.delete('/api/demo').expect(204);
  await ctx.close();
});

interface Overview {
  schools: { id: string; isDemo: boolean }[];
  students: { schoolId: string; email: string }[];
}

describe('escola de demonstração', () => {
  it('só o owner cria, recria ou apaga', async () => {
    for (const email of [SEED.admin, uniqueStudentEmail()]) {
      const { c } = await login(ctx, email);
      await c.post('/api/demo').expect(403);
      await c.delete('/api/demo').expect(403);
    }
  });

  it('recriar não duplica nem toca nas escolas reais', async () => {
    const real = () =>
      ctx.pool
        .query(
          `select count(*)::int as n from public.users u left join public.schools s on s.id = u.school_id
            where s.is_demo is not true`,
        )
        .then((r) => r.rows[0].n as number);
    await c.post('/api/demo').expect(201);
    const before = await real();
    const { id } = (await c.post('/api/demo').expect(201)).body as { id: string };
    expect(await real()).toBe(before);
    const demo = await ctx.pool.query('select id from public.schools where is_demo');
    expect(demo.rows).toEqual([{ id }]);
  });

  it('fica fora da visão geral do owner e aparece ao escolher a escola', async () => {
    const { id } = (await c.post('/api/demo').expect(201)).body as { id: string };
    const all = (await c.get('/api/admin/overview').expect(200)).body as Overview;
    expect(all.schools.find((s) => s.id === id)?.isDemo).toBe(true);
    expect(all.students.some((s) => s.schoolId === id)).toBe(false);
    const one = (await c.get(`/api/admin/overview?schoolId=${id}`).expect(200)).body as Overview;
    expect(one.students).toHaveLength(14);
    const subjects = (await c.get(`/api/admin/subjects?schoolId=${id}`).expect(200)).body;
    expect(subjects.items.length).toBeGreaterThan(5);
    const pending = (await c.get('/api/admin/verifications').expect(200)).body as {
      items: { studentEmail: string }[];
    };
    expect(pending.items.some((i) => i.studentEmail.endsWith('@demo.example'))).toBe(false);
  });

  it('abrir encerra a sessão do owner, e de dentro só se alterna entre contas fictícias', async () => {
    const { c, cookie } = await login(ctx, SEED.owner);
    await c.post('/api/demo').expect(201);
    await c.post('/api/demo/open', { as: 'owner' }).expect(400);
    await c.post('/api/demo/open', { as: 'admin' }).expect(204);
    const me = (await c.get('/api/me').expect(200)).body;
    expect(me).toMatchObject({ role: 'admin', school: { isDemo: true } });
    await c.post('/api/demo').expect(403);

    const { client } = await import('./helpers');
    const old = client(ctx.app);
    old.agent.jar.setCookie(`az_session=${cookie}`);
    await old.get('/api/me').expect(401);

    const overview = (await c.get('/api/admin/overview').expect(200)).body as Overview;
    expect(overview.schools).toHaveLength(1);
    expect(overview.students).toHaveLength(14);

    await c.post('/api/demo/open', { as: 'teacher' }).expect(204);
    const taught = (await c.get('/api/admin/overview').expect(200)).body as Overview;
    expect(taught.students).toHaveLength(5);

    await c.post('/api/demo/open', { as: 'student' }).expect(204);
    expect((await c.get('/api/me').expect(200)).body.role).toBe('student');
    await c.get('/api/admin/overview').expect(403);
    for (const path of [
      'report-cards',
      'exams',
      'study/plans',
      'essays',
      'achievements',
      'credentials',
      'universities/saved',
    ]) {
      const { items } = (await c.get(`/api/${path}`).expect(200)).body as { items: unknown[] };
      expect(items.length, path).toBeGreaterThan(0);
    }
  });

  it('quem não é owner nem da demonstração não abre', async () => {
    await c.post('/api/demo').expect(201);
    for (const email of [SEED.admin, uniqueStudentEmail()]) {
      const { c } = await login(ctx, email);
      await c.post('/api/demo/open', { as: 'admin' }).expect(403);
    }
  });

  it('recusa e-mail real na lista da demonstração', async () => {
    const { id } = (await c.post('/api/demo').expect(201)).body as { id: string };
    const send = (email: string) =>
      c.post(`/api/admin/schools/${id}/roster`, { rows: [{ email, className: '3A' }] });
    expect((await send('pessoa@gmail.com').expect(400)).body.error.fields).toEqual(['demo']);
    await send('novo.aluno@demo.example').expect(200);
  });
});
