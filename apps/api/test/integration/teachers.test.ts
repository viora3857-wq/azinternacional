import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Database } from '../../src/db/database';
import { client, createTestCtx, login, ORIGIN, SEED, type TestCtx } from './helpers';

const tag = randomUUID().slice(0, 6);
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
type C = ReturnType<typeof client>;
let ctx: TestCtx;
let admin: C;
let teacher: C;
let teacherId: string;
let mine: string;
let other: string;

async function addUser(name: string, className: string | null, schoolId: string = SEED.schoolId) {
  const email = `${name}-${tag}@escola.example`;
  const { rows } = await ctx.pool.query(
    `insert into public.users (email, role, school_id, class_name, onboarded_at)
     values ($1, 'student', $2, $3, now()) returning id`,
    [email, schoolId, className],
  );
  return { id: rows[0].id as string, email };
}

beforeAll(async () => {
  ctx = createTestCtx();
  admin = (await login(ctx, SEED.admin)).c;
  mine = (await addUser('meu', `T1${tag}`)).id;
  other = (await addUser('outro', `T2${tag}`)).id;
  // Mesma turma (mesmo nome), mas em outra escola.
  const school = await ctx.pool.query(
    `insert into public.schools (name, email_domain) values ('Vizinha', $1) returning id`,
    [`vizinha-${tag}.example`],
  );
  await addUser('vizinho', `T1${tag}`, school.rows[0].id);
  for (const id of [mine, other])
    await ctx.pool.query(
      `insert into public.report_cards (user_id, label, scale_max, terms, subjects)
       values ($1, 'x', 10, 1, '[{"name":"Arte","grades":[7]}]')`,
      [id],
    );
  const t = await addUser('prof', null);
  teacherId = t.id;
  await admin.patch(`/api/admin/users/${teacherId}/teacher`, { classes: [`T1${tag}`] }).expect(204);
  teacher = (await login(ctx, t.email)).c;
});
afterAll(() => ctx.close());

describe('professor', () => {
  it('vê só os alunos das próprias turmas e da própria escola, sem a lista de acessos', async () => {
    const { body } = await teacher.get('/api/admin/overview').expect(200);
    expect(body.viewer).toBe('teacher');
    expect(body.students.map((s: { id: string }) => s.id)).toEqual([mine]);
    expect(body.students[0].reportCards).toBe(1);
    expect(body.schools).toHaveLength(1);
    expect(body.schools[0].allowedEmails).toEqual([]);
    expect(body.schools[0]).not.toHaveProperty('discount');
  });

  it('o banco não entrega notas nem outras tabelas ao professor', async () => {
    const db = new Database(ctx.pool);
    for (const table of [
      'report_cards',
      'exams',
      'essays',
      'vocational_sessions',
      'achievements',
    ]) {
      const n = await db.asUser(
        teacherId,
        async (c) => (await c.query(`select 1 from public.${table}`)).rowCount,
      );
      expect(n, table).toBe(0);
    }
  });

  it('não altera nada nem acessa o resto do painel', async () => {
    const s = SEED.schoolId;
    await teacher.post(`/api/admin/users/${mine}/shutdown`).expect(403);
    await teacher.patch(`/api/admin/users/${mine}/class`, { className: 'X' }).expect(403);
    await teacher.patch(`/api/admin/users/${mine}/teacher`, { classes: ['X'] }).expect(403);
    await teacher.patch(`/api/admin/users/${mine}/role`, { role: 'admin' }).expect(403);
    await teacher.post(`/api/admin/schools/${s}/roster`, { rows: [] }).expect(403);
    await teacher.delete(`/api/admin/schools/${s}/logo`).expect(403);
    await teacher.get('/api/admin/verifications').expect(403);
    await teacher.post('/api/demo').expect(403);
  });

  it('relatório conta só as turmas dele; mês inválido é recusado', async () => {
    const month = new Date().toISOString().slice(0, 7);
    const { body } = await teacher.get(`/api/admin/report?month=${month}`).expect(200);
    expect(body.totals.students).toBe(1);
    await teacher.get('/api/admin/report?month=2027-13').expect(400);
  });

  it('admin não transforma admin nem gente de outra escola em professor', async () => {
    const classes = ['X'];
    for (const id of [SEED.adminId, SEED.ownerId])
      await admin.patch(`/api/admin/users/${id}/teacher`, { classes }).expect(404);
    const outsider = await ctx.pool.query(`select u.id from public.users u where u.email = $1`, [
      `vizinho-${tag}@escola.example`,
    ]);
    await admin.patch(`/api/admin/users/${outsider.rows[0].id}/teacher`, { classes }).expect(404);
  });

  it('ao voltar a ser aluno perde o acesso e a sessão', async () => {
    await admin.patch(`/api/admin/users/${teacherId}/teacher`, { classes: [] }).expect(204);
    await teacher.get('/api/admin/overview').expect(401);
    const { rows } = await ctx.pool.query(
      `select role, (select count(*)::int from private.teacher_classes where user_id = $1) as n
         from public.users where id = $1`,
      [teacherId],
    );
    expect(rows[0]).toEqual({ role: 'student', n: 0 });
  });
});

describe('relatório mensal', () => {
  it('conta o mês no horário de Brasília', async () => {
    // 01/02 às 02:00 UTC ainda é 31/01 em Brasília.
    await ctx.pool.query(
      `insert into public.report_cards (user_id, label, scale_max, terms, subjects, created_at)
       values ($1, 'x', 10, 1, '[{"name":"Arte","grades":[7]}]', '2024-02-01T02:00:00Z')`,
      [mine],
    );
    const jan = await admin.get('/api/admin/report?month=2024-01').expect(200);
    const feb = await admin.get('/api/admin/report?month=2024-02').expect(200);
    expect([jan.body.totals.reportCards, feb.body.totals.reportCards]).toEqual([1, 0]);
  });
  it('admin sempre recebe a própria escola; aluno não entra', async () => {
    const res = await admin.get(`/api/admin/report?month=2024-01&schoolId=${randomUUID()}`);
    expect(res.body.school.id).toBe(SEED.schoolId);
    const { c } = await login(ctx, SEED.student);
    await c.get('/api/admin/report?month=2024-01').expect(403);
  });
});

describe('logo da escola', () => {
  const send = (c: C, id: string, body: Buffer) =>
    c.agent
      .post(`/api/admin/schools/${id}/logo`)
      .set('Origin', ORIGIN)
      .set('content-type', 'image/png')
      .send(body);

  it('admin troca, a escola vê e só imagem de verdade entra', async () => {
    await send(admin, SEED.schoolId, Buffer.from('<svg onload=alert(1)>')).expect(400);
    await send(admin, SEED.schoolId, Buffer.alloc(300_001)).expect(413);
    await send(admin, randomUUID(), PNG).expect(403);
    await send(admin, SEED.schoolId, PNG).expect(204);
    expect((await admin.get('/api/me')).body.school.logo).toEqual(expect.any(String));
    const img = await admin.get(`/api/schools/${SEED.schoolId}/logo`).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    await client(ctx.app).get(`/api/schools/${SEED.schoolId}/logo`).expect(401);
    await admin.delete(`/api/admin/schools/${SEED.schoolId}/logo`).expect(204);
    await admin.get(`/api/schools/${SEED.schoolId}/logo`).expect(404);
  });
});

describe('novo aceite quando os documentos mudam', () => {
  it('bloqueia o uso até aceitar e guarda o aceite antigo', async () => {
    const { id, email } = await addUser('antigo', null);
    await ctx.pool.query(
      `insert into public.consents (user_id, kind, document_version, granted)
       values ($1, 'terms', '2026-01-01', true), ($1, 'privacy', '2026-01-01', true)`,
      [id],
    );
    const { c } = await login(ctx, email);
    expect((await c.get('/api/me')).body.status).toBe('consent_required');
    expect((await c.get('/api/exams').expect(403)).body.error.code).toBe('CONSENT_REQUIRED');
    await c.post('/api/account/consent', { acceptTerms: true }).expect(400);
    await c.post('/api/account/consent', { acceptTerms: true, acceptPrivacy: true }).expect(204);
    expect((await c.get('/api/me')).body.status).toBe('active');
    await c.get('/api/exams').expect(200);
    const n = await ctx.pool.query('select 1 from public.consents where user_id = $1', [id]);
    expect(n.rowCount).toBe(4);
  });
});
