import {
  averagesBySubject,
  EXAM_DIFFICULTIES,
  examRequestSchema,
  OPEN_ANSWER_MAX,
  type ExamAnswer,
  type ExamDifficulty,
  type ExamRecord,
} from '@az/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ClipboardCheck,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { RadioGroup } from '../../components/ui/RadioGroup';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { EssaysTab } from './EssaysTab';
import { useReportCards } from '../../lib/academic-queries';
import { api } from '../../lib/api';
import { examsKey, useExams } from '../../lib/exam-queries';
import { formatDate } from '../../lib/format';

const num = (n: number) =>
  new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 }).format(n);

const scoreTone = (s: number) => (s >= 7 ? 'success' : s >= 5 ? 'warning' : 'danger');

type Graded = ExamRecord & { status: 'graded' };
type Answerable = ExamRecord & { status: 'ready' | 'grading' };

function ExamForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const cards = useReportCards();
  const listId = useId();
  // Vindo do painel ou do plano de estudos: matéria e tema já preenchidos.
  const [params] = useSearchParams();
  const [subject, setSubject] = useState(() => (params.get('subject') ?? '').slice(0, 80));
  const [topic, setTopic] = useState(() => (params.get('topic') ?? '').slice(0, 140));
  const [difficulty, setDifficulty] = useState<ExamDifficulty>('medium');
  const [mcCount, setMcCount] = useState('5');
  const [openCount, setOpenCount] = useState('2');
  const [invalid, setInvalid] = useState<string[]>([]);

  const create = useMutation({
    mutationFn: (body: object) => api<ExamRecord>('/exams', { body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: examsKey });
      onDone();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const r = examRequestSchema.safeParse({
      subject,
      topic,
      difficulty,
      mcCount: Number(mcCount),
      openCount: Number(openCount),
    });
    if (!r.success) {
      setInvalid(r.error.issues.map((i) => String(i.path[0])));
      return;
    }
    setInvalid([]);
    create.mutate({ ...r.data, locale: currentLocale() });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('exams.form.subject')}
          value={subject}
          maxLength={80}
          list={listId}
          onChange={(e) => setSubject(e.target.value)}
          error={invalid.includes('subject') ? t('exams.form.required') : undefined}
        />
        <datalist id={listId}>
          {cards.data?.items[0]?.analysis.subjects.map((s) => (
            <option key={s.name} value={s.name} />
          ))}
        </datalist>
        <TextField
          label={t('exams.form.topic')}
          hint={t('exams.form.topicHint')}
          value={topic}
          maxLength={140}
          onChange={(e) => setTopic(e.target.value)}
          error={invalid.includes('topic') ? t('exams.form.required') : undefined}
        />
        <TextField
          label={t('exams.form.mcCount')}
          type="number"
          inputMode="numeric"
          min={0}
          max={10}
          value={mcCount}
          onChange={(e) => setMcCount(e.target.value)}
          error={invalid.includes('mcCount') ? t('exams.form.countError') : undefined}
        />
        <TextField
          label={t('exams.form.openCount')}
          type="number"
          inputMode="numeric"
          min={0}
          max={5}
          value={openCount}
          onChange={(e) => setOpenCount(e.target.value)}
          error={invalid.includes('openCount') ? t('exams.form.countError') : undefined}
        />
      </div>
      <RadioGroup
        legend={t('exams.form.difficulty')}
        name="difficulty"
        segmented
        value={difficulty}
        onChange={setDifficulty}
        options={EXAM_DIFFICULTIES.map((d) => ({ value: d, label: t(`exams.difficulty.${d}`) }))}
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
          {t('exams.form.submit')}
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

function DeleteButton({ id }: { id: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api<void>(`/exams/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: examsKey }),
  });
  return (
    <Button
      variant="ghost"
      loading={remove.isPending}
      onClick={() => remove.mutate()}
      icon={<Trash2 className="size-4" aria-hidden />}
    >
      {t('exams.delete')}
    </Button>
  );
}

function CardShell({ record, children }: { record: ExamRecord; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <article className="flex flex-col gap-4 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-primary">
        {record.request.subject} · {record.request.topic}
        <Tag>{t(`exams.difficulty.${record.request.difficulty}`)}</Tag>
        <span className="font-normal text-ink-muted">{formatDate(record.createdAt)}</span>
      </p>
      {children}
    </article>
  );
}

function PendingCard({ record }: { record: ExamRecord }) {
  const { t } = useTranslation();
  return (
    <CardShell record={record}>
      <h2 className="flex items-center gap-2 text-[1.375rem]" aria-busy="true">
        <Loader2 className="size-5 animate-spin text-primary" aria-hidden />
        {t('exams.pendingTitle')}
      </h2>
      <p role="status" className="text-ink-muted">
        {t('exams.pendingBody')}
      </p>
    </CardShell>
  );
}

function FailedCard({ record }: { record: ExamRecord & { status: 'failed' } }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const retry = useMutation({
    mutationFn: async () => {
      await api<void>(`/exams/${record.id}`, { method: 'DELETE' });
      await api<ExamRecord>('/exams', { body: { ...record.request, locale: currentLocale() } });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: examsKey }),
  });
  const known = t(`errors.${record.errorCode}`, { defaultValue: '' });
  return (
    <CardShell record={record}>
      <h2 className="text-[1.375rem]">{t('exams.failedTitle')}</h2>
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
        <DeleteButton id={record.id} />
      </div>
    </CardShell>
  );
}

/** Prova para responder. Respostas ficam só na tela até a entrega. */
function AnswerCard({ record }: { record: Answerable }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const baseId = useId();
  const [answers, setAnswers] = useState<ExamAnswer[]>(
    () => record.answers ?? record.questions.map(() => null),
  );
  const [confirmBlank, setConfirmBlank] = useState(false);
  const grading = record.status === 'grading';

  const submit = useMutation({
    mutationFn: () =>
      api<ExamRecord>(`/exams/${record.id}/submit`, {
        body: { answers, locale: currentLocale() },
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: examsKey }),
  });

  const blanks = answers.filter((a) => a === null || (typeof a === 'string' && !a.trim())).length;
  const set = (i: number, v: ExamAnswer) => {
    setConfirmBlank(false);
    setAnswers((prev) => prev.map((a, j) => (j === i ? v : a)));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (blanks > 0 && !confirmBlank) {
      setConfirmBlank(true);
      return;
    }
    submit.mutate();
  }

  const known = record.errorCode ? t(`errors.${record.errorCode}`, { defaultValue: '' }) : '';
  return (
    <CardShell record={record}>
      <h2 className="text-[1.375rem]">{record.title}</h2>
      {record.errorCode && (
        <Alert tone="danger">
          {t('exams.gradeFailed')} {known}
        </Alert>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        <ol className="m-0 flex list-none flex-col gap-6 p-0">
          {record.questions.map((q, i) => (
            <li key={i} className="flex flex-col gap-3">
              {q.type === 'mc' ? (
                <RadioGroup
                  legend={
                    <span className="flex flex-col gap-1">
                      <span className="az-label">{t('exams.question', { n: i + 1 })}</span>
                      <span className="text-base font-normal whitespace-pre-line">{q.prompt}</span>
                    </span>
                  }
                  name={`${baseId}-q${i}`}
                  value={typeof answers[i] === 'number' ? String(answers[i]) : null}
                  onChange={(v) => set(i, Number(v))}
                  options={q.options.map((o, k) => ({
                    value: String(k),
                    label: (
                      <span>
                        <span className="font-semibold">{String.fromCharCode(65 + k)})</span> {o}
                      </span>
                    ),
                  }))}
                />
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${baseId}-q${i}`} className="flex flex-col gap-1">
                    <span className="az-label">
                      {t('exams.question', { n: i + 1 })} · {t('exams.open')}
                    </span>
                    <span className="whitespace-pre-line text-ink">{q.prompt}</span>
                  </label>
                  <textarea
                    id={`${baseId}-q${i}`}
                    rows={6}
                    maxLength={OPEN_ANSWER_MAX}
                    disabled={grading}
                    value={typeof answers[i] === 'string' ? (answers[i] as string) : ''}
                    onChange={(e) => set(i, e.target.value)}
                    className="rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 py-2 text-base text-ink hover:border-ink-muted"
                  />
                  <p className="text-right text-xs text-ink-muted">
                    {num(typeof answers[i] === 'string' ? (answers[i] as string).length : 0)} /{' '}
                    {num(OPEN_ANSWER_MAX)}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ol>
        {confirmBlank && <Alert tone="warning">{t('exams.blankWarning', { count: blanks })}</Alert>}
        {submit.error && (
          <Alert tone="danger">
            <ErrorMessage error={submit.error} />
          </Alert>
        )}
        {grading ? (
          <p role="status" className="flex items-center gap-2 font-semibold text-primary">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            {t('exams.grading')}
          </p>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              loading={submit.isPending}
              icon={<Send className="size-4" aria-hidden />}
            >
              {confirmBlank ? t('exams.submitAnyway') : t('exams.submit')}
            </Button>
            <DeleteButton id={record.id} />
          </div>
        )}
      </form>
    </CardShell>
  );
}

function GradedCard({ record }: { record: Graded }) {
  const { t } = useTranslation();
  const { result } = record;
  return (
    <CardShell record={record}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-[1.375rem]">{record.title}</h2>
        <Tag tone={scoreTone(result.score)}>{t('exams.score', { score: num(result.score) })}</Tag>
      </header>
      <details className="rounded-[var(--radius-ctl)] border border-line">
        <summary className="cursor-pointer px-4 py-3 font-semibold">{t('exams.review')}</summary>
        <ol className="m-0 flex list-none flex-col divide-y divide-line p-0">
          {record.questions.map((q, i) => {
            const r = result.questions[i]!;
            const a = record.answers[i];
            return (
              <li key={i} className="flex flex-col gap-2 px-4 py-4">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="az-label">{t('exams.question', { n: i + 1 })}</span>
                  <Tag tone={scoreTone(r.score)}>{t('exams.qScore', { score: num(r.score) })}</Tag>
                  {r.byAi && <Tag tone="primary">{t('exams.byAi')}</Tag>}
                </p>
                <p className="whitespace-pre-line">{q.prompt}</p>
                {q.type === 'mc' ? (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
                    {q.options.map((o, k) => {
                      const right = k === q.answer;
                      const chosen = a === k;
                      return (
                        <li
                          key={k}
                          className={`flex items-start gap-2 rounded px-2 py-1 ${right ? 'bg-success-soft font-semibold' : chosen ? 'bg-danger-soft' : ''}`}
                        >
                          {right ? (
                            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                          ) : chosen ? (
                            <X className="mt-0.5 size-4 shrink-0" aria-hidden />
                          ) : (
                            <span className="size-4 shrink-0" />
                          )}
                          <span>
                            {String.fromCharCode(65 + k)}) {o}
                            {right && <span className="sr-only"> ({t('exams.correct')})</span>}
                            {chosen && <span className="sr-only"> ({t('exams.yourAnswer')})</span>}
                          </span>
                        </li>
                      );
                    })}
                    {a === null && <li className="text-ink-muted">{t('exams.blank')}</li>}
                  </ul>
                ) : (
                  <div className="flex flex-col gap-1 text-sm">
                    <span className="font-semibold">{t('exams.yourAnswer')}</span>
                    <p className="rounded bg-surface-2 px-3 py-2 whitespace-pre-line">
                      {typeof a === 'string' && a.trim() ? a : t('exams.blank')}
                    </p>
                    <span className="font-semibold">{t('exams.expected')}</span>
                    <p className="whitespace-pre-line text-ink-muted">{q.rubric}</p>
                  </div>
                )}
                {r.feedback && <p className="text-sm">{r.feedback}</p>}
                {r.improvements.length > 0 && (
                  <ul className="list-disc pl-5 text-sm">
                    {r.improvements.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </details>
      <div>
        <DeleteButton id={record.id} />
      </div>
    </CardShell>
  );
}

function Progress({ graded }: { graded: Graded[] }) {
  const { t } = useTranslation();
  const rows = useMemo(
    () =>
      averagesBySubject(graded.map((g) => ({ subject: g.request.subject, score: g.result.score }))),
    [graded],
  );
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="exam-progress" className="flex flex-col gap-3">
      <h2 id="exam-progress" className="text-[1.375rem]">
        {t('exams.progress')}
      </h2>
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        {rows.map((r) => (
          <li
            key={r.subject}
            className="flex flex-col gap-2 rounded-[var(--radius-ctl)] border border-line bg-surface p-4"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{r.subject}</span>
              <span className="text-sm text-ink-muted">{t('exams.count', { count: r.count })}</span>
            </div>
            <div
              role="meter"
              aria-valuemin={0}
              aria-valuemax={10}
              aria-valuenow={r.average}
              aria-label={t('exams.average', { subject: r.subject })}
              className="h-2 overflow-hidden rounded-full bg-surface-2"
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${r.average * 10}%` }}
              />
            </div>
            <span className="text-sm">{t('exams.avgValue', { score: num(r.average) })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ExamsTab() {
  const { t } = useTranslation();
  const exams = useExams();
  const [params] = useSearchParams();
  const [showForm, setShowForm] = useState(() => params.has('subject'));
  const items = exams.data?.items ?? [];
  const hasExams = items.length > 0;
  const busy = items.some((e) => e.status === 'pending' || e.status === 'grading');
  const graded = items.filter((e): e is Graded => e.status === 'graded');

  return (
    <>
      {exams.isPending && (
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {exams.error && <ErrorState error={exams.error} onRetry={() => void exams.refetch()} />}

      {exams.data && (!hasExams || showForm) && (
        <section aria-labelledby="new-exam" className="border-t border-line pt-6">
          <h2 id="new-exam" className="mb-1 text-[1.375rem]">
            {t('exams.newTitle')}
          </h2>
          <p className="mb-5 max-w-[65ch] text-ink-muted">{t('exams.newBody')}</p>
          {!hasExams && (
            <div className="mb-6">
              <EmptyState
                icon={<ClipboardCheck className="size-6" />}
                title={t('exams.emptyTitle')}
                body={t('exams.emptyBody')}
              />
            </div>
          )}
          <ExamForm
            onDone={() => setShowForm(false)}
            onCancel={hasExams ? () => setShowForm(false) : undefined}
          />
        </section>
      )}

      {hasExams && (
        <div className="mt-2 flex flex-col gap-6">
          {!showForm && !busy && (
            <Button
              className="w-fit"
              variant="secondary"
              onClick={() => setShowForm(true)}
              icon={<Plus className="size-4" aria-hidden />}
            >
              {t('exams.new')}
            </Button>
          )}
          <AiNotice />
          <Progress graded={graded} />
          <section aria-label={t('exams.list')} className="flex flex-col gap-6">
            {items.map((e) =>
              e.status === 'pending' ? (
                <PendingCard key={e.id} record={e} />
              ) : e.status === 'failed' ? (
                <FailedCard key={e.id} record={e} />
              ) : e.status === 'graded' ? (
                <GradedCard key={e.id} record={e} />
              ) : (
                <AnswerCard key={`${e.id}-${e.status}`} record={e} />
              ),
            )}
          </section>
        </div>
      )}
    </>
  );
}

const TABS = ['exams', 'essays'] as const;

export function ExamsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'essays' ? 'essays' : 'exams';
  const baseId = useId();
  return (
    <>
      <PageTitle text={t('exams.title')} subtitle={t('exams.subtitle')} />
      <div
        role="tablist"
        aria-label={t('exams.title')}
        className="mb-6 flex gap-1 border-b border-line"
      >
        {TABS.map((k) => (
          <button
            key={k}
            id={`${baseId}-tab-${k}`}
            role="tab"
            type="button"
            aria-selected={tab === k}
            aria-controls={`${baseId}-panel`}
            onClick={() => setParams(k === 'essays' ? { tab: k } : {}, { replace: true })}
            className={`-mb-px min-h-11 border-b-2 px-4 font-semibold ${tab === k ? 'border-primary text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {t(`exams.tabs.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-tab-${tab}`}>
        {tab === 'essays' ? <EssaysTab /> : <ExamsTab />}
      </div>
    </>
  );
}
