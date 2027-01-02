import {
  planProgress,
  resourceUrl,
  studyPlanRequestSchema,
  taskKey,
  type ReadyStudyPlan,
  type StudyPlanRecord,
  type StudyTask,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Loader2,
  RotateCcw,
  ExternalLink,
  PlayCircle,
  GraduationCap,
  CalendarRange,
  ClipboardCheck,
  Plus,
  Presentation,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { savedUniversitiesKey, useReportCards } from '../../lib/academic-queries';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { studyPlansKey, useStudyPlans } from '../../lib/study-queries';
import { TopicPanel, type Topic } from './TopicPanel';

const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);

const KIND_TONE = { study: 'primary', review: 'warning', practice: 'success' } as const;

interface Subject {
  name: string;
  priority: boolean;
}

function PlanForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const cards = useReportCards();
  const saved = useQuery({
    queryKey: savedUniversitiesKey,
    queryFn: () =>
      api<{ items: { university: { name: string; course: string } }[] }>('/universities/saved'),
  });
  const goalsId = useId();
  const [semester, setSemester] = useState('');
  const [goal, setGoal] = useState('');
  const [weeklyHours, setWeeklyHours] = useState('8');
  const [weeks, setWeeks] = useState('12');
  const [notes, setNotes] = useState('');
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [newSubject, setNewSubject] = useState('');
  const [invalid, setInvalid] = useState<string[]>([]);

  // Pré-preenche com as matérias do último boletim; médias e fracas viram prioridade.
  const fromCard = useMemo<Subject[]>(
    () =>
      cards.data?.items[0]?.analysis.subjects.map((s) => ({
        name: s.name,
        priority: s.strength === 'weak' || s.strength === 'medium',
      })) ?? [],
    [cards.data],
  );

  const create = useMutation({
    mutationFn: (body: object) => api<StudyPlanRecord>('/study/plans', { body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: studyPlansKey });
      onDone();
    },
  });

  const list = subjects ?? fromCard;
  function addSubject() {
    const name = newSubject.trim();
    if (!name || list.some((s) => s.name.toLowerCase() === name.toLowerCase())) return;
    setSubjects([...list, { name, priority: false }]);
    setNewSubject('');
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const body = {
      semester,
      goal,
      weeklyHours: Number(weeklyHours),
      weeks: Number(weeks),
      subjects: list.map((s) => s.name),
      notes,
    };
    const r = studyPlanRequestSchema.safeParse(body);
    if (!r.success) {
      setInvalid(r.error.issues.map((i) => String(i.path[0])));
      return;
    }
    setInvalid([]);
    create.mutate({
      ...r.data,
      priority: list.filter((s) => s.priority).map((s) => s.name),
      locale: currentLocale(),
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('study.form.semester')}
          hint={t('study.form.semesterHint')}
          value={semester}
          maxLength={60}
          onChange={(e) => setSemester(e.target.value)}
          error={invalid.includes('semester') ? t('study.form.required') : undefined}
        />
        <TextField
          label={
            <>
              {t('study.form.goal')}{' '}
              <span className="font-normal text-ink-muted">({t('common.optional')})</span>
            </>
          }
          hint={t('study.form.goalHint')}
          value={goal}
          maxLength={200}
          list={goalsId}
          onChange={(e) => setGoal(e.target.value)}
        />
        <datalist id={goalsId}>
          {saved.data?.items.map((s) => (
            <option
              key={`${s.university.name}|${s.university.course}`}
              value={`${s.university.course} — ${s.university.name}`}
            />
          ))}
        </datalist>
        <TextField
          label={t('study.form.weeklyHours')}
          hint={t('study.form.weeklyHoursHint')}
          type="number"
          inputMode="numeric"
          min={2}
          max={40}
          value={weeklyHours}
          onChange={(e) => setWeeklyHours(e.target.value)}
          error={
            invalid.includes('weeklyHours') ? t('study.form.range', { min: 2, max: 40 }) : undefined
          }
        />
        <TextField
          label={t('study.form.weeks')}
          hint={t('study.form.weeksHint')}
          type="number"
          inputMode="numeric"
          min={4}
          max={20}
          value={weeks}
          onChange={(e) => setWeeks(e.target.value)}
          error={invalid.includes('weeks') ? t('study.form.range', { min: 4, max: 20 }) : undefined}
        />
      </div>

      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="text-sm font-semibold">{t('study.form.subjects')}</legend>
        <p className="text-sm text-ink-muted">{t('study.form.subjectsHint')}</p>
        {cards.isPending && subjects === null ? (
          <Skeleton className="h-9 w-2/3" />
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {list.map((s) => (
              <li
                key={s.name}
                className={`flex items-center gap-1 rounded-full border py-0.5 pr-1 pl-3 text-sm ${s.priority ? 'border-primary bg-surface-2 font-semibold' : 'border-line-strong'}`}
              >
                {s.name}
                <button
                  type="button"
                  aria-pressed={s.priority}
                  aria-label={t('study.form.priority', { name: s.name })}
                  title={t('study.form.priority', { name: s.name })}
                  onClick={() =>
                    setSubjects(list.map((x) => (x === s ? { ...x, priority: !x.priority } : x)))
                  }
                  className="inline-flex size-8 items-center justify-center rounded-full hover:bg-surface-2"
                >
                  <Star
                    className={`size-4 ${s.priority ? 'fill-current text-primary' : 'text-ink-muted'}`}
                    aria-hidden
                  />
                </button>
                <button
                  type="button"
                  aria-label={t('study.form.removeSubject', { name: s.name })}
                  onClick={() => setSubjects(list.filter((x) => x !== s))}
                  className="inline-flex size-8 items-center justify-center rounded-full hover:bg-surface-2"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex max-w-md items-end gap-2">
          <TextField
            className="min-w-0 flex-1"
            label={t('study.form.addSubject')}
            value={newSubject}
            maxLength={80}
            onChange={(e) => setNewSubject(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSubject();
              }
            }}
          />
          <Button
            variant="secondary"
            onClick={addSubject}
            icon={<Plus className="size-4" aria-hidden />}
          >
            {t('study.form.add')}
          </Button>
        </div>
        {invalid.includes('subjects') && (
          <p className="text-sm font-semibold text-danger">{t('study.form.subjectsRequired')}</p>
        )}
      </fieldset>

      <TextField
        label={
          <>
            {t('study.form.notes')}{' '}
            <span className="font-normal text-ink-muted">({t('common.optional')})</span>
          </>
        }
        hint={t('study.form.notesHint')}
        value={notes}
        maxLength={300}
        onChange={(e) => setNotes(e.target.value)}
      />

      {create.error && (
        <Alert tone="danger">
          <ErrorMessage error={create.error} />
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          loading={create.isPending}
          icon={<Sparkles className="size-4" aria-hidden />}
        >
          {t('study.form.submit')}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
    </form>
  );
}

function PlanCard({
  record,
  onOpen,
}: {
  record: ReadyStudyPlan;
  onOpen: (task: StudyTask, mode: 'explain' | 'slides') => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { plan, done } = record;
  const progress = planProgress(plan, done);
  const doneSet = useMemo(() => new Set(done), [done]);
  const firstOpen = plan.weeks.find((w) =>
    w.tasks.some((_, i) => !doneSet.has(taskKey(w.week, i))),
  )?.week;

  const setDone = useMutation({
    mutationFn: (v: { next: string[]; prev: { items: StudyPlanRecord[] } | undefined }) =>
      api<void>(`/study/plans/${record.id}`, { method: 'PATCH', body: { done: v.next } }),
    // Falhou: volta ao estado anterior para a tela não mentir sobre o progresso salvo.
    onError: (_e, v) => {
      if (v.prev) qc.setQueryData(studyPlansKey, v.prev);
    },
  });
  const remove = useMutation({
    mutationFn: () => api<void>(`/study/plans/${record.id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: studyPlansKey }),
  });

  function toggle(key: string) {
    const next = doneSet.has(key) ? done.filter((k) => k !== key) : [...done, key];
    const prev = qc.getQueryData<{ items: StudyPlanRecord[] }>(studyPlansKey);
    // Atualização otimista e imediata; o servidor confirma em seguida.
    qc.setQueryData<{ items: StudyPlanRecord[] }>(studyPlansKey, (d) =>
      d
        ? {
            items: d.items.map((p) =>
              p.id === record.id && p.status === 'ready' ? { ...p, done: next } : p,
            ),
          }
        : d,
    );
    setDone.mutate({ next, prev });
  }

  return (
    <article className="flex flex-col gap-5 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">{record.request.semester}</p>
          <h2 className="mt-0.5 text-[1.375rem] leading-snug">{plan.title}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t('study.meta', {
              hours: record.request.weeklyHours,
              weeks: plan.weeks.length,
              date: formatDate(record.createdAt),
            })}
          </p>
        </div>
        <Button
          variant="ghost"
          loading={remove.isPending}
          onClick={() => {
            if (window.confirm(t('study.confirmDelete'))) remove.mutate();
          }}
          icon={<Trash2 className="size-4" aria-hidden />}
        >
          {t('study.delete')}
        </Button>
      </header>
      <p className="max-w-[70ch]">{plan.summary}</p>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="az-label">{t('study.progress')}</span>
          <span className="az-num">
            {t('study.progressValue', {
              done: num(progress.doneHours),
              total: num(progress.hours),
              percent: progress.percent,
            })}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('study.progress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
          className="h-2 overflow-hidden rounded-full bg-surface-2"
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>
      {setDone.error && (
        <Alert tone="danger">
          <ErrorMessage error={setDone.error} />
        </Alert>
      )}

      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {plan.weeks.map((w) => {
          const weekDone = w.tasks.filter((_, i) => doneSet.has(taskKey(w.week, i))).length;
          return (
            <li key={w.week}>
              <details
                open={w.week === firstOpen}
                className="group rounded-[var(--radius-ctl)] border border-line"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-surface-2">
                  <span className="flex items-baseline gap-3">
                    <span className="az-label">{t('study.week', { n: w.week })}</span>
                    <span className="font-semibold">{w.focus}</span>
                  </span>
                  <span className="az-num text-xs text-ink-muted">
                    {weekDone}/{w.tasks.length}
                  </span>
                </summary>
                <ul className="m-0 flex list-none flex-col border-t border-line p-0">
                  {w.tasks.map((task, i) => {
                    const key = taskKey(w.week, i);
                    const checked = doneSet.has(key);
                    const id = `${record.id}-${key}`;
                    return (
                      <li
                        key={key}
                        className="flex flex-col gap-3 border-b border-line px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-3">
                          <input
                            id={id}
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggle(key)}
                            className="mt-1 size-5 shrink-0 accent-[var(--az-primary)]"
                          />
                          <label htmlFor={id} className="flex flex-col gap-1">
                            <span
                              className={checked ? 'text-ink-muted line-through' : 'font-semibold'}
                            >
                              {task.topic}
                            </span>
                            <span className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                              {task.subject}
                              <Tag tone={KIND_TONE[task.kind]}>{t(`study.kind.${task.kind}`)}</Tag>
                              <span className="az-num">
                                {t('study.hours', { n: num(task.hours) })}
                              </span>
                            </span>
                          </label>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2 pl-8 sm:pl-0">
                          <Button
                            variant="secondary"
                            onClick={() => onOpen(task, 'explain')}
                            icon={<BookOpen className="size-4" aria-hidden />}
                            aria-label={t('study.explainAria', { topic: task.topic })}
                          >
                            {t('study.explain')}
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={() => onOpen(task, 'slides')}
                            icon={<Presentation className="size-4" aria-hidden />}
                            aria-label={t('study.slidesAria', { topic: task.topic })}
                          >
                            {t('study.slides')}
                          </Button>
                          <Link
                            to={`/exams?${new URLSearchParams({ subject: task.subject, topic: task.topic }).toString()}`}
                            className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-4 py-2 text-[0.95rem] font-semibold hover:bg-surface-2"
                            aria-label={t('study.examAria', { topic: task.topic })}
                          >
                            <ClipboardCheck className="size-4" aria-hidden />
                            {t('study.exam')}
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {(w.resources ?? []).length > 0 && (
                  <div className="flex flex-col gap-2 border-t border-line px-4 py-3">
                    <span className="az-label">{t('study.resources')}</span>
                    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                      {(w.resources ?? []).map((r) => {
                        const Icon = r.kind === 'video' ? PlayCircle : GraduationCap;
                        return (
                          <li key={`${r.provider}|${r.query}`}>
                            <a
                              href={resourceUrl(r)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="az-link inline-flex items-start gap-2 text-sm"
                            >
                              <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                              <span>
                                {r.title}{' '}
                                <span className="text-ink-muted">
                                  · {t(`study.provider.${r.provider}`)}
                                </span>
                                <span className="sr-only"> {t('study.newTab')}</span>
                              </span>
                              <ExternalLink className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="text-xs text-ink-muted">{t('study.resourcesNote')}</p>
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ol>
    </article>
  );
}

function PendingCard({ record }: { record: StudyPlanRecord }) {
  const { t } = useTranslation();
  return (
    <article
      aria-busy="true"
      className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-dashed border-line-strong bg-surface p-5 sm:p-6"
    >
      <p className="text-sm font-semibold text-primary">{record.request.semester}</p>
      <h2 className="flex items-center gap-2 text-[1.375rem]">
        <Loader2 className="size-5 animate-spin text-primary" aria-hidden />
        {t('study.pendingTitle')}
      </h2>
      <p role="status" className="max-w-[65ch] text-ink-muted">
        {t('study.pendingBody')}
      </p>
    </article>
  );
}

function FailedCard({ record }: { record: StudyPlanRecord & { status: 'failed' } }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const retry = useMutation({
    mutationFn: async () => {
      await api<void>(`/study/plans/${record.id}`, { method: 'DELETE' });
      await api<StudyPlanRecord>('/study/plans', {
        body: { ...record.request, locale: currentLocale() },
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: studyPlansKey }),
  });
  const remove = useMutation({
    mutationFn: () => api<void>(`/study/plans/${record.id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: studyPlansKey }),
  });
  const known = t(`errors.${record.errorCode}`, { defaultValue: '' });
  return (
    <article className="flex flex-col gap-3 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6">
      <p className="text-sm font-semibold text-primary">{record.request.semester}</p>
      <h2 className="text-[1.375rem]">{t('study.failedTitle')}</h2>
      <Alert tone="danger">{known || t('errors.UNKNOWN')}</Alert>
      {retry.error && (
        <Alert tone="danger">
          <ErrorMessage error={retry.error} />
        </Alert>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          loading={retry.isPending}
          onClick={() => retry.mutate()}
          icon={<RotateCcw className="size-4" aria-hidden />}
        >
          {t('common.retry')}
        </Button>
        <Button
          variant="ghost"
          loading={remove.isPending}
          onClick={() => remove.mutate()}
          icon={<Trash2 className="size-4" aria-hidden />}
        >
          {t('study.delete')}
        </Button>
      </div>
    </article>
  );
}

export function StudyPage() {
  const { t } = useTranslation();
  const plans = useStudyPlans();
  const [showForm, setShowForm] = useState(false);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [mode, setMode] = useState<'explain' | 'slides'>('explain');
  const hasPlans = !!plans.data && plans.data.items.length > 0;
  const generating = !!plans.data?.items.some((p) => p.status === 'pending');

  return (
    <>
      <PageTitle text={t('study.title')} subtitle={t('study.subtitle')} />

      {plans.isPending && (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {plans.error && <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />}

      {plans.data && (!hasPlans || showForm) && (
        <section aria-labelledby="new-plan" className="border-t border-line pt-6">
          <h2 id="new-plan" className="mb-1 text-[1.375rem]">
            {t('study.newTitle')}
          </h2>
          <p className="mb-5 max-w-[65ch] text-ink-muted">{t('study.newBody')}</p>
          {!hasPlans && (
            <div className="mb-6">
              <EmptyState
                icon={<CalendarRange className="size-6" />}
                title={t('study.emptyTitle')}
                body={t('study.emptyBody')}
              />
            </div>
          )}
          <PlanForm
            onDone={() => setShowForm(false)}
            onCancel={hasPlans ? () => setShowForm(false) : undefined}
          />
        </section>
      )}

      {hasPlans && (
        <section aria-label={t('study.plans')} className="mt-2 flex flex-col gap-6">
          {!showForm && !generating && (
            <Button
              className="w-fit"
              variant="secondary"
              onClick={() => setShowForm(true)}
              icon={<Plus className="size-4" aria-hidden />}
            >
              {t('study.new')}
            </Button>
          )}
          <AiNotice />
          {plans.data.items.map((p) =>
            p.status === 'pending' ? (
              <PendingCard key={p.id} record={p} />
            ) : p.status === 'failed' ? (
              <FailedCard key={p.id} record={p} />
            ) : (
              <PlanCard
                key={p.id}
                record={p}
                onOpen={(task, m) => {
                  setMode(m);
                  setTopic({ subject: task.subject, topic: task.topic });
                }}
              />
            ),
          )}
        </section>
      )}

      <TopicPanel topic={topic} mode={mode} onMode={setMode} onClose={() => setTopic(null)} />
    </>
  );
}
