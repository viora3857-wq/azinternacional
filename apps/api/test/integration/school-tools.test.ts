import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestCtx,
  login,
  onboardAdult,
  SEED,
  uniqueStudentEmail,
  type TestCtx,
} from './helpers';

let ctx: TestCtx;
let admin: Awaited<ReturnType<typeof login>>['c'];
let otherSchool: { id: string; domain: string };
const T = Date.now();

beforeAll(async () => {
  ctx = createTestCtx();
  admin = (await login(ctx, SEED.admin)).c;
  const domain = `alheia-${T}.example`;
  const { rows } = await ctx.pool.query(
    `insert into public.schools (name, email_domain) values ('Alheia', $1) returning id`,
    [domain],
  );
  otherSchool = { id: rows[0].id, domain };
});
afterAll(() => ctx.close());

async function student(email = uniqueStudentEmail()) {
  const { c } = await login(ctx, email);
  await onboardAdult(c);
  return { c, email, id: (await c.get('/api/me')).body.id as string };
}
const roster = (
  rows: { email: string; className: string | null }[],
  school: string = SEED.schoolId,
) => admin.post(`/api/admin/schools/${school}/roster`, { rows });

describe('planilha de alunos', () => {
  it('libera e-mail novo com turma, atualiza quem já existe e pula o de outra escola', async () => {
    const old = await student();
    const fresh = `novo.${T}@gmail.com`;
    const stolen = `aluno@${otherSchool.domain}`;
    const res = await roster([
      { email: fresh, className: '3A' },
      { email: old.email, className: '2B' },
      { email: stolen, className: '3A' },
      { email: SEED.owner, className: '3A' },
    ]).expect(200);
    expect(res.body).toMatchObject({ added: 1, updated: 1 });
    expect(res.body.skipped.sort()).toEqual([stolen, SEED.owner].sort());

    // Quem entra depois já nasce com a turma da planilha.
    await student(fresh);
    const view = (await admin.get('/api/admin/overview').expect(200)).body;
    const cls = (e: string) =>
      view.students.find((s: { email: string }) => s.email === e)?.className;
    expect(cls(fresh)).toBe('3A');
    expect(cls(old.email)).toBe('2B');
    expect(view.schools[0].allowedEmails).toContain(fresh);
    await admin
      .delete(`/api/admin/schools/${SEED.schoolId}/emails/${encodeURIComponent(fresh)}`)
      .expect(204);
  });

  it('admin não mexe em outra escola; aluno não acessa nada', async () => {
    await roster([{ email: `x.${T}@gmail.com`, className: null }], otherSchool.id).expect(403);
    const s = await student();
    await s.c.get('/api/admin/subjects').expect(403);
    await s.c.get('/api/admin/verifications').expect(403);
    await s.c.patch(`/api/admin/users/${s.id}/class`, { className: '1A' }).expect(403);
  });

  it('muda a turma de um aluno e não alcança aluno de outra escola', async () => {
    const s = await student();
    await admin.patch(`/api/admin/users/${s.id}/class`, { className: '1C' }).expect(204);
    const { rows } = await ctx.pool.query('select class_name from public.users where id = $1', [
      s.id,
    ]);
    expect(rows[0].class_name).toBe('1C');
    const out = await ctx.pool.query(
      `insert into public.users (email, role, school_id) values ($1, 'student', $2) returning id`,
      [`z@${otherSchool.domain}`, otherSchool.id],
    );
    await admin.patch(`/api/admin/users/${out.rows[0].id}/class`, { className: '1C' }).expect(404);
  });

  it('respeita o limite de liberados por escola', async () => {
    await ctx.pool.query(
      `insert into public.school_allowed_emails (email, school_id)
       select 'lim' || g || '.${T}@gmail.com', $1 from generate_series(1, 1000) g`,
      [SEED.schoolId],
    );
    const res = await roster([{ email: `mais.${T}@gmail.com`, className: null }]).expect(400);
    expect(res.body.error.fields).toEqual(['limit']);
    await ctx.pool.query(
      `delete from public.school_allowed_emails where email like 'lim%.${T}@gmail.com'`,
    );
  });
});

describe('matérias da turma', () => {
  it('agrega boletim e provas por turma e só mostra com 3 alunos', async () => {
    const cls = `T${T}`.slice(0, 20);
    const add = async (grade: number) => {
      const s = await student();
      await ctx.pool.query('update public.users set class_name = $2 where id = $1', [s.id, cls]);
      await s.c
        .post('/api/report-cards', {
          label: 'B1',
          scaleMax: 100,
          terms: 1,
          subjects: [{ name: 'Química', grades: [grade] }],
        })
        .expect(201);
    };
    await add(90);
    await add(40);
    const get = () => admin.get(`/api/admin/subjects?className=${cls}`).expect(200);
    expect((await get()).body).toEqual({ items: [], hidden: 1 });
    await add(50);
    expect((await get()).body.items).toEqual([
      { subject: 'Química', average: 6, students: 3, weak: 2 },
    ]);
  });
});

describe('conferência de diplomas', () => {
  it('escola só vê depois do pedido; confirma uma vez; aluno não se autoverifica', async () => {
    const s = await student();
    const doc = {
      kind: 'diploma',
      title: `Diploma ${T}`,
      issuer: null,
      result: null,
      hours: null,
      issuedOn: null,
      relevance: null,
      relevanceNote: null,
    };
    const { body } = await s.c
      .post('/api/achievements', { ...doc, verification: 'verified' })
      .expect(201);
    expect(body.verification).toBe('none');
    const pending = async () =>
      (await admin.get('/api/admin/verifications').expect(200)).body.items.filter(
        (x: { id: string }) => x.id === body.id,
      );
    const decide = (status: string) =>
      admin.patch(`/api/admin/verifications/${body.id}`, { status });
    expect(await pending()).toEqual([]);
    await decide('verified').expect(404);

    const other = await student();
    await other.c.post(`/api/achievements/${body.id}/verification`, {}).expect(404);
    await s.c.post(`/api/achievements/${body.id}/verification`, {}).expect(204);
    expect(await pending()).toMatchObject([{ title: doc.title, studentEmail: s.email }]);
    await decide('verified').expect(204);
    await decide('rejected').expect(404);
    const mine = (await s.c.get('/api/achievements').expect(200)).body.items;
    expect(mine[0].verification).toBe('verified');
    await s.c.post(`/api/achievements/${body.id}/verification`, {}).expect(404);
  });

  it('no banco, o papel do aluno não consegue gravar a coluna de verificação', async () => {
    const { rows } = await ctx.pool.query(
      `select has_column_privilege('authenticated', 'public.achievements', 'verification', 'insert') as i,
              has_table_privilege('authenticated', 'public.achievements', 'update') as u,
              has_column_privilege('authenticated', 'public.users', 'class_name', 'update') as c`,
    );
    expect(rows[0]).toEqual({ i: false, u: false, c: false });
  });
});
