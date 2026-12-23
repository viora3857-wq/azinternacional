import { planProgress, taskKey } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useMeContext } from '../../app/me-context';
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
import { GradesChart } from './GradesChart';

const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);
const action =
  'inline-flex min-h-11 w-fit shrink-0 items-center rounded-[var(--radius-ctl)] border px-4 py-2 text-[0.95rem] font-semibold transition-colors duration-150';
const primaryAction = `${action} border-transparent bg-primary text-on-primary hover:bg-primary-hover`;
const secondaryAction = `${action} border-line-strong bg-surface text-ink hover:bg-surface-2`;
const row = 'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between';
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
  // A de menor média, a mesma que abre o gráfico; se todas vão bem, não sugere nada.
  const weak = cards.data?.items[0]?.analysis.subjects
    .filter((s) => s.average !== null && s.strength !== 'strong')
    .sort((x, y) => x.average! - y.average!)[0];

  const items: { key: string; body: ReactNode }[] = [];
  if (plan && plan.status === 'ready') {
    const p = planProgress(plan.plan, plan.done);
    items.push({
      key: 'plan',
      body:
        nextTasks.length > 0 ? (
          <div className="flex flex-col gap-3">
            <div className={row}>
              <span className="text-ink-muted">
                {t('dashboard.today.planNext', { percent: p.percent })}
              </span>
              <Link to="/study" className="az-link w-fit shrink-0">
                {t('dashboard.today.openPlan')}
              </Link>
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {nextTasks.map((x, i) => (
                <li
                  key={x.key}
                  className={`${row} rounded-[var(--radius-ctl)] border border-line bg-bg px-4 py-3`}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="text-lg font-semibold">{x.task.topic}</span>
                    <span className="text-sm text-ink-muted">{x.task.subject}</span>
                  </span>
                  <Link
                    to={examLink(x.task.subject, x.task.topic)}
                    className={i === 0 ? primaryAction : secondaryAction}
                  >
                    {t('dashboard.today.practice')}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <span>{t('dashboard.today.planDone')}</span>
        ),
    });
  } else if (plans.data) {
    items.push({
      key: 'plan',
      body: (
        <div className={row}>
          <span className="text-lg">{t('dashboard.today.noPlan')}</span>
          <Link to="/study" className={primaryAction}>
            {t('dashboard.today.createPlan')}
          </Link>
        </div>
      ),
    });
  }
  if (toAnswer > 0)
    items.push({
      key: 'exams',
      body: (
        <div className={row}>
          <span className="text-lg">{t('dashboard.today.examsToAnswer', { count: toAnswer })}</span>
          <Link to="/exams" className={secondaryAction}>
            {t('dashboard.today.answer')}
          </Link>
        </div>
      ),
    });
  if (weak)
    items.push({
      key: 'weak',
      body: (
        <div className={row}>
          <span className="text-lg">{t('dashboard.today.weak', { subject: weak.name })}</span>
          <Link to={examLink(weak.name)} className={secondaryAction}>
            {t('dashboard.today.makeExam', { subject: weak.name })}
          </Link>
        </div>
      ),
    });

  const loading = plans.isPending || exams.isPending || cards.isPending;
  return (
    <section
      aria-labelledby="today-title"
      className="rounded-[var(--radius-panel)] border border-line bg-surface p-5 shadow-[inset_0_3px_0_var(--az-primary)] sm:p-6"
    >
      <h2 id="today-title" className="mb-4 text-[1.75rem]">
        {t('dashboard.today.title')}
      </h2>
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : items.length === 0 ? (
        <p className="text-ink-muted">{t('dashboard.today.empty')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((i) => (
            <li key={i.key} className="border-t border-line py-4 first:border-t-0 first:pt-0">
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

/** Painel: primeiro o que fazer hoje, depois as notas e o que falta configurar. */
export function DashboardPage() {
  const { t } = useTranslation();
  const me = useMeContext();
  const name = me.displayName ?? me.email;
  const about = [me.school?.name, t(`settings.roles.${me.role}`)].filter(Boolean).join(' · ');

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

  const pending = steps.some((s) => !s.done);

  return (
    <>
      <PageTitle text={t('dashboard.greeting', { name })} subtitle={about} />

      {me.role === 'student' && <Today />}

      <div
        className={`mt-10 grid gap-12 ${pending ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : ''}`}
      >
        <section aria-labelledby="progress-title">
          <h2 id="progress-title" className="mb-3 text-[1.375rem]">
            {t('dashboard.progressTitle')}
          </h2>
          {cards.isPending && <Skeleton className="h-32 w-full" />}
          {cards.error && <ErrorState error={cards.error} onRetry={() => void cards.refetch()} />}
          {latest && (
            <>
              <p className="az-label mb-2">{t('dashboard.latest', { label: latest.label })}</p>
              <GradesChart card={latest} />
              <details className="mt-4">
                <summary className="w-fit cursor-pointer font-semibold">
                  {t('dashboard.showTable')}
                </summary>
                <div className="mt-3">
                  <ReportCardTable card={latest} />
                </div>
              </details>
            </>
          )}
          {cards.data && !latest && (
            <div className="flex flex-col gap-4 rounded-[var(--radius-panel)] border border-dashed border-line-strong p-5">
              <p className="text-ink-muted">{t('dashboard.progressEmpty')}</p>
              <Link to="/report-card" className={secondaryAction}>
                {t('dashboard.stepReportCardAction')}
              </Link>
            </div>
          )}
        </section>

        {pending && (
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
        )}
      </div>
    </>
  );
}
