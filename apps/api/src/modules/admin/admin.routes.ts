import { emailSchema, schoolCreateSchema, schoolEmailsAddSchema, type Role } from '@az/shared';
import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireRole } from '../../middleware/auth';
import type { DbClient } from '../../db/database';
import { audit } from '../audit/audit';
import { revokeSessions } from '../auth/sessions';

const paramsSchema = z.object({ id: z.uuid() });

/** Quem pode derrubar sessões de quem. Admin: só alunos. Owner: alunos e admins. Ninguém: owners. */
export function canShutdown(actor: Role, target: Role): boolean {
  if (target === 'owner') return false;
  if (actor === 'owner') return true;
  return actor === 'admin' && target === 'student';
}

export function adminRouter(deps: AppDeps): Router {
  const r = Router();
  r.use(requireRole('admin', 'owner'));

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
          `select s.id, s.name, s.email_domain, s.created_at,
                  (select count(*) from public.users u where u.school_id = s.id and u.role = 'student')::int as students
           from public.schools s order by s.name`,
        )
      ).rows;
      const students = (
        await c.query<StudentRow>(
          `select u.id, u.display_name, u.email, u.role, u.school_id, u.created_at, u.onboarded_at, u.disabled_at,
                  (select count(*) from public.report_cards x where x.user_id = u.id)::int as report_cards,
                  (select count(*) from public.study_plans x where x.user_id = u.id and x.status = 'ready')::int as plans,
                  (select count(*) from public.exams x where x.user_id = u.id and x.status = 'graded')::int as exams,
                  (select round(avg((x.result->>'score')::numeric), 1) from public.exams x
                    where x.user_id = u.id and x.status = 'graded') as avg_score,
                  (select count(*) from public.vocational_sessions x where x.user_id = u.id and x.status = 'done')::int as vocational
           from public.users u
           where u.role <> 'owner' and ($1::uuid is null or u.school_id = $1)
           order by u.display_name nulls last, u.email
           limit 1000`,
          [schoolId ?? null],
        )
      ).rows;
      return { schools, students };
    });
    // Uso de IA e último acesso ficam no schema privado: busca só para os ids que o RLS liberou.
    const ids = data.students.map((s) => s.id);
    const extra = ids.length
      ? await deps.db.system(async (c) => {
          const usage = await c.query<{ user_id: string; tokens: string }>(
            `select user_id, sum(tokens) as tokens from private.ai_usage
             where user_id = any($1::uuid[]) and day >= date_trunc('month', current_date)
             group by user_id`,
            [ids],
          );
          const seen = await c.query<{ user_id: string; last: Date }>(
            `select user_id, max(last_seen_at) as last from private.sessions
             where user_id = any($1::uuid[]) group by user_id`,
            [ids],
          );
          return {
            usage: new Map(usage.rows.map((r) => [r.user_id, Number(r.tokens)])),
            seen: new Map(seen.rows.map((r) => [r.user_id, r.last])),
          };
        })
      : { usage: new Map<string, number>(), seen: new Map<string, Date>() };

    const students = data.students.map((s) => ({
      id: s.id,
      name: s.display_name,
      email: s.email,
      role: s.role,
      schoolId: s.school_id,
      createdAt: s.created_at.toISOString(),
      active: !!s.onboarded_at && !s.disabled_at,
      lastSeenAt: extra.seen.get(s.id)?.toISOString() ?? null,
      reportCards: s.report_cards,
      plans: s.plans,
      exams: s.exams,
      avgExamScore: s.avg_score === null ? null : Number(s.avg_score),
      vocational: s.vocational,
      aiTokensMonth: extra.usage.get(s.id) ?? 0,
    }));
    const aiTokensMonth = students.reduce((n, s) => n + s.aiTokensMonth, 0);
    const price = deps.config.AI_PRICE_PER_MILLION_TOKENS_USD;
    // Código de desconto e e-mails avulsos: só o owner vê.
    const ownerExtra =
      actor.role === 'owner'
        ? await deps.db.system(async (c) => {
            const codes = await c.query<{ school_id: string; code: string; percent: number }>(
              'select school_id, code, percent from private.school_discount_codes',
            );
            const emails = await c.query<{ school_id: string; email: string }>(
              'select school_id, email from public.school_allowed_emails order by email',
            );
            const byschool = new Map<string, string[]>();
            for (const e of emails.rows)
              byschool.set(e.school_id, [...(byschool.get(e.school_id) ?? []), e.email]);
            return { codes: new Map(codes.rows.map((r) => [r.school_id, r])), emails: byschool };
          })
        : null;
    res.json({
      viewer: actor.role,
      schools: data.schools.map((s) => ({
        id: s.id,
        name: s.name,
        emailDomain: s.email_domain,
        students: s.students,
        ...(ownerExtra && {
          allowedEmails: ownerExtra.emails.get(s.id) ?? [],
          discount: ownerExtra.codes.has(s.id)
            ? {
                code: ownerExtra.codes.get(s.id)!.code,
                percent: ownerExtra.codes.get(s.id)!.percent,
              }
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

  /** Owner libera mais e-mails avulsos para uma escola existente. */
  r.post('/schools/:id/emails', requireRole('owner'), async (req, res) => {
    const actor = authOf(req);
    const { id } = parseInput(paramsSchema, req.params);
    const { emails } = parseInput(schoolEmailsAddSchema, req.body);
    await deps.db.system(async (c) => {
      const school = await c.query('select 1 from public.schools where id = $1', [id]);
      if (!school.rowCount) throw new AppError('NOT_FOUND');
      await assertEmailsFree(c, emails, id);
      await insertEmails(c, id, emails);
      await audit(c, {
        actorId: actor.userId,
        action: 'admin.school_emails_added',
        targetType: 'school',
        targetId: id,
        ipHash: req.ipHash,
        metadata: { count: emails.length },
      });
    });
    res.status(204).end();
  });

  /** Owner remove um e-mail avulso (quem já tem conta continua com ela). */
  r.delete('/schools/:id/emails/:email', requireRole('owner'), async (req, res) => {
    const { id, email } = parseInput(z.object({ id: z.uuid(), email: emailSchema }), req.params);
    const n = await deps.db.system(
      async (c) =>
        (
          await c.query(
            'delete from public.school_allowed_emails where school_id = $1 and email = $2',
            [id, email],
          )
        ).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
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
  created_at: Date;
  students: number;
}

interface StudentRow {
  id: string;
  display_name: string | null;
  email: string;
  role: Role;
  school_id: string | null;
  created_at: Date;
  onboarded_at: Date | null;
  disabled_at: Date | null;
  report_cards: number;
  plans: number;
  exams: number;
  avg_score: string | null;
  vocational: number;
}

/** E-mail avulso pertence a uma escola só; quem já tem conta em outra escola também não pode. */
async function assertEmailsFree(c: DbClient, emails: string[], schoolId?: string): Promise<void> {
  if (!emails.length) return;
  const taken = await c.query<{ email: string }>(
    `select email from public.school_allowed_emails
      where email = any($1::text[]) and ($2::uuid is null or school_id <> $2)
     union
     select email from public.users
      where email = any($1::text[]) and school_id is not null and ($2::uuid is null or school_id <> $2)`,
    [emails, schoolId ?? null],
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
