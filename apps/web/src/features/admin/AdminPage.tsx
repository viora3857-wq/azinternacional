import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, Plus, ShieldCheck } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { useMeContext } from '../../app/me-context';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

interface Overview {
  viewer: 'admin' | 'owner';
  schools: { id: string; name: string; emailDomain: string; students: number }[];
  students: {
    id: string;
    name: string | null;
    email: string;
    role: 'student' | 'admin';
    schoolId: string | null;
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

function NewSchool() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const create = useMutation({
    mutationFn: () => api('/admin/schools', { body: { name, emailDomain: domain } }),
    onSuccess: async () => {
      setName('');
      setDomain('');
      await qc.invalidateQueries({ queryKey: ['admin'] });
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <TextField
          label={t('admin.schoolName')}
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label={t('admin.schoolDomain')}
          hint={t('admin.schoolDomainHint')}
          value={domain}
          maxLength={120}
          onChange={(e) => setDomain(e.target.value)}
        />
        <Button
          type="submit"
          loading={create.isPending}
          icon={<Plus className="size-4" aria-hidden />}
        >
          {t('admin.addSchool')}
        </Button>
      </div>
      {create.error && (
        <Alert tone="danger">
          <ErrorMessage error={create.error} />
        </Alert>
      )}
      {create.isSuccess && <Alert tone="success">{t('admin.schoolCreated')}</Alert>}
    </form>
  );
}

function StudentActions({
  student,
  viewer,
}: {
  student: Overview['students'][number];
  viewer: Overview['viewer'];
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
    <div className="flex flex-wrap gap-2">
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
  const [filter, setFilter] = useState('');
  const isStaff = me.role === 'admin' || me.role === 'owner';
  const overview = useQuery({
    queryKey: ['admin', schoolId],
    enabled: isStaff,
    queryFn: () =>
      api<Overview>(
        `/admin/overview${schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : ''}`,
      ),
  });
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = overview.data?.students ?? [];
    return f ? list.filter((s) => `${s.name ?? ''} ${s.email}`.toLowerCase().includes(f)) : list;
  }, [overview.data, filter]);

  if (!isStaff) return <Navigate to="/dashboard" replace />;
  const d = overview.data;
  const schoolName = new Map(d?.schools.map((s) => [s.id, s.name]));

  return (
    <>
      <PageTitle text={t('admin.title')} subtitle={t('admin.subtitle')} />
      {overview.isPending && <Skeleton className="h-64 w-full" />}
      {overview.error && (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      )}
      {d && (
        <div className="flex flex-col gap-8">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [t('admin.totalStudents'), num(d.totals.students)],
              [t('admin.active7d'), num(d.totals.active7d)],
              [t('admin.aiTokens'), num(d.totals.aiTokensMonth)],
              [
                t('admin.aiCost'),
                d.totals.aiCostMonthUsd === null
                  ? t('admin.aiCostUnset')
                  : usd(d.totals.aiCostMonthUsd),
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex flex-col gap-1 rounded-[var(--radius-ctl)] border border-line bg-surface p-4"
              >
                <dt className="az-label">{k}</dt>
                <dd className="text-xl font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-ink-muted">
            {t('admin.limitNote', { limit: num(d.totals.monthlyLimitPerStudent) })}
          </p>

          {d.viewer === 'owner' && (
            <section aria-labelledby="admin-schools" className="flex flex-col gap-4">
              <h2 id="admin-schools" className="text-[1.375rem]">
                {t('admin.schools')}
              </h2>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
                {d.schools.map((s) => (
                  <li key={s.id}>
                    <span className="font-semibold">{s.name}</span>{' '}
                    {t('admin.schoolLine', { domain: s.emailDomain, count: s.students })}
                  </li>
                ))}
              </ul>
              <NewSchool />
            </section>
          )}

          <section aria-labelledby="admin-students" className="flex flex-col gap-4">
            <h2 id="admin-students" className="text-[1.375rem]">
              {t('admin.students')}
            </h2>
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                className="min-w-0 flex-1"
                label={t('admin.search')}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              {d.viewer === 'owner' && (
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {t('admin.school')}
                  <select
                    value={schoolId}
                    onChange={(e) => setSchoolId(e.target.value)}
                    className="min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 text-base font-normal"
                  >
                    <option value={ALL}>{t('admin.allSchools')}</option>
                    {d.schools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <p className="text-sm text-ink-muted">{t('admin.privacyNote')}</p>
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
                      {s.role === 'admin' && <Tag tone="primary">{t('admin.roleAdmin')}</Tag>}
                      {!s.active && <Tag tone="warning">{t('admin.pending')}</Tag>}
                      {d.viewer === 'owner' && s.schoolId && (
                        <Tag>{schoolName.get(s.schoolId) ?? '—'}</Tag>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
                      {[
                        [
                          t('admin.lastSeen'),
                          s.lastSeenAt ? formatDate(s.lastSeenAt) : t('admin.never'),
                        ],
                        [t('admin.reportCards'), num(s.reportCards)],
                        [t('admin.plans'), num(s.plans)],
                        [
                          t('admin.exams'),
                          s.avgExamScore === null
                            ? num(s.exams)
                            : t('admin.examsAvg', { n: num(s.exams), avg: num(s.avgExamScore) }),
                        ],
                        [t('admin.vocational'), num(s.vocational)],
                        [
                          t('admin.aiUse'),
                          `${num(Math.round((s.aiTokensMonth / d.totals.monthlyLimitPerStudent) * 100))}%`,
                        ],
                      ].map(([k, v]) => (
                        <div key={k} className="flex gap-1.5">
                          <dt className="text-ink-muted">{k}:</dt>
                          <dd className="font-semibold">{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <StudentActions student={s} viewer={d.viewer} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
