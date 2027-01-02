import { emailSchema, schoolCreateSchema, type Role } from '@az/shared';
import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireRole } from '../../middleware/auth';
import type { DbClient } from '../../db/database';
import { audit } from '../audit/audit';
import { assertManagesSchool, notDemo, schoolToolsRouter } from './school-tools.routes';
import { reportRouter } from './report.routes';
import { schoolLogoAdminRouter } from './school-logo.routes';
import { revokeSessions } from '../auth/sessions';

const paramsSchema = z.object({ id: z.uuid() });

const TEACHER_ROUTES = ['/overview', '/subjects', '/report'];

/** Quem pode derrubar sessões de quem. Admin: alunos e professores. Owner: alunos e admins. Ninguém: owners. */
export function canShutdown(actor: Role, target: Role): boolean {
  if (target === 'owner') return false;
  if (actor === 'owner') return true;
  return actor === 'admin' && (target === 'student' || target === 'teacher');
}

export function adminRouter(deps: AppDeps): Router {
  const r = Router();
  r.use(requireRole('teacher', 'admin', 'owner'));
  // Professor só consulta estas rotas; qualquer outra, inclusive futura, é negada.
  r.use((req, _res, next) => {
    const allowed = req.method === 'GET' && TEACHER_ROUTES.includes(req.path);
    next(authOf(req).role === 'teacher' && !allowed ? new AppError('FORBIDDEN') : undefined);
  });
  r.use(schoolToolsRouter(deps));
  r.use(schoolLogoAdminRouter(deps));
  r.use(reportRouter(deps));

  /** "Dar shutdown": invalida todas as sessões do usuário. */
  r.post('/users/:id/shutdown', async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(paramsSchema, req.params);

    // Visibilidade pelo RLS: admin só enxerga usuários da própria escola.
    const target = await deps.db.asUser(actor.userId, async (c) => {
      const { rows } = await c.query<{ id: string; role: Role }>(
        'select id, role from public.users where id = $1',
        [id],
      );
      return rows[0];
    });
    if (!target) throw new AppError('NOT_FOUND');
    if (!canShutdown(actor.role, target.role)) throw new AppError('FORBIDDEN');

    const count = await deps.db.system(async (c) => {
      const n = await revokeSessions(c, target.id, 'admin_shutdown');
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.sessions_revoked',
        targetType: 'user',
        targetId: target.id,
        ipHash: req.ipHash,
        metadata: { count: n },
      });
      return n;
    });
    res.json({ revoked: count });
  });

  /**
   * Visão geral da escola (admin) ou de todas/uma escola (owner). Só números agregados:
   * staff não vê conteúdo (notas, respostas, conversas), por minimização de dados.
   */
  r.get('/overview', async (req, res) => {
    const actor = authOf(req);
    const { schoolId } = parseInput(z.object({ schoolId: z.uuid().optional() }), req.query);
    const data = await deps.db.asUser(actor.userId, async (c) => {
      // RLS: admin enxerga só a própria escola; owner, todas.
      const schools = (
        await c.query<SchoolRow>(
          `select s.id, s.name, s.email_domain, s.is_demo, s.logo_updated_at, s.created_at,
                  (select count(*) from public.users u where u.school_id = s.id and u.role = 'student')::int as students
           from public.schools s order by s.is_demo, s.name`,
        )
      ).rows;
      const students = (
        await c.query<StudentRow>(
          `select u.id, u.display_name, u.email, u.role, u.school_id, u.class_name, u.created_at, u.onboarded_at, u.disabled_at, u.last_seen_at
           from public.users u
           where u.role <> 'owner' and ($2::text <> 'teacher' or u.role = 'student')
             and ($1::uuid is null or u.school_id = $1) and ${notDemo}
           order by u.display_name nulls last, u.email
           limit 1000`,
          [schoolId ?? null, actor.role],
        )
      ).rows;
      return { schools, students };
    });
    // Contagens, uso de IA e turmas do professor: só para os ids que o RLS liberou.
    const ids = data.students.map((s) => s.id);
    const extra = await deps.db.system(async (c) => {
      const counts = await c.query<CountRow>(
        `select u.id,
                (select count(*) from public.report_cards x where x.user_id = u.id)::int as report_cards,
                (select count(*) from public.study_plans x where x.user_id = u.id and x.status = 'ready')::int as plans,
                (select count(*) from public.exams x where x.user_id = u.id and x.status = 'graded')::int as exams,
                (select round(avg((x.result->>'score')::numeric), 1) from public.exams x
                  where x.user_id = u.id and x.status = 'graded') as avg_score,
                (select count(*) from public.vocational_sessions x where x.user_id = u.id and x.status = 'done')::int as vocational,
                (select coalesce(sum(x.tokens), 0) from private.ai_usage x
                  where x.user_id = u.id and x.day >= date_trunc('month', current_date)) as tokens,
                array(select x.class_name from private.teacher_classes x
                       where x.user_id = u.id order by 1) as teaches
           from unnest($1::uuid[]) as u(id)`,
        [ids],
      );
      return new Map(counts.rows.map((x) => [x.id, x]));
    });

    const students = data.students.map((s) => {
      const x = extra.get(s.id)!;
      return {
        id: s.id,
        name: s.display_name,
        email: s.email,
        role: s.role,
        schoolId: s.school_id,
        className: s.class_name,
        teaches: x.teaches,
        createdAt: s.created_at.toISOString(),
        active: !!s.onboarded_at && !s.disabled_at,
        lastSeenAt: s.last_seen_at?.toISOString() ?? null,
        reportCards: x.report_cards,
        plans: x.plans,
        exams: x.exams,
        avgExamScore: x.avg_score === null ? null : Number(x.avg_score),
        vocational: x.vocational,
        aiTokensMonth: Number(x.tokens),
      };
    });
    const aiTokensMonth = students.reduce((n, s) => n + s.aiTokensMonth, 0);
    const price = deps.config.AI_PRICE_PER_MILLION_TOKENS_USD;
    // E-mails liberados: owner vê todos; admin, os da própria escola. Código de desconto: só o owner.
    const isOwner = actor.role === 'owner';
    const extras = await deps.db.system(async (c) => {
      const emails = await c.query<{ school_id: string; email: string }>(
        `select school_id, email from public.school_allowed_emails
          where $1::boolean or school_id = $2 order by email`,
        // Professor não gerencia acessos: não recebe a lista.
        [isOwner, actor.role === 'admin' ? actor.schoolId : null],
      );
      const codes = isOwner
        ? (
            await c.query<{ school_id: string; code: string; percent: number }>(
              'select school_id, code, percent from private.school_discount_codes',
            )
          ).rows
        : [];
      const bySchool = new Map<string, string[]>();
      for (const e of emails.rows)
        bySchool.set(e.school_id, [...(bySchool.get(e.school_id) ?? []), e.email]);
      return { codes: new Map(codes.map((r) => [r.school_id, r])), emails: bySchool };
    });
    res.json({
      viewer: actor.role,
      schools: data.schools.map((s) => ({
        id: s.id,
        name: s.name,
        emailDomain: s.email_domain,
        isDemo: s.is_demo,
        logo: s.logo_updated_at?.toISOString() ?? null,
        students: s.students,
        allowedEmails: extras.emails.get(s.id) ?? [],
        ...(isOwner && {
          discount: extras.codes.has(s.id)
            ? { code: extras.codes.get(s.id)!.code, percent: extras.codes.get(s.id)!.percent }
            : null,
        }),
        createdAt: s.created_at.toISOString(),
      })),
      students,
      totals: {
        students: students.filter((s) => s.role === 'student').length,
        active7d: students.filter(
          (s) => s.lastSeenAt && Date.now() - Date.parse(s.lastSeenAt) < 7 * 86_400_000,
        ).length,
        aiTokensMonth,
        // Estimativa: só aparece se o preço médio por milhão estiver configurado.
        aiCostMonthUsd: price ? Math.round((aiTokensMonth / 1_000_000) * price * 100) / 100 : null,
        monthlyLimitPerStudent: deps.config.AI_MONTHLY_TOKEN_LIMIT,
      },
    });
  });

  /**
   * Owner cadastra uma escola. Entram por domínio institucional e/ou por e-mails avulsos
   * (ex.: alunos com Gmail). Gera um código de desconto que só o owner vê.
   */
  r.post('/schools', requireRole('owner'), async (req, res) => {
    const actor = authOf(req);
    const input = parseInput(schoolCreateSchema, req.body);
    const row = await deps.db.system(async (c) => {
      if (input.emailDomain) {
        const exists = await c.query('select 1 from public.schools where email_domain = $1', [
          input.emailDomain,
        ]);
        if (exists.rowCount)
          throw new AppError('VALIDATION_FAILED', { status: 409, fields: ['emailDomain'] });
      }
      await assertEmailsFree(c, input.emails);
      const created = (
        await c.query<{ id: string }>(
          'insert into public.schools (name, email_domain) values ($1, $2) returning id',
          [input.name, input.emailDomain ?? null],
        )
      ).rows[0]!;
      await insertEmails(c, created.id, input.emails);
      const code = await createDiscountCode(c, created.id, input.discountPercent);
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.school_created',
        targetType: 'school',
        targetId: created.id,
        ipHash: req.ipHash,
      });
      return { id: created.id, discountCode: code, discountPercent: input.discountPercent };
    });
    res.status(201).json(row);
  });

  /** Remove um e-mail liberado (quem já tem conta continua com ela). */
  r.delete('/schools/:id/emails/:email', async (req, res) => {
    const actor = authOf(req);
    const { id, email } = parseInput(z.object({ id: z.uuid(), email: emailSchema }), req.params);
    assertManagesSchool(actor, id);
    await deps.db.system(async (c) => {
      const done = await c.query(
        'delete from public.school_allowed_emails where school_id = $1 and email = $2',
        [id, email],
      );
      if (!done.rowCount) throw new AppError('NOT_FOUND');
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.school_email_removed',
        targetType: 'school',
        targetId: id,
        ipHash: req.ipHash,
      });
    });
    res.status(204).end();
  });

  /** Owner promove aluno a admin da escola (ou rebaixa). Nunca cria nem altera owner. */
  r.patch('/users/:id/role', requireRole('owner'), async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(paramsSchema, req.params);
    const { role } = parseInput(z.object({ role: z.enum(['student', 'admin']) }), req.body);
    const n = await deps.db.system(async (c) => {
      const result = await c.query(
        `update public.users set role = $2 where id = $1 and role <> 'owner' and school_id is not null`,
        [id, role],
      );
      if (result.rowCount) {
        await c.query('delete from private.teacher_classes where user_id = $1', [id]);
        // Papel muda: sessões antigas caem para valer o novo papel no próximo login.
        await revokeSessions(c, id, 'admin_shutdown');
        await audit(c, {
          actorId: actor.userId,
          action: 'admin.role_changed',
          targetType: 'user',
          targetId: id,
          ipHash: req.ipHash,
          metadata: { role },
        });
      }
      return result.rowCount;
    });
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  return r;
}

interface SchoolRow {
  id: string;
  name: string;
  email_domain: string | null;
  is_demo: boolean;
  logo_updated_at: Date | null;
  created_at: Date;
  students: number;
}

interface StudentRow {
  id: string;
  display_name: string | null;
  email: string;
  role: Role;
  school_id: string | null;
  class_name: string | null;
  created_at: Date;
  onboarded_at: Date | null;
  disabled_at: Date | null;
  last_seen_at: Date | null;
}

interface CountRow {
  id: string;
  report_cards: number;
  plans: number;
  exams: number;
  avg_score: string | null;
  vocational: number;
  tokens: string;
  teaches: string[];
}

/** E-mail avulso pertence a uma escola só; quem já tem conta em outra escola também não pode. */
async function assertEmailsFree(c: DbClient, emails: string[]): Promise<void> {
  if (!emails.length) return;
  const taken = await c.query<{ email: string }>(
    `select email from public.school_allowed_emails where email = any($1::text[])
     union
     select email from public.users where email = any($1::text[]) and school_id is not null`,
    [emails],
  );
  if (taken.rowCount)
    throw new AppError('VALIDATION_FAILED', {
      status: 409,
      fields: ['emails'],
    });
}

async function insertEmails(c: DbClient, schoolId: string, emails: string[]): Promise<void> {
  if (!emails.length) return;
  await c.query(
    `insert into public.school_allowed_emails (email, school_id)
     select unnest($1::text[]), $2 on conflict (email) do nothing`,
    [emails, schoolId],
  );
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

async function createDiscountCode(c: DbClient, schoolId: string, percent: number): Promise<string> {
  for (let i = 0; i < 5; i++) {
    let code = 'LOFY-';
    for (let j = 0; j < 8; j++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    const r = await c.query(
      `insert into private.school_discount_codes (school_id, code, percent) values ($1, $2, $3)
       on conflict (code) do nothing`,
      [schoolId, code, percent],
    );
    if (r.rowCount) return code;
  }
  throw new AppError('INTERNAL');
}
