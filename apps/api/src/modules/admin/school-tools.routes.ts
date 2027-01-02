import {
  analyzeReportCard,
  classNameSchema,
  rosterSchema,
  SCHOOL_ROSTER_MAX,
  subjectStats,
  type ReportCardSubject,
  type Role,
  type SubjectSample,
} from '@az/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, type AuthContext } from '../../middleware/auth';
import type { DbClient } from '../../db/database';
import { audit } from '../audit/audit';
import { revokeSessions } from '../auth/sessions';

const idParam = z.object({ id: z.uuid() });

/** Owner cuida de qualquer escola; admin, só da própria. */
export function assertManagesSchool(actor: AuthContext, schoolId: string): void {
  if (actor.role === 'owner') return;
  if (actor.role !== 'admin' || actor.schoolId !== schoolId) throw new AppError('FORBIDDEN');
}

/**
 * Na visão geral do owner (sem escola escolhida), a demonstração não se mistura às escolas reais.
 * Espera $1 = escola ou null e $2 = papel de quem consulta.
 */
export const notDemo = `($1::uuid is not null or $2::text <> 'owner' or not exists (
  select 1 from public.schools d where d.id = u.school_id and d.is_demo))`;

/** Médias por matéria dos alunos informados: boletim mais recente e provas corrigidas. */
export async function subjectsOf(c: DbClient, ids: string[]) {
  const cards = await c.query<{
    user_id: string;
    scale_max: string;
    subjects: ReportCardSubject[];
  }>(
    `select distinct on (user_id) user_id, scale_max, subjects from public.report_cards
      where user_id = any($1::uuid[]) order by user_id, created_at desc`,
    [ids],
  );
  const exams = await c.query<{ user_id: string; subject: string; score: string }>(
    `select user_id, request->>'subject' as subject, avg((result->>'score')::numeric) as score
       from public.exams
      where user_id = any($1::uuid[]) and status = 'graded' and request->>'subject' is not null
      group by 1, 2`,
    [ids],
  );
  const samples: SubjectSample[] = exams.rows.map((e) => ({
    userId: e.user_id,
    subject: e.subject,
    score: Number(e.score),
  }));
  for (const card of cards.rows) {
    const scaleMax = Number(card.scale_max);
    for (const s of analyzeReportCard({ scaleMax, subjects: card.subjects }).subjects) {
      if (s.average === null) continue;
      samples.push({ userId: card.user_id, subject: s.name, score: (s.average / scaleMax) * 10 });
    }
  }
  return subjectStats(samples);
}

/** Montado dentro do adminRouter, que já exige papel admin ou owner. */
export function schoolToolsRouter(deps: AppDeps): Router {
  const r = Router();

  /** Planilha de alunos: libera e-mails novos e define a turma. Conflitos são pulados e informados. */
  r.post('/schools/:id/roster', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    assertManagesSchool(actor, id);
    const { rows } = parseInput(rosterSchema, req.body);
    const byEmail = new Map(rows.map((x) => [x.email, x.className]));
    const result = await deps.db.system(async (c) => {
      // Trava a escola: dois envios ao mesmo tempo não furam o limite.
      const school = await c.query<{ is_demo: boolean }>(
        'select is_demo from public.schools where id = $1 for update',
        [id],
      );
      if (!school.rows[0]) throw new AppError('NOT_FOUND');
      // Pessoa real nunca entra na demonstração: lá só valem endereços reservados.
      if (school.rows[0].is_demo && [...byEmail.keys()].some((e) => !e.endsWith('.example')))
        throw new AppError('VALIDATION_FAILED', { fields: ['demo'] });
      const taken = await c.query<{ email: string }>(
        `select e.email from unnest($1::text[]) as e(email)
          where exists (select 1 from public.school_allowed_emails a
                         where a.email = e.email and a.school_id <> $2)
             or exists (select 1 from public.users u
                         where u.email = e.email and u.school_id is distinct from $2)
             or exists (select 1 from public.schools s
                         where s.email_domain = split_part(e.email, '@', 2) and s.id <> $2)`,
        [[...byEmail.keys()], id],
      );
      const skipped = taken.rows.map((x) => x.email);
      skipped.forEach((e) => byEmail.delete(e));
      const emails = [...byEmail.keys()];
      const classes = [...byEmail.values()];

      const known = await c.query<{ email: string }>(
        `select email from public.users where email = any($1::text[]) and school_id = $2
         union select email from public.school_allowed_emails
          where email = any($1::text[]) and school_id = $2`,
        [emails, id],
      );
      await c.query(
        `update public.users u set class_name = x.class_name
           from unnest($1::text[], $2::text[]) as x(email, class_name)
          where u.email = x.email and u.school_id = $3 and x.class_name is not null`,
        [emails, classes, id],
      );
      // Quem já tem conta não precisa de liberação; os demais entram na lista.
      await c.query(
        `insert into public.school_allowed_emails as a (email, school_id, class_name)
         select x.email, $3, x.class_name from unnest($1::text[], $2::text[]) as x(email, class_name)
          where not exists (select 1 from public.users u where u.email = x.email)
         on conflict (email) do update set class_name = coalesce(excluded.class_name, a.class_name)
          where a.school_id = excluded.school_id`,
        [emails, classes, id],
      );
      if (actor.role !== 'owner') {
        const total = await c.query<{ n: number }>(
          'select count(*)::int as n from public.school_allowed_emails where school_id = $1',
          [id],
        );
        if (total.rows[0]!.n > SCHOOL_ROSTER_MAX && known.rows.length < emails.length) {
          throw new AppError('VALIDATION_FAILED', { fields: ['limit'] });
        }
      }
      const added = emails.length - known.rows.length;
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.roster_imported',
        targetType: 'school',
        targetId: id,
        ipHash: req.ipHash,
        metadata: { added, updated: known.rows.length, skipped: skipped.length },
      });
      return { added, updated: known.rows.length, skipped };
    });
    res.json(result);
  });

  r.patch('/users/:id/class', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    const { className } = parseInput(z.object({ className: classNameSchema.nullable() }), req.body);
    // Visibilidade pelo RLS: admin só enxerga a própria escola.
    const visible = await deps.db.asUser(
      actor.userId,
      async (c) =>
        (await c.query(`select 1 from public.users where id = $1 and role <> 'owner'`, [id]))
          .rowCount,
    );
    if (!visible) throw new AppError('NOT_FOUND');
    await deps.db.system(async (c) => {
      await c.query('update public.users set class_name = $2 where id = $1', [id, className]);
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.class_changed',
        targetType: 'user',
        targetId: id,
        ipHash: req.ipHash,
      });
    });
    res.status(204).end();
  });

  /** Média por matéria da escola ou turma. Só agregados: nenhum aluno é identificado. */
  r.get('/subjects', async (req, res) => {
    const actor = authOf(req);
    const q = parseInput(
      z.object({ schoolId: z.uuid().optional(), className: classNameSchema.optional() }),
      req.query,
    );
    // O RLS decide quais alunos entram na conta (professor: só os das próprias turmas).
    const ids = await deps.db.asUser(actor.userId, async (c) =>
      (
        await c.query<{ id: string }>(
          `select u.id from public.users u
            where u.role = 'student' and ($1::uuid is null or u.school_id = $1)
              and ($3::text is null or u.class_name = $3) and ${notDemo}`,
          [q.schoolId ?? null, actor.role, q.className ?? null],
        )
      ).rows.map((x) => x.id),
    );
    res.json(await deps.db.system((c) => subjectsOf(c, ids)));
  });

  /** Define as turmas de um professor. Lista vazia devolve a conta ao papel de aluno. */
  r.patch('/users/:id/teacher', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    const { classes } = parseInput(
      z.object({ classes: z.array(classNameSchema).max(30) }),
      req.body,
    );
    const role: Role = classes.length ? 'teacher' : 'student';
    // Visibilidade pelo RLS: admin só enxerga a própria escola. Admin e owner nunca são alvo.
    const visible = await deps.db.asUser(
      actor.userId,
      async (c) =>
        (
          await c.query(
            `select 1 from public.users
              where id = $1 and school_id is not null and role in ('student', 'teacher')`,
            [id],
          )
        ).rowCount,
    );
    if (!visible) throw new AppError('NOT_FOUND');
    await deps.db.system(async (c) => {
      const before = (
        await c.query<{ role: Role }>(
          `select role from public.users where id = $1 and role in ('student', 'teacher') for update`,
          [id],
        )
      ).rows[0];
      if (!before) throw new AppError('NOT_FOUND');
      await c.query('delete from private.teacher_classes where user_id = $1', [id]);
      await c.query(
        `insert into private.teacher_classes (user_id, class_name)
         select $1, x from unnest($2::text[]) as x on conflict do nothing`,
        [id, classes],
      );
      if (before.role !== role) {
        // Professor não pertence a uma turma; sessões antigas caem para valer o novo papel.
        await c.query(
          `update public.users set role = $2::public.user_role,
                  class_name = case when $2 = 'teacher' then null else class_name end
            where id = $1`,
          [id, role],
        );
        await revokeSessions(c, id, 'admin_shutdown');
      }
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.teacher_changed',
        targetType: 'user',
        targetId: id,
        ipHash: req.ipHash,
        metadata: { role, classes: classes.length },
      });
    });
    res.status(204).end();
  });

  /** Diplomas que os alunos pediram para a escola conferir. */
  r.get('/verifications', async (req, res) => {
    const actor = authOf(req);
    const items = await deps.db.asUser(
      actor.userId,
      async (c) =>
        (
          await c.query(
            `select a.id, a.kind, a.title, a.issuer, a.result, a.hours,
                    to_char(a.issued_on, 'YYYY-MM-DD') as "issuedOn",
                    u.display_name as "studentName", u.email as "studentEmail", u.class_name as "className"
               from public.achievements a join public.users u on u.id = a.user_id
              where a.verification = 'requested' and a.user_id <> $3 and ${notDemo}
              order by a.created_at limit 200`,
            [null, actor.role, actor.userId],
          )
        ).rows,
    );
    res.json({ items });
  });

  r.patch('/verifications/:id', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(idParam, req.params);
    const { status } = parseInput(z.object({ status: z.enum(['verified', 'rejected']) }), req.body);
    // RLS decide o alcance; ninguém confere o próprio documento.
    const visible = await deps.db.asUser(
      actor.userId,
      async (c) =>
        (
          await c.query(
            `select 1 from public.achievements
              where id = $1 and verification = 'requested' and user_id <> $2`,
            [id, actor.userId],
          )
        ).rowCount,
    );
    if (!visible) throw new AppError('NOT_FOUND');
    await deps.db.system(async (c) => {
      const done = await c.query(
        `update public.achievements set verification = $2, verified_at = now(), verified_by = $3
          where id = $1 and verification = 'requested'`,
        [id, status, actor.userId],
      );
      if (!done.rowCount) throw new AppError('NOT_FOUND');
      await audit(c, {
        actorId: actor.userId,
        action: `admin.document_${status}`,
        targetType: 'achievement',
        targetId: id,
        ipHash: req.ipHash,
      });
    });
    res.status(204).end();
  });

  return r;
}
