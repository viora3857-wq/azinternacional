import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useMeContext } from '../../app/me-context';
import { ModuleIndex } from '../../components/layout/BrandPanel';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { useReportCards } from '../../lib/academic-queries';
import { ReportCardTable } from '../academic/ReportCardPage';

/**
 * Painel em formato de dossiê: identificação como dados, primeiros passos numerados
 * e a tabela de notas com as colunas que virão, sem números inventados.
 */
export function DashboardPage() {
  const { t } = useTranslation();
  const me = useMeContext();
  const name = me.displayName ?? me.email;

  const meta: { label: string; value: ReactNode }[] = [
    ...(me.school ? [{ label: t('dashboard.school'), value: me.school.name }] : []),
    { label: t('dashboard.role'), value: t(`settings.roles.${me.role}`) },
    {
      label: t('dashboard.email'),
      value: <span className="text-success">{t('dashboard.confirmed')}</span>,
    },
    {
      label: t('dashboard.mfa'),
      value: me.mfaEnabled ? (
        <span className="text-success">{t('dashboard.mfaOn')}</span>
      ) : (
        <span className="text-warning">{t('dashboard.mfaOff')}</span>
      ),
    },
  ];

  const cards = useReportCards();
  const latest = cards.data?.items[0];

  const steps = [
    { text: t('dashboard.stepEmail'), done: true },
    { text: t('dashboard.stepTerms'), done: true },
    {
      text: t('dashboard.stepReportCard'),
      done: !!latest,
      link: latest ? undefined : { to: '/report-card', label: t('dashboard.stepReportCardAction') },
    },
    {
      text: t('dashboard.stepMfa'),
      done: me.mfaEnabled,
      link: me.mfaEnabled
        ? undefined
        : { to: '/settings#security', label: t('dashboard.stepMfaAction') },
    },
  ];

  const cols = ['colT1', 'colT2', 'colT3', 'colAverage'] as const;

  return (
    <>
      <div className="border-b-2 border-ink pb-6">
        <PageTitle text={name} label={t('dashboard.recordLabel')} />
        <dl className="-mt-2 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {meta.map((m) => (
            <div key={m.label} className="border-l border-line pl-3">
              <dt className="az-label">{m.label}</dt>
              <dd className="mt-1 text-[0.95rem]">{m.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="steps-title">
          <h2 id="steps-title" className="mb-3 text-[1.375rem]">
            {t('dashboard.stepsTitle')}
          </h2>
          <ol className="m-0 list-none p-0">
            {steps.map((s, i) => (
              <li
                key={s.text}
                className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-start gap-3 border-t border-line py-4"
              >
                <span className="az-num pt-0.5 text-xs text-ink-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="flex flex-col gap-1">
                  {s.text}
                  {s.link && (
                    <Link to={s.link.to} className="az-link w-fit">
                      {s.link.label}
                    </Link>
                  )}
                </span>
                <Tag tone={s.done ? 'success' : 'warning'}>
                  {s.done ? t('dashboard.done') : t('dashboard.pending')}
                </Tag>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="progress-title">
          <h2 id="progress-title" className="mb-3 text-[1.375rem]">
            {t('dashboard.progressTitle')}
          </h2>
          {cards.isPending && <Skeleton className="h-32 w-full" />}
          {cards.error && <ErrorState error={cards.error} onRetry={() => void cards.refetch()} />}
          {latest && (
            <>
              <p className="az-label mb-2">{t('dashboard.latest', { label: latest.label })}</p>
              <ReportCardTable card={latest} />
            </>
          )}
          {cards.data && !latest && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="az-label border-b border-line-strong px-2 py-2 text-left">
                      {t('dashboard.colSubject')}
                    </th>
                    {cols.map((c) => (
                      <th
                        key={c}
                        className="az-label border-b border-line-strong px-2 py-2 text-right whitespace-nowrap"
                      >
                        {t(`dashboard.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={5} className="border-b border-line px-2 py-6 text-ink-muted">
                      {t('dashboard.progressEmpty')}{' '}
                      <Link to="/report-card" className="az-link">
                        {t('dashboard.stepReportCardAction')}
                      </Link>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="modules-title" className="mt-12">
        <h2 id="modules-title" className="mb-3 text-[1.375rem]">
          {t('modules.title')}
        </h2>
        <ModuleIndex tone="page" />
      </section>
    </>
  );
}
