import { randomBytes } from 'node:crypto';
import type { DbClient } from '../../db/database';
import { DEMO_LOGINS, DEMO_SCHOOL_NAME, DEMO_STUDENTS } from './demo-data';

/** Apaga só a escola marcada como demonstração e as contas dela (o resto cai em cascata). */
export async function removeDemo(c: DbClient): Promise<boolean> {
  await c.query(
    `delete from public.users u using public.schools s
      where u.school_id = s.id and s.is_demo and u.role <> 'owner'`,
  );
  return !!(await c.query('delete from public.schools where is_demo')).rowCount;
}

/** Cria a demonstração do zero. Chamar de novo restaura os dados originais. */
export async function createDemo(c: DbClient): Promise<string> {
  // Dois cliques ao mesmo tempo esperam um pelo outro.
  await c.query(`select pg_advisory_xact_lock(hashtext('lofy.demo'))`);
  await removeDemo(c);
  const schoolId = (
    await c.query<{ id: string }>(
      'insert into public.schools (name, is_demo) values ($1, true) returning id',
      [DEMO_SCHOOL_NAME],
    )
  ).rows[0]!.id;

  const addUser = async (email: string, name: string, role: string, className: string | null) =>
    (
      await c.query<{ id: string }>(
        `insert into public.users
           (email, display_name, role, school_id, class_name, onboarded_at, email_verified_at)
         values ($1, $2, $3, $4, $5, now(), now()) returning id`,
        [email, name, role, schoolId, className],
      )
    ).rows[0]!.id;
  const ago = (param: string) => `now() - make_interval(days => ${param})`;

  await addUser(DEMO_LOGINS.admin, 'Coordenação', 'admin', null);

  for (const s of DEMO_STUDENTS) {
    const id = await addUser(s.email, s.name, 'student', s.className);
    // Registro de acesso já revogado, com código aleatório descartado: não serve para entrar.
    await c.query(
      `insert into private.sessions
         (user_id, token_hash, created_at, last_seen_at, expires_at, revoked_at)
       values ($1, $2, ${ago('$3')}, ${ago('$3')}, now() + interval '1 minute', now())`,
      [id, randomBytes(32), s.lastSeenDaysAgo],
    );
    if (s.aiTokens)
      await c.query(
        'insert into private.ai_usage (user_id, day, tokens) values ($1, current_date - 1, $2)',
        [id, s.aiTokens],
      );
    for (const r of s.reportCards)
      await c.query(
        `insert into public.report_cards (user_id, label, scale_max, terms, subjects, created_at)
         values ($1, $2, $3, $4, $5, ${ago('$6')})`,
        [id, r.label, r.scaleMax, r.terms, JSON.stringify(r.subjects), r.daysAgo],
      );
    for (const e of s.exams)
      await c.query(
        `insert into public.exams
           (user_id, request, exam, answers, result, status, status_at, graded_at, created_at)
         values ($1, $2, $3, $4, $5, 'graded', ${ago('$6')}, ${ago('$6')}, ${ago('$6')})`,
        [
          id,
          JSON.stringify(e.request),
          JSON.stringify(e.exam),
          JSON.stringify(e.answers),
          JSON.stringify(e.result),
          e.daysAgo,
        ],
      );
    for (const p of s.plans)
      await c.query(
        `insert into public.study_plans (user_id, request, plan, done, status, created_at)
         values ($1, $2, $3, $4, 'ready', ${ago('$5')})`,
        [id, JSON.stringify(p.request), JSON.stringify(p.plan), JSON.stringify(p.done), p.daysAgo],
      );
    for (const e of s.essays)
      await c.query(
        `insert into public.essays (user_id, kind, theme, body, result, status, created_at)
         values ($1, $2, $3, $4, $5, 'graded', ${ago('$6')})`,
        [id, e.request.kind, e.request.theme, e.request.text, JSON.stringify(e.result), e.daysAgo],
      );
    for (const v of s.vocational)
      await c.query(
        `insert into public.vocational_sessions (user_id, turns, result, status, created_at)
         values ($1, $2, $3, 'done', ${ago('$4')})`,
        [id, JSON.stringify(v.turns), JSON.stringify(v.result), v.daysAgo],
      );
    for (const a of s.achievements)
      await c.query(
        `insert into public.achievements
           (user_id, kind, title, issuer, result, hours, issued_on, relevance, relevance_note,
            verification, verified_at)
         values ($1, $2, $3, $4, $5, $6, current_date - $7::int, $8, $9, $10,
                 case when $10 = 'verified' then now() end)`,
        [
          id,
          a.kind,
          a.title,
          a.issuer,
          a.result,
          a.hours,
          a.issuedDaysAgo,
          a.relevance,
          a.relevanceNote,
          a.verification,
        ],
      );
    for (const k of s.credentials)
      await c.query(
        `insert into public.credentials (user_id, kind, score, taken_on)
         values ($1, $2, $3, current_date - $4::int)`,
        [id, k.kind, k.score, k.takenDaysAgo],
      );
    for (const u of s.universities)
      await c.query('insert into public.saved_universities (user_id, data) values ($1, $2)', [
        id,
        JSON.stringify(u),
      ]);
  }
  return schoolId;
}
