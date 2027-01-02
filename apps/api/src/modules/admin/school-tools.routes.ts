import {
  analyzeReportCard,
  classNameSchema,
  rosterSchema,
  SCHOOL_ROSTER_MAX,
  subjectStats,
  type ReportCardSubject,
  type SubjectSample,
} from '@az/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, type AuthContext } from '../../middleware/auth';
import { audit } from '../audit/audit';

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
    const samples = await deps.db.asUser(actor.userId, async (c) => {
      const scope = `u.role = 'student' and ($1::uuid is null or u.school_id = $1)
                     and ($3::text is null or u.class_name = $3) and ${notDemo}`;
      const args = [q.schoolId ?? null, actor.role, q.className ?? null];
      // Vale o boletim mais recente de cada aluno.
      const cards = await c.query<{
        user_id: string;
        scale_max: string;
        subjects: ReportCardSubject[];
      }>(
        `select distinct on (r.user_id) r.user_id, r.scale_max, r.subjects
           from public.report_cards r join public.users u on u.id = r.user_id
          where ${scope} order by r.user_id, r.created_at desc`,
        args,
      );
      const exams = await c.query<{ user_id: string; subject: string; score: string }>(
        `select e.user_id, e.request->>'subject' as subject, avg((e.result->>'score')::numeric) as score
           from public.exams e join public.users u on u.id = e.user_id
          where ${scope} and e.status = 'graded' and e.request->>'subject' is not null
          group by 1, 2`,
        args,
      );
      const out: SubjectSample[] = exams.rows.map((e) => ({
        userId: e.user_id,
        subject: e.subject,
        score: Number(e.score),
      }));
      for (const card of cards.rows) {
        const scaleMax = Number(card.scale_max);
        for (const s of analyzeReportCard({ scaleMax, subjects: card.subjects }).subjects) {
          if (s.average === null) continue;
          out.push({ userId: card.user_id, subject: s.name, score: (s.average / scaleMax) * 10 });
        }
      }
      return out;
    });
    res.json(subjectStats(samples));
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
