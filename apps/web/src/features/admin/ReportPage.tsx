import { INACTIVE_DAYS, isStaff, type SchoolReport } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useMeContext } from '../../app/me-context';
import { Wordmark } from '../../components/Logo';
import { SchoolLogo } from '../../components/SchoolLogo';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/States';
import { currentLocale } from '../../i18n';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);
const monthOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthLabel = (month: string) => {
  const text = new Intl.DateTimeFormat(currentLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-15T12:00:00Z`));
  return text.charAt(0).toUpperCase() + text.slice(1);
};
/** Este mês e os 11 anteriores. */
const lastMonths = () => {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) =>
    monthOf(new Date(now.getFullYear(), now.getMonth() - i, 1)),
  );
};
const fill = (n: number) => (n >= 8 ? 'bg-success' : n >= 6 ? 'bg-warning' : 'bg-danger');
const SELECT =
  'min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 text-base font-normal';

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 print:block print:space-y-3">
      <h2 className="break-after-avoid text-[1.35rem]">{title}</h2>
      {children}
      {note && <p className="text-sm text-ink-muted">{note}</p>}
    </section>
  );
}

/** Relatório mensal para a direção. O PDF sai pela impressão do navegador. */
export function ReportPage() {
  const { t } = useTranslation();
  const me = useMeContext();
  const [params] = useSearchParams();
  const owner = me.role === 'owner';
  const [schoolId, setSchoolId] = useState(
    owner ? (params.get('schoolId') ?? '') : (me.school?.id ?? ''),
  );
  const [months] = useState(lastMonths);
  // Nos primeiros dias o mês atual está quase vazio: abre o mês que acabou de fechar.
  const [month, setMonth] = useState(() => months[new Date().getDate() <= 10 ? 1 : 0]!);
  const schools = useQuery({
    queryKey: ['admin', ''],
    enabled: owner,
    queryFn: () => api<{ schools: { id: string; name: string }[] }>('/admin/overview'),
  });
  const report = useQuery({
    queryKey: ['admin', 'report', schoolId, month],
    enabled: isStaff(me.role) && !!schoolId,
    queryFn: () =>
      api<SchoolReport>(
        `/admin/report?${new URLSearchParams({ month, ...(owner && { schoolId }) }).toString()}`,
      ),
  });
  const r = report.data;
  // O título vira o nome sugerido do arquivo PDF.
  useEffect(() => {
    document.title = r ? `LOFY ${r.school.name} ${r.month}` : `${t('school.report.title')} · LOFY`;
  }, [r, t]);

  if (!isStaff(me.role)) return <Navigate to="/dashboard" replace />;

  const totals: [string, number][] = r
    ? [
        [t('school.report.students'), r.totals.students],
        [t('school.report.used'), r.totals.used],
        [t('school.report.inactive', { days: INACTIVE_DAYS }), r.totals.inactive],
        [t('school.report.exams'), r.totals.exams],
        [t('school.report.plans'), r.totals.plans],
        [t('school.report.essays'), r.totals.essays],
        [t('school.report.reportCards'), r.totals.reportCards],
      ]
    : [];

  return (
    <div className="az-paper min-h-dvh">
      <div className="border-b border-line bg-surface-2 print:hidden">
        <div className="mx-auto flex max-w-4xl flex-wrap items-end gap-3 px-4 py-4 sm:px-8">
          <Link
            to="/admin"
            className="mr-auto inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t('school.report.back')}
          </Link>
          {owner && (
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              {t('admin.school')}
              <select
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                className={SELECT}
              >
                <option value="">—</option>
                {schools.data?.schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t('school.report.month')}
            <select value={month} onChange={(e) => setMonth(e.target.value)} className={SELECT}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={!r}
            onClick={() => window.print()}
            icon={<Printer className="size-4" aria-hidden />}
          >
            {t('school.report.print')}
          </Button>
          <p className="w-full text-sm text-ink-muted">{t('school.report.printHint')}</p>
        </div>
      </div>

      <main
        id="main"
        className="mx-auto flex max-w-4xl flex-col gap-9 px-4 py-10 sm:px-8 print:block print:max-w-none print:space-y-5 print:p-0"
      >
        <header className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-primary pb-5">
          <div>
            <h1 className="text-[2rem] leading-tight">
              {r ? r.school.name : t('school.report.title')}
            </h1>
            {r && (
              <p className="text-ink-muted">
                {t('school.report.title')} · {monthLabel(r.month)}
              </p>
            )}
          </div>
          {r?.school.logo ? (
            <SchoolLogo school={r.school} />
          ) : (
            <Wordmark className="h-5 w-auto text-primary" />
          )}
        </header>

        {!schoolId && <p className="text-ink-muted">{t('school.report.chooseSchool')}</p>}
        {schoolId && report.isPending && <Skeleton className="h-64 w-full" />}
        {report.error && <ErrorState error={report.error} onRetry={() => void report.refetch()} />}
        {r && r.totals.students === 0 && (
          <p className="text-ink-muted">{t('school.report.empty')}</p>
        )}
        {r && r.totals.students > 0 && (
          <>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 print:gap-y-2 print:grid-cols-4">
              {totals.map(([label, value]) => (
                <div
                  key={label}
                  className="flex flex-col-reverse justify-end border-t border-line pt-2"
                >
                  <dt className="text-sm text-ink-muted">{label}</dt>
                  <dd className="az-num text-[1.75rem] font-semibold">{num(value)}</dd>
                </div>
              ))}
            </dl>

            <Block title={t('school.report.classes')} note={t('school.report.averageNote')}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[0.95rem]">
                  <thead>
                    <tr className="border-b border-line-strong">
                      <th scope="col" className="py-2 pr-3">
                        {t('school.className')}
                      </th>
                      {[
                        t('school.report.students'),
                        t('school.report.used'),
                        t('school.report.exams'),
                        t('school.report.average'),
                      ].map((h) => (
                        <th key={h} scope="col" className="py-2 pl-3 text-right">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.classes.map((c) => (
                      <tr
                        key={c.className ?? ''}
                        className="break-inside-avoid border-b border-line"
                      >
                        <th scope="row" className="py-2 pr-3 font-semibold">
                          {c.className ?? t('school.report.noClass')}
                        </th>
                        {[num(c.students), num(c.used), num(c.exams)].map((v, i) => (
                          <td key={i} className="az-num py-2 pl-3 text-right">
                            {v}
                          </td>
                        ))}
                        <td className="az-num py-2 pl-3 text-right">
                          {c.average === null ? '—' : num(c.average)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Block>

            {r.subjects.length > 0 && (
              <Block title={t('school.report.subjects')} note={t('school.report.subjectsNote')}>
                <ul className="m-0 flex list-none flex-col gap-3 p-0 print:block print:space-y-1">
                  {r.subjects.map((s) => (
                    <li key={s.subject} className="break-inside-avoid">
                      <div className="flex items-baseline gap-3">
                        <span className="font-semibold">{s.subject}</span>
                        <span className="text-sm text-ink-muted">
                          {t('school.subjects.line', { weak: num(s.weak), n: num(s.students) })}
                        </span>
                        <span className="az-num ml-auto font-semibold">{num(s.average)}</span>
                      </div>
                      <span className="mt-1 block h-1.5 rounded-full bg-surface-2" aria-hidden>
                        <span
                          className={`block h-full rounded-full ${fill(s.average)}`}
                          style={{ width: `${s.average * 10}%` }}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </Block>
            )}

            <footer className="flex flex-col gap-1 border-t border-line pt-4 text-sm text-ink-muted">
              <p>{t('school.report.inactiveNote')}</p>
              <p>
                {t('school.report.private')}{' '}
                {t('school.report.generated', { date: formatDate(new Date().toISOString()) })}
              </p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
