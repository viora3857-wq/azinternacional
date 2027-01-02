import {
  buildClassRows,
  INACTIVE_DAYS,
  reportMonthSchema,
  REPORT_TIME_ZONE,
  type SchoolReport,
} from '@az/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf } from '../../middleware/auth';
import { subjectsOf } from './school-tools.routes';

/** Relatório mensal para a direção: só números do grupo, nenhum aluno citado. */
export function reportRouter(deps: AppDeps): Router {
  const r = Router();
  r.get('/report', async (req, res) => {
    const actor = authOf(req);
    const q = parseInput(
      z.object({ schoolId: z.uuid().optional(), month: reportMonthSchema }),
      req.query,
    );
    const schoolId = actor.role === 'owner' ? q.schoolId : actor.schoolId;
    if (!schoolId) throw new AppError('VALIDATION_FAILED', { fields: ['schoolId'] });

    // O RLS decide a escola e os alunos visíveis (professor: só as próprias turmas).
    const base = await deps.db.asUser(actor.userId, async (c) => {
      const school = (
        await c.query<{ id: string; name: string; logo: Date | null }>(
          'select id, name, logo_updated_at as logo from public.schools where id = $1',
          [schoolId],
        )
      ).rows[0];
      const students = (
        await c.query<{ id: string; class_name: string | null; inactive: boolean }>(
          `select id, class_name,
                  coalesce(last_seen_at, created_at) < now() - make_interval(days => $2) as inactive
             from public.users
            where school_id = $1 and role = 'student' and onboarded_at is not null
              and disabled_at is null`,
          [schoolId, INACTIVE_DAYS],
        )
      ).rows;
      return { school, students };
    });
    if (!base.school) throw new AppError('NOT_FOUND');
    const ids = base.students.map((s) => s.id);

    const { activity, subjects } = await deps.db.system(async (c) => {
      const period = `>= ($2 || '-01')::timestamp at time zone $3`;
      const until = `< (($2 || '-01')::timestamp + interval '1 month') at time zone $3`;
      const inMonth = (col: string) => `${col} ${period} and ${col} ${until}`;
      const rows = (
        await c.query<{ kind: string; user_id: string; n: number; score: string | null }>(
          `select 'exams' as kind, user_id, count(*)::int as n,
                  avg((result->>'score')::numeric) as score
             from public.exams
            where user_id = any($1::uuid[]) and status = 'graded' and ${inMonth('graded_at')}
            group by user_id
           union all
           select 'plans', user_id, count(*)::int, null from public.study_plans
            where user_id = any($1::uuid[]) and status = 'ready' and ${inMonth('created_at')}
            group by user_id
           union all
           select 'reportCards', user_id, count(*)::int, null from public.report_cards
            where user_id = any($1::uuid[]) and ${inMonth('created_at')} group by user_id
           union all
           select 'essays', user_id, count(*)::int, null from public.essays
            where user_id = any($1::uuid[]) and status = 'graded' and ${inMonth('created_at')}
            group by user_id`,
          [ids, q.month, REPORT_TIME_ZONE],
        )
      ).rows;
      return { activity: rows, subjects: await subjectsOf(c, ids) };
    });
    const sum = (kind: string) =>
      activity.filter((a) => a.kind === kind).reduce((n, a) => n + a.n, 0);
    const used = new Set(activity.map((a) => a.user_id));
    const exams = new Map(activity.filter((a) => a.kind === 'exams').map((a) => [a.user_id, a]));

    const report: SchoolReport = {
      school: {
        id: base.school.id,
        name: base.school.name,
        logo: base.school.logo?.toISOString() ?? null,
      },
      month: q.month,
      totals: {
        students: ids.length,
        used: used.size,
        inactive: base.students.filter((s) => s.inactive).length,
        exams: sum('exams'),
        plans: sum('plans'),
        essays: sum('essays'),
        reportCards: sum('reportCards'),
      },
      classes: buildClassRows(
        base.students.map((s) => ({
          className: s.class_name,
          used: used.has(s.id),
          exams: exams.get(s.id)?.n ?? 0,
          examAverage: exams.has(s.id) ? Number(exams.get(s.id)!.score) : null,
        })),
      ),
      subjects: subjects.items,
    };
    res.json(report);
  });
  return r;
}
