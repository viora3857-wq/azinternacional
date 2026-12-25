import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestCtx, login, SEED, uniqueStudentEmail, type TestCtx } from './helpers';

let ctx: TestCtx;
let otherSchoolStudentId: string;
let secondAdminId: string;

beforeAll(async () => {
  ctx = createTestCtx();
  const school = await ctx.pool.query(
    `insert into public.schools (name, email_domain) values ('Outra Escola', 'outra-${Date.now()}.example') returning id, email_domain`,
  );
  const user = await ctx.pool.query(
    `insert into public.users (email, role, school_id) values ($1, 'student', $2) returning id`,
    [`x@${school.rows[0].email_domain}`, school.rows[0].id],
  );
  otherSchoolStudentId = user.rows[0].id;
  const admin2 = await ctx.pool.query(
    `insert into public.users (email, role, school_id) values ('admin2-${Date.now()}@escola.example', 'admin', $1) returning id`,
    [SEED.schoolId],
  );
  secondAdminId = admin2.rows[0].id;
});
afterAll(() => ctx.close());

describe('shutdown de sessões (papel verificado no servidor)', () => {
  it('aluno recebe 403', async () => {
    const { c } = await login(ctx, uniqueStudentEmail());
    const res = await c.post(`/api/admin/users/${SEED.studentId}/shutdown`).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('sem sessão recebe 401', async () => {
    const { client } = await import('./helpers');
    await client(ctx.app).post(`/api/admin/users/${SEED.studentId}/shutdown`).expect(401);
  });

  it('admin derruba todas as sessões de um aluno da sua escola', async () => {
    const email = uniqueStudentEmail();
    const s1 = await login(ctx, email);
    const s2 = await login(ctx, email);
    const studentId = (await s1.c.get('/api/me')).body.id;

    const admin = await login(ctx, SEED.admin);
    const res = await admin.c.post(`/api/admin/users/${studentId}/shutdown`).expect(200);
    expect(res.body.revoked).toBe(2);
    await s1.c.get('/api/me').expect(401);
    await s2.c.get('/api/me').expect(401);

    const { rows } = await ctx.pool.query(
      `select action, metadata from private.audit_logs where target_id = $1 and action = 'admin.sessions_revoked'`,
      [studentId],
    );
    expect(rows[0].metadata).toEqual({ count: 2 });
  });

  it('admin não enxerga aluno de outra escola (RLS): 404', async () => {
    const admin = await login(ctx, SEED.admin);
    await admin.c.post(`/api/admin/users/${otherSchoolStudentId}/shutdown`).expect(404);
  });

  it('admin não derruba outro admin da mesma escola: 403', async () => {
    const admin = await login(ctx, SEED.admin);
    await admin.c.post(`/api/admin/users/${secondAdminId}/shutdown`).expect(403);
  });

  it('admin nem enxerga o owner: 404 (não revela que existe)', async () => {
    const admin = await login(ctx, SEED.admin);
    await admin.c.post(`/api/admin/users/${SEED.ownerId}/shutdown`).expect(404);
  });

  it('owner alcança qualquer escola', async () => {
    const owner = await login(ctx, SEED.owner);
    await owner.c.post(`/api/admin/users/${otherSchoolStudentId}/shutdown`).expect(200);
  });

  it('id inválido: 400', async () => {
    const admin = await login(ctx, SEED.admin);
    await admin.c.post('/api/admin/users/nao-e-uuid/shutdown').expect(400);
  });
});

describe('painel da escola e do dono', () => {
  // Instância própria: o limite de login por e-mail (por hora) já foi gasto acima com o admin.
  let ctx: TestCtx;
  beforeAll(() => {
    ctx = createTestCtx();
  });
  afterAll(() => ctx.close());

  it('admin vê só a própria escola, com números agregados e sem conteúdo', async () => {
    const { c: student } = await login(ctx, uniqueStudentEmail());
    const { onboardAdult } = await import('./helpers');
    await onboardAdult(student);
    const studentId = (await student.get('/api/me')).body.id;
    await ctx.pool.query(
      `insert into private.ai_usage (user_id, day, tokens) values ($1, current_date, 1234)`,
      [studentId],
    );
    const admin = await login(ctx, SEED.admin);
    const res = await admin.c.get('/api/admin/overview').expect(200);
    expect(res.body.viewer).toBe('admin');
    expect(res.body.schools).toHaveLength(1);
    expect(res.body.students.some((s: { id: string }) => s.id === otherSchoolStudentId)).toBe(
      false,
    );
    const me = res.body.students.find((s: { id: string }) => s.id === studentId);
    expect(me.aiTokensMonth).toBe(1234);
    expect(me.active).toBe(true);
    expect(res.body.totals.aiCostMonthUsd).toBeNull();
    // Admin não cria escola nem muda papéis.
    await admin.c.post('/api/admin/schools', { name: 'X', emailDomain: 'x.example' }).expect(403);
    await admin.c.patch(`/api/admin/users/${studentId}/role`, { role: 'admin' }).expect(403);
    // Aluno não acessa o painel.
    await student.get('/api/admin/overview').expect(403);
  });

  it('owner vê todas as escolas, cria escola e promove aluno a admin', async () => {
    const owner = await login(ctx, SEED.owner);
    const all = await owner.c.get('/api/admin/overview').expect(200);
    expect(all.body.schools.length).toBeGreaterThanOrEqual(2);
    expect(all.body.students.some((s: { id: string }) => s.id === otherSchoolStudentId)).toBe(true);
    const filtered = await owner.c.get(`/api/admin/overview?schoolId=${SEED.schoolId}`).expect(200);
    expect(filtered.body.students.some((s: { id: string }) => s.id === otherSchoolStudentId)).toBe(
      false,
    );

    const domain = `nova-${Date.now()}.example`;
    await owner.c
      .post('/api/admin/schools', { name: 'Escola Nova', emailDomain: domain.toUpperCase() })
      .expect(201);
    await owner.c.post('/api/admin/schools', { name: 'Repetida', emailDomain: domain }).expect(409);
    await owner.c
      .post('/api/admin/schools', { name: 'Ruim', emailDomain: 'sem-ponto' })
      .expect(400);

    const s = await login(ctx, uniqueStudentEmail());
    const sid = (await s.c.get('/api/me')).body.id;
    await owner.c.patch(`/api/admin/users/${sid}/role`, { role: 'admin' }).expect(204);
    await s.c.get('/api/me').expect(401);
    const { rows } = await ctx.pool.query('select role from public.users where id = $1', [sid]);
    expect(rows[0].role).toBe('admin');
    await owner.c.patch(`/api/admin/users/${sid}/role`, { role: 'owner' }).expect(400);
  });

  it('owner cria escola só com e-mails avulsos; esses e-mails conseguem entrar; código só para owner', async () => {
    const owner = await login(ctx, SEED.owner);
    const t = Date.now();
    const free = `aluno.${t}@gmail.com`;
    // Domínio público é recusado (liberaria qualquer pessoa).
    await owner.c
      .post('/api/admin/schools', { name: 'Pública', emailDomain: 'gmail.com' })
      .expect(400);
    // Nem domínio nem e-mails: recusado.
    await owner.c.post('/api/admin/schools', { name: 'Vazia', emailDomain: '' }).expect(400);
    // Domínio colado com @, https e barra é normalizado.
    const created = await owner.c
      .post('/api/admin/schools', {
        name: 'Escola Mista',
        emailDomain: `https://www.Mista-${t}.example/`,
        emails: [free.toUpperCase()],
        discountPercent: 15,
      })
      .expect(201);
    expect(created.body.discountCode).toMatch(/^LOFY-[A-Z0-9]{8}$/);
    expect(created.body.discountPercent).toBe(15);
    // O mesmo e-mail não pode ir para outra escola.
    await owner.c.post('/api/admin/schools', { name: 'Outra', emails: [free] }).expect(409);

    const s = await login(ctx, free);
    expect(s.verify.status).toBeDefined();
    const { rows } = await ctx.pool.query('select school_id from public.users where email = $1', [
      free,
    ]);
    expect(rows[0].school_id).toBe(created.body.id);

    const view = await owner.c.get('/api/admin/overview').expect(200);
    const school = view.body.schools.find((x: { id: string }) => x.id === created.body.id);
    expect(school.emailDomain).toBe(`mista-${t}.example`);
    expect(school.allowedEmails).toEqual([free]);
    expect(school.discount).toEqual({ code: created.body.discountCode, percent: 15 });

    const more = `outro.${t}@hotmail.com`;
    await owner.c
      .post(`/api/admin/schools/${created.body.id}/roster`, {
        rows: [{ email: more, className: null }],
      })
      .expect(200);
    await owner.c
      .delete(`/api/admin/schools/${created.body.id}/emails/${encodeURIComponent(more)}`)
      .expect(204);

    // Admin nunca recebe código; e-mails, só os da própria escola.
    const admin = await login(ctx, SEED.admin);
    const adminView = await admin.c.get('/api/admin/overview').expect(200);
    for (const sc of adminView.body.schools) {
      expect(sc.discount).toBeUndefined();
      expect(sc.id).toBe(SEED.schoolId);
      expect(sc.allowedEmails).not.toContain(free);
    }
    await admin.c
      .post(`/api/admin/schools/${created.body.id}/roster`, {
        rows: [{ email: more, className: null }],
      })
      .expect(403);
    await admin.c
      .delete(`/api/admin/schools/${created.body.id}/emails/${encodeURIComponent(free)}`)
      .expect(403);
  });
});
