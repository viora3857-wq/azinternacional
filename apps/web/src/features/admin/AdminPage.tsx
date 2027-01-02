import { isStaff, schoolCreateSchema, splitEmails, type SchoolCreate } from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Download, FileText, LogOut, Plus, ShieldCheck } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { useMeContext } from '../../app/me-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { downloadWorkbook } from '../../lib/spreadsheet';
import { ClassEditor, RosterManager, SubjectsPanel, VerificationsPanel } from './SchoolTools';
import { InactiveStudents } from './InactiveStudents';
import { LogoEditor } from './LogoEditor';
import { TeacherEditor } from './TeacherEditor';
import { DemoPanel } from './DemoPanel';
import { useSubjects, type SubjectsData } from './useSubjects';

interface Overview {
  viewer: 'teacher' | 'admin' | 'owner';
  schools: {
    id: string;
    name: string;
    emailDomain: string | null;
    isDemo: boolean;
    logo: string | null;
    students: number;
    allowedEmails: string[];
    discount?: { code: string; percent: number } | null;
  }[];
  students: {
    id: string;
    name: string | null;
    email: string;
    role: 'student' | 'teacher' | 'admin';
    schoolId: string | null;
    className: string | null;
    teaches: string[];
    createdAt: string;
    active: boolean;
    lastSeenAt: string | null;
    reportCards: number;
    plans: number;
    exams: number;
    avgExamScore: number | null;
    vocational: number;
    aiTokensMonth: number;
  }[];
  totals: {
    students: number;
    active7d: number;
    aiTokensMonth: number;
    aiCostMonthUsd: number | null;
    monthlyLimitPerStudent: number;
  };
}

const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);
const ALL = '';
const USD_FORMAT = { style: 'currency', currency: 'USD' } as const;
const usd = (n: number) => new Intl.NumberFormat(currentLocale(), USD_FORMAT).format(n);

/** Seção recolhível; o estado (aberta/fechada) fica salvo neste navegador. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const key = `lofy.admin.section.${id}`;
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(key) !== 'closed';
    } catch {
      return true;
    }
  });
  return (
    <details
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        setOpen(next);
        try {
          localStorage.setItem(key, next ? 'open' : 'closed');
        } catch {
          /* sem armazenamento: só não lembra */
        }
      }}
      className="group rounded-[var(--radius-ctl)] border border-line bg-surface"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <h2 className="m-0 text-[1.25rem]">{title}</h2>
        <span className="flex items-center gap-1 text-sm text-ink-muted">
          {open ? t('admin.hide') : t('admin.show')}
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-line px-4 py-4">{children}</div>
    </details>
  );
}

function errorFields(error: unknown): string[] {
  return error instanceof ApiError ? error.fields : [];
}

type Tone = 'good' | 'warn' | 'bad';
const TEXT: Record<Tone, string> = {
  good: 'text-success',
  warn: 'text-warning',
  bad: 'text-danger',
};
const FILL: Record<Tone, string> = { good: 'bg-success', warn: 'bg-warning', bad: 'bg-danger' };
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
/** Uso do limite: quanto menor, melhor. */
const usageTone = (p: number): Tone => (p < 50 ? 'good' : p < 80 ? 'warn' : 'bad');
const activeTone = (p: number): Tone => (p >= 50 ? 'good' : p >= 20 ? 'warn' : 'bad');
const scoreTone = (n: number): Tone => (n >= 7 ? 'good' : n >= 5 ? 'warn' : 'bad');
const seenTone = (iso: string | null): Tone => {
  const days = iso ? (Date.now() - Date.parse(iso)) / 86_400_000 : Infinity;
  return days <= 7 ? 'good' : days <= 30 ? 'warn' : 'bad';
};

interface Stat {
  label: string;
  value: string;
  /** Só na visão do owner: cor e explicação do número, com barra proporcional. */
  tone?: Tone;
  note?: string;
  percent?: number;
}

const MASK = '••••-••••••••';
const EMAILS_PLACEHOLDER = 'aluno1@gmail.com\naluno2@hotmail.com';

function NewSchool() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [emails, setEmails] = useState('');
  const [percent, setPercent] = useState('10');
  const [local, setLocal] = useState<string[]>([]);
  const emailsId = useId();
  const create = useMutation({
    mutationFn: (body: SchoolCreate) =>
      api<{ discountCode: string; discountPercent: number }>('/admin/schools', { body }),
    onSuccess: async () => {
      setName('');
      setDomain('');
      setEmails('');
      setPercent('10');
      await qc.invalidateQueries({ queryKey: ['admin'] });
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = schoolCreateSchema.safeParse({
      name,
      emailDomain: domain,
      emails: splitEmails(emails),
      discountPercent: Number(percent),
    });
    if (!parsed.success) {
      setLocal(parsed.error.issues.map((i) => `${String(i.path[0])}:${i.message}`));
      return;
    }
    setLocal([]);
    create.mutate({
      name,
      emailDomain: domain,
      emails: splitEmails(emails),
      discountPercent: Number(percent),
    });
  }
  const server = errorFields(create.error);
  const has = (f: string) => local.some((x) => x.startsWith(`${f}:`)) || server.includes(f);
  const domainError = local.includes('emailDomain:public_domain')
    ? t('admin.errPublicDomain')
    : local.includes('emailDomain:domain_or_emails')
      ? t('admin.errDomainOrEmails')
      : server.includes('emailDomain')
        ? t('admin.errDomainTaken')
        : has('emailDomain')
          ? t('admin.errDomain')
          : undefined;
  const emailsError = server.includes('emails')
    ? t('admin.errEmailsTaken')
    : has('emails')
      ? t('admin.errEmails')
      : undefined;
  const handled = !!domainError || !!emailsError || has('name') || has('discountPercent');
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h3 className="m-0 text-lg">{t('admin.addSchool')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t('admin.schoolName')}
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          error={has('name') ? t('admin.errName') : undefined}
        />
        <TextField
          label={t('admin.schoolDomain')}
          hint={t('admin.schoolDomainHint')}
          value={domain}
          maxLength={200}
          onChange={(e) => setDomain(e.target.value)}
          error={domainError}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={emailsId} className="text-sm font-semibold">
          {t('admin.schoolEmails')}
        </label>
        <p id={`${emailsId}-hint`} className="text-sm text-ink-muted">
          {t('admin.schoolEmailsHint')}
        </p>
        <textarea
          id={emailsId}
          rows={4}
          value={emails}
          placeholder={EMAILS_PLACEHOLDER}
          onChange={(e) => setEmails(e.target.value)}
          aria-describedby={`${emailsId}-hint`}
          aria-invalid={emailsError ? true : undefined}
          className={`rounded-[var(--radius-ctl)] border bg-surface px-3 py-2 text-base text-ink ${emailsError ? 'border-danger' : 'border-line-strong hover:border-ink-muted'}`}
        />
        {emailsError && <p className="text-sm font-semibold text-danger">{emailsError}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-[12rem_auto] sm:items-end">
        <TextField
          label={t('admin.discount')}
          type="number"
          inputMode="numeric"
          min={1}
          max={100}
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
          error={has('discountPercent') ? t('admin.errDiscount') : undefined}
        />
        <Button
          type="submit"
          className="w-fit"
          loading={create.isPending}
          icon={<Plus className="size-4" aria-hidden />}
        >
          {t('admin.addSchool')}
        </Button>
      </div>
      <p className="text-sm text-ink-muted">{t('admin.discountNote')}</p>
      {create.error && !handled && (
        <Alert tone="danger">
          <ErrorMessage error={create.error} />
        </Alert>
      )}
      {create.data && (
        <Alert tone="success">
          {t('admin.schoolCreatedCode', {
            code: create.data.discountCode,
            percent: create.data.discountPercent,
          })}
        </Alert>
      )}
    </form>
  );
}

function SchoolCard({ school }: { school: Overview['schools'][number] }) {
  const { t } = useTranslation();
  const [showCode, setShowCode] = useState(false);
  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line bg-surface-2 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold">{school.name}</span>
        <span className="text-sm text-ink-muted">
          {school.emailDomain
            ? t('admin.schoolLine', { domain: school.emailDomain, count: school.students })
            : t('admin.schoolLineNoDomain', { count: school.students })}
        </span>
      </div>
      {school.discount && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-ink-muted">{t('admin.discountCode')}</span>
          <code className="rounded border border-line-strong px-2 py-0.5 font-mono text-primary">
            {showCode ? school.discount.code : MASK}
          </code>
          <span>{t('admin.discountPercent', { percent: school.discount.percent })}</span>
          <Button variant="ghost" onClick={() => setShowCode((v) => !v)}>
            {showCode ? t('admin.hideCode') : t('admin.showCode')}
          </Button>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">{t('school.logo.title')}</summary>
        <div className="mt-3 flex flex-col gap-3">
          <LogoEditor school={school} />
        </div>
      </details>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">{t('school.access')}</summary>
        <div className="mt-3">
          <RosterManager schoolId={school.id} emails={school.allowedEmails} />
        </div>
      </details>
    </li>
  );
}

function StudentActions({
  student,
  viewer,
  classes,
}: {
  student: Overview['students'][number];
  viewer: Overview['viewer'];
  classes: string[];
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const shutdown = useMutation({
    mutationFn: () => api(`/admin/users/${student.id}/shutdown`, { body: {} }),
  });
  const role = useMutation({
    mutationFn: (r: 'student' | 'admin') =>
      api(`/admin/users/${student.id}/role`, { method: 'PATCH', body: { role: r } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  const who = student.name ?? student.email;
  return (
    <div className="flex flex-wrap items-end gap-2">
      {student.role === 'student' && (
        <ClassEditor userId={student.id} who={who} className={student.className} />
      )}
      {student.role !== 'admin' && (
        <TeacherEditor
          userId={student.id}
          who={who}
          teaches={student.teaches}
          isTeacher={student.role === 'teacher'}
          classes={classes}
        />
      )}
      <Button
        variant="ghost"
        loading={shutdown.isPending}
        onClick={() => shutdown.mutate()}
        icon={<LogOut className="size-4" aria-hidden />}
        aria-label={shutdown.isSuccess ? undefined : t('admin.shutdownAria', { name: who })}
      >
        {shutdown.isSuccess ? t('admin.shutdownDone') : t('admin.shutdown')}
      </Button>
      {viewer === 'owner' && (
        <Button
          variant="ghost"
          loading={role.isPending}
          onClick={() => role.mutate(student.role === 'admin' ? 'student' : 'admin')}
          icon={<ShieldCheck className="size-4" aria-hidden />}
          aria-label={
            student.role === 'admin'
              ? t('admin.demoteAria', { name: who })
              : t('admin.promoteAria', { name: who })
          }
        >
          {student.role === 'admin' ? t('admin.demote') : t('admin.promote')}
        </Button>
      )}
      {(shutdown.error || role.error) && (
        <span className="text-sm text-danger">
          <ErrorMessage error={shutdown.error ?? role.error} />
        </span>
      )}
    </div>
  );
}

export function AdminPage() {
  const { t } = useTranslation();
  const me = useMeContext();
  const [schoolId, setSchoolId] = useState(ALL);
  const [classFilter, setClassFilter] = useState(ALL);
  const [filter, setFilter] = useState('');
  const staff = isStaff(me.role);
  const overview = useQuery({
    queryKey: ['admin', schoolId],
    enabled: staff,
    queryFn: () =>
      api<Overview>(
        `/admin/overview${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`,
      ),
  });
  const subjects = useSubjects(schoolId, classFilter, staff);
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (overview.data?.students ?? []).filter(
      (s) =>
        (!classFilter || s.className === classFilter || s.teaches.includes(classFilter)) &&
        (!f || `${s.name ?? ''} ${s.email}`.toLowerCase().includes(f)),
    );
  }, [overview.data, filter, classFilter]);
  const classes = useMemo(
    () =>
      [
        ...new Set(
          (overview.data?.students ?? []).flatMap((s) => [
            ...s.teaches,
            ...(s.className ? [s.className] : []),
          ]),
        ),
      ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [overview.data],
  );
  const download = useMutation({
    mutationFn: (input: { overview: Overview; subjects: SubjectsData }) =>
      exportStudents(input.overview, input.subjects),
  });

  if (!staff) return <Navigate to="/dashboard" replace />;
  const d = overview.data;
  const realSchools = d?.schools.filter((s) => !s.isDemo) ?? [];
  const schoolName = new Map(d?.schools.map((s) => [s.id, s.name]));

  /** Números do resumo. Tokens, custo e cores são só do owner; a escola vê atividade. */
  function stats(o: Overview): Stat[] {
    const students = { label: t('admin.totalStudents'), value: num(o.totals.students) };
    const active: Stat = { label: t('admin.active7d'), value: num(o.totals.active7d) };
    if (o.viewer !== 'owner') {
      return [
        students,
        active,
        { label: t('admin.plans'), value: num(o.students.reduce((n, s) => n + s.plans, 0)) },
        { label: t('admin.exams'), value: num(o.students.reduce((n, s) => n + s.exams, 0)) },
      ];
    }
    // Ativos inclui a equipe; a proporção usa as mesmas pessoas.
    const activePct = pct(o.totals.active7d, o.students.length);
    const usedPct = pct(
      o.totals.aiTokensMonth,
      o.students.length * o.totals.monthlyLimitPerStudent,
    );
    const cost = o.totals.aiCostMonthUsd;
    const usage = {
      tone: usageTone(usedPct),
      note: t('admin.ofLimit', { n: num(usedPct) }),
      percent: usedPct,
    };
    return [
      students,
      o.students.length > 0
        ? {
            ...active,
            tone: activeTone(activePct),
            note: t('admin.ofStudents', { n: num(activePct) }),
            percent: activePct,
          }
        : active,
      { label: t('admin.aiTokens'), value: num(o.totals.aiTokensMonth), ...usage },
      cost === null
        ? { label: t('admin.aiCost'), value: t('admin.aiCostUnset') }
        : { label: t('admin.aiCost'), value: usd(cost), ...usage },
    ];
  }

  /** Baixa o que está na tela (com os filtros), mais uma aba com as matérias. */
  async function exportStudents(o: Overview, subj: SubjectsData) {
    const date = (iso: string | null) => (iso ? formatDate(iso) : t('admin.never'));
    const isOwner = o.viewer === 'owner';
    await downloadWorkbook(`lofy-${new Date().toISOString().slice(0, 10)}.xlsx`, [
      {
        name: t('admin.students'),
        header: [
          t('school.sheet.name'),
          t('school.sheet.email'),
          t('school.className'),
          ...(isOwner ? [t('admin.school')] : []),
          t('school.sheet.status'),
          t('admin.lastSeen'),
          t('admin.reportCards'),
          t('admin.plans'),
          t('admin.exams'),
          t('school.sheet.average'),
          t('admin.vocational'),
          t('school.sheet.aiUse'),
        ],
        rows: rows.map((s) => [
          s.name,
          s.email,
          s.className,
          ...(isOwner ? [(s.schoolId && schoolName.get(s.schoolId)) || null] : []),
          s.active ? t('school.sheet.active') : t('admin.pending'),
          date(s.lastSeenAt),
          s.reportCards,
          s.plans,
          s.exams,
          s.avgExamScore,
          s.vocational,
          pct(s.aiTokensMonth, o.totals.monthlyLimitPerStudent),
        ]),
        widths: [26, 34, 12, ...(isOwner ? [24] : []), 20, 24, 10, 10, 10, 16, 12, 18],
      },
      {
        name: t('school.subjects.title'),
        header: [
          t('school.sheet.subject'),
          t('school.sheet.average'),
          t('admin.totalStudents'),
          t('school.sheet.weak'),
        ],
        rows: subj.items.map((x) => [x.subject, x.average, x.students, x.weak]),
        widths: [28, 16, 12, 22],
      },
    ]);
  }

  const owner = d?.viewer === 'owner' || me.role === 'owner';

  return (
    <>
      <PageTitle
        text={
          owner
            ? t('admin.ownerTitle')
            : me.role === 'teacher'
              ? t('admin.teacherTitle')
              : t('admin.title')
        }
        subtitle={t('admin.subtitle')}
      />
      {overview.isPending && <Skeleton className="h-64 w-full" />}
      {overview.error && (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      )}
      {d && (
        <div className="flex flex-col gap-4">
          <Link
            to={schoolId ? `/admin/report?schoolId=${schoolId}` : '/admin/report'}
            className="inline-flex min-h-11 w-fit items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-4 py-2 text-[0.95rem] font-semibold hover:bg-surface-2"
          >
            <FileText className="size-4" aria-hidden />
            {t('school.report.open')}
          </Link>
          <Section id="summary" title={t('admin.summary')}>
            <dl
              className={`grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-ctl)] border border-line !bg-line sm:grid-cols-4`}
            >
              {stats(d).map((x) => (
                <div key={x.label} className="flex flex-col gap-1 bg-surface p-4">
                  <dt className="az-label">{x.label}</dt>
                  <dd className="flex flex-col gap-2">
                    <span
                      className={`text-2xl font-semibold ${x.tone ? TEXT[x.tone] : 'text-ink'}`}
                    >
                      {x.value}
                    </span>
                    {x.note && <span className="text-sm text-ink-muted">{x.note}</span>}
                    {x.tone && x.percent !== undefined && (
                      <span className="h-1.5 rounded-full bg-surface-2" aria-hidden>
                        <span
                          className={`block h-full rounded-full ${FILL[x.tone]}`}
                          style={{ width: `${Math.min(100, x.percent)}%` }}
                        />
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {d.viewer === 'owner' && (
              <p className="text-sm text-ink-muted">
                {t('admin.legend')}{' '}
                {t('admin.limitNote', { limit: num(d.totals.monthlyLimitPerStudent) })}
              </p>
            )}
          </Section>

          {d.viewer === 'owner' && (
            <Section id="schools" title={t('admin.schools')}>
              {realSchools.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {realSchools.map((s) => (
                    <SchoolCard key={s.id} school={s} />
                  ))}
                </ul>
              )}
              <NewSchool />
            </Section>
          )}

          {d.viewer === 'owner' && (
            <Section id="demo" title={t('demo.title')}>
              <DemoPanel exists={d.schools.some((s) => s.isDemo)} />
            </Section>
          )}

          {d.viewer === 'admin' && d.schools[0] && (
            <Section id="access" title={t('school.access')}>
              <RosterManager
                schoolId={d.schools[0].id}
                emails={d.schools[0].allowedEmails}
                demo={d.schools[0].isDemo}
              />
            </Section>
          )}

          {d.viewer === 'admin' && d.schools[0] && (
            <Section id="logo" title={t('school.logo.title')}>
              <LogoEditor school={d.schools[0]} />
            </Section>
          )}

          {d.viewer !== 'teacher' && (
            <Section id="verify" title={t('school.verify.title')}>
              <VerificationsPanel />
            </Section>
          )}

          {(classes.length > 0 || d.viewer === 'owner') && (
            <div className="flex flex-wrap gap-3">
              {d.viewer === 'owner' && (
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {t('admin.school')}
                  <select
                    value={schoolId}
                    onChange={(e) => {
                      setSchoolId(e.target.value);
                      setClassFilter(ALL);
                    }}
                    className="min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 text-base font-normal"
                  >
                    <option value={ALL}>{t('admin.allSchools')}</option>
                    {d.schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.isDemo ? `${s.name} (${t('demo.tag')})` : s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                {t('school.className')}
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 text-base font-normal"
                >
                  <option value={ALL}>{t('school.allClasses')}</option>
                  {classes.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <Section id="subjects" title={t('school.subjects.title')}>
            <SubjectsPanel query={subjects} />
          </Section>

          <Section id="inactive" title={t('school.inactive.title')}>
            <InactiveStudents
              students={rows.filter((s) => s.role === 'student' && s.active)}
              showSchool={d.viewer === 'owner' ? schoolName : null}
            />
          </Section>

          <Section id="students" title={t('admin.students')}>
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                className="min-w-0 flex-1"
                label={t('admin.search')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Button
                variant="secondary"
                disabled={rows.length === 0 || !subjects.data}
                loading={download.isPending}
                onClick={() =>
                  subjects.data && download.mutate({ overview: d, subjects: subjects.data })
                }
                icon={<Download className="size-4" aria-hidden />}
              >
                {t('school.download')}
              </Button>
            </div>
            {download.error && <Alert tone="danger">{t('school.downloadError')}</Alert>}
            <p className="text-sm text-ink-muted">
              {d.viewer === 'teacher' ? t('admin.teacherPrivacy') : t('admin.privacyNote')}
            </p>
            {rows.length === 0 ? (
              <p className="text-ink-muted">{t('admin.none')}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {rows.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line bg-surface p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{s.name ?? '—'}</span>
                      <span className="text-sm text-ink-muted">{s.email}</span>
                      {s.className && <Tag>{s.className}</Tag>}
                      {s.role === 'admin' && <Tag tone="primary">{t('admin.roleAdmin')}</Tag>}
                      {s.role === 'teacher' && <Tag tone="primary">{t('admin.roleTeacher')}</Tag>}
                      {s.teaches.length > 0 && (
                        <span className="text-sm text-ink-muted">
                          {t('school.teacher.teaches', { list: s.teaches.join(', ') })}
                        </span>
                      )}
                      {!s.active && <Tag tone="warning">{t('admin.pending')}</Tag>}
                      {d.viewer === 'owner' && s.schoolId && (
                        <Tag>{schoolName.get(s.schoolId) ?? '—'}</Tag>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                      {(
                        [
                          [
                            t('admin.lastSeen'),
                            s.lastSeenAt ? formatDate(s.lastSeenAt) : t('admin.never'),
                            seenTone(s.lastSeenAt),
                          ],
                          [t('admin.reportCards'), num(s.reportCards)],
                          [t('admin.plans'), num(s.plans)],
                          [
                            t('admin.exams'),
                            s.avgExamScore === null
                              ? num(s.exams)
                              : t('admin.examsAvg', { n: num(s.exams), avg: num(s.avgExamScore) }),
                            s.avgExamScore === null ? undefined : scoreTone(s.avgExamScore),
                          ],
                          [t('admin.vocational'), num(s.vocational)],
                          [
                            t('admin.aiUse'),
                            `${num(pct(s.aiTokensMonth, d.totals.monthlyLimitPerStudent))}%`,
                            usageTone(pct(s.aiTokensMonth, d.totals.monthlyLimitPerStudent)),
                          ],
                        ] as [string, string, Tone?][]
                      ).map(([k, v, tone]) => (
                        <div key={k} className="flex gap-1.5">
                          <dt className="text-ink-muted">{k}:</dt>
                          <dd className={`font-semibold ${owner && tone ? TEXT[tone] : ''}`}>
                            {v}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {d.viewer !== 'teacher' && (
                      <StudentActions student={s} viewer={d.viewer} classes={classes} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </>
  );
}
