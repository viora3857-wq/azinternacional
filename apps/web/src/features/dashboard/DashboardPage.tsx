import { planProgress, taskKey } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useMeContext } from '../../app/me-context';
import { ModuleIndex } from '../../components/layout/BrandPanel';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { currentLocale } from '../../i18n';
import { useReportCards } from '../../lib/academic-queries';
import { api } from '../../lib/api';
import { useExams } from '../../lib/exam-queries';
import { useStudyPlans } from '../../lib/study-queries';
import { ReportCardTable } from '../academic/ReportCardPage';

const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);
const examLink = (subject: string, topic = '') =>
  `/exams?${new URLSearchParams({ subject, ...(topic ? { topic } : {}) }).toString()}`;

/** "O que fazer hoje": junta plano, provas pendentes, matéria mais fraca e cota de IA. */
function Today() {
  const { t } = useTranslation();
  const plans = useStudyPlans();
  const exams = useExams();
  const cards = useReportCards();
  const usage = useQuery({
    queryKey: ['ai-usage'],
    queryFn: () =>
      api<{ today: number; dailyLimit: number; month: number; monthlyLimit: number }>('/ai/usage'),
  });

  const plan = plans.data?.items.find((p) => p.status === 'ready');
  const nextTasks = (() => {
    if (!plan || plan.status !== 'ready') return [];
    const done = new Set(plan.done);
    for (const w of plan.plan.weeks) {
      const open = w.tasks
        .map((task, i) => ({ task, key: taskKey(w.week, i), week: w.week }))
        .filter((x) => !done.has(x.key));
      if (open.length) return open.slice(0, 3);
    }
    return [];
  })();
  const toAnswer = exams.data?.items.filter((e) => e.status === 'ready').length ?? 0;
  const weak =
    cards.data?.items[0]?.analysis.subjects.find((s) => s.strength === 'weak') ??
    cards.data?.items[0]?.analysis.subjects.find((s) => s.strength === 'medium');

  const items: { key: string; body: ReactNode }[] = [];
  if (plan && plan.status === 'ready') {
    const p = planProgress(plan.plan, plan.done);
    items.push({
      key: 'plan',
      body:
        nextTasks.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <span>{t('dashboard.today.planNext', { percent: p.percent })}</span>
            <ul className="list-disc pl-5 text-sm">
              {nextTasks.map((x) => (
                <li key={x.key}>
                  {x.task.subject}: {x.task.topic}{' '}
                  <Link to={examLink(x.task.subject, x.task.topic)} className="az-link">
                    {t('dashboard.today.practice')}
                  </Link>
                </li>
              ))}
            </ul>
            <Link to="/study" className="az-link w-fit">
              {t('dashboard.today.openPlan')}
            </Link>
          </div>
        ) : (
          <span>{t('dashboard.today.planDone')}</span>
        ),
    });
  } else if (plans.data) {
    items.push({
      key: 'plan',
      body: (
        <span>
          {t('dashboard.today.noPlan')}{' '}
          <Link to="/study" className="az-link">
            {t('dashboard.today.createPlan')}
          </Link>
        </span>
      ),
    });
  }
  if (toAnswer > 0)
    items.push({
      key: 'exams',
      body: (
        <span>
          {t('dashboard.today.examsToAnswer', { count: toAnswer })}{' '}
          <Link to="/exams" className="az-link">
            {t('dashboard.today.answer')}
          </Link>
        </span>
      ),
    });
  if (weak)
    items.push({
      key: 'weak',
      body: (
        <span>
          {t('dashboard.today.weak', { subject: weak.name })}{' '}
          <Link to={examLink(weak.name)} className="az-link">
            {t('dashboard.today.makeExam')}
          </Link>
        </span>
      ),
    });

  const loading = plans.isPending || exams.isPending || cards.isPending;
  return (
    <section aria-labelledby="today-title" className="mt-10">
      <h2 id="today-title" className="mb-3 text-[1.375rem]">
        {t('dashboard.today.title')}
      </h2>
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : items.length === 0 ? (
        <p className="text-ink-muted">{t('dashboard.today.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((i) => (
            <li key={i.key} className="border-t border-line py-3">
              {i.body}
            </li>
          ))}
        </ul>
      )}
      {usage.data && (
        <p className="mt-3 text-sm text-ink-muted">
          {t('dashboard.today.aiUsage', {
            day: num(Math.min(100, Math.round((usage.data.today / usage.data.dailyLimit) * 100))),
            month: num(
              Math.min(100, Math.round((usage.data.month / usage.data.monthlyLimit) * 100)),
            ),
          })}
        </p>
      )}
    </section>
  );
}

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

      {me.role === 'student' && <Today />}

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
