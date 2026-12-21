import {
  externalTestSearchSchema,
  officialSearchUrl,
  RIASEC,
  VOCATIONAL_MAX_ANSWERS,
  VOCATIONAL_MESSAGE_MAX,
  VOCATIONAL_MIN_ANSWERS,
  type ExternalTest,
  type ExternalTestResult,
  type VocationalSession,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Compass,
  ExternalLink,
  Loader2,
  MessageCircle,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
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
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { postStream } from '../../lib/stream';

const num = (n: number) => new Intl.NumberFormat(currentLocale()).format(n);
const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat(currentLocale(), { style: 'currency', currency }).format(amount);
  } catch {
    return `${num(amount)} ${currency}`;
  }
};

/** A conversa é texto simples: remove marcação de título/negrito se a IA usar. */
const plain = (text: string) =>
  text
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n');

const STUDENT = 'student' as const;
const SENDING_KEY = 'sending';
const SUGGESTIONS = ['TOEFL', 'IELTS', 'SAT', 'Duolingo English Test', 'Cambridge C1', 'ENEM'];

/* ---------------- Testes externos ---------------- */

const LISTS = [
  ['acceptedFor', 'acceptedFor'],
  ['typicalTargets', 'targets'],
  ['prepTips', 'tips'],
] as const;

function TestCard({ test }: { test: ExternalTest }) {
  const { t } = useTranslation();
  const facts: [string, string][] = [];
  if (test.scoreScale) facts.push([t('guidance.tests.scale'), test.scoreScale]);
  if (test.durationMinutes)
    facts.push([
      t('guidance.tests.duration'),
      t('guidance.tests.minutes', { n: test.durationMinutes }),
    ]);
  if (test.cost)
    facts.push([t('guidance.tests.cost'), money(test.cost.amount, test.cost.currency)]);
  if (test.validityYears)
    facts.push([
      t('guidance.tests.validity'),
      t('guidance.tests.years', { count: test.validityYears }),
    ]);
  return (
    <article className="flex flex-col gap-4 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6">
      <header>
        <h3 className="text-[1.25rem]">{test.name}</h3>
        {test.fullName && <p className="text-sm text-ink-muted">{test.fullName}</p>}
      </header>
      <p>{test.purpose}</p>
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="az-label">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {test.sections.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="az-label">{t('guidance.tests.sections')}</span>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {test.sections.map((s) => (
              <li key={s}>
                <Tag>{s}</Tag>
              </li>
            ))}
          </ul>
        </div>
      )}
      {LISTS.map(([field, label]) =>
        test[field].length > 0 ? (
          <div key={field} className="flex flex-col gap-1">
            <span className="az-label">{t(`guidance.tests.${label}`)}</span>
            <ul className="list-disc pl-5 text-sm">
              {test[field].map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      {test.howToRegister && <p className="text-sm text-ink-muted">{test.howToRegister}</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <a
          href={officialSearchUrl(test.officialQuery)}
          target="_blank"
          rel="noopener noreferrer"
          className="az-link inline-flex items-center gap-1.5"
        >
          {t('guidance.tests.official')}
          <span className="sr-only"> {t('study.newTab')}</span>
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
        <Link to="/profile" className="az-link">
          {t('guidance.tests.register')}
        </Link>
      </div>
    </article>
  );
}

function TestsTab() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [invalid, setInvalid] = useState(false);
  const search = useMutation({
    mutationFn: (q: string) =>
      api<ExternalTestResult>('/guidance/external-tests/search', {
        body: { query: q, locale: currentLocale() },
      }),
  });

  function run(q: string) {
    const r = externalTestSearchSchema.safeParse({ query: q, locale: currentLocale() });
    setInvalid(!r.success);
    if (r.success) search.mutate(r.data.query);
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-[65ch] text-ink-muted">{t('guidance.tests.intro')}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(query);
        }}
        noValidate
        className="flex max-w-xl flex-wrap items-end gap-2"
      >
        <TextField
          className="min-w-0 flex-1"
          label={t('guidance.tests.query')}
          hint={t('guidance.tests.queryHint')}
          value={query}
          maxLength={140}
          onChange={(e) => setQuery(e.target.value)}
          error={invalid ? t('guidance.tests.required') : undefined}
        />
        <Button
          type="submit"
          loading={search.isPending}
          icon={<Search className="size-4" aria-hidden />}
        >
          {t('guidance.tests.search')}
        </Button>
      </form>
      <ul
        className="m-0 flex list-none flex-wrap gap-2 p-0"
        aria-label={t('guidance.tests.suggestions')}
      >
        {SUGGESTIONS.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => {
                setQuery(s);
                run(s);
              }}
              className="min-h-9 rounded-full border border-line-strong px-3 text-sm hover:bg-surface-2"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
      {search.error && (
        <Alert tone="danger">
          <ErrorMessage error={search.error} />
        </Alert>
      )}
      {search.isPending && <Skeleton className="h-48 w-full" />}
      {search.data && (
        <section aria-live="polite" className="flex flex-col gap-4">
          {search.data.results.length === 0 ? (
            <p className="text-ink-muted">{t('guidance.tests.none')}</p>
          ) : (
            <>
              <AiNotice />
              {search.data.results.map((r) => (
                <TestCard key={r.name} test={r} />
              ))}
            </>
          )}
        </section>
      )}
    </div>
  );
}

/* ---------------- Teste vocacional ---------------- */

const vocationalKey = ['vocational'] as const;

function useVocational() {
  return useQuery({
    queryKey: vocationalKey,
    queryFn: () => api<{ items: VocationalSession[] }>('/guidance/vocational'),
    refetchInterval: (q) =>
      q.state.data?.items.some((s) => s.status === 'finishing') ? 4000 : false,
  });
}

function Chat({ session }: { session: VocationalSession }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const inputId = useId();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState<{ message: string; reply: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const finishing = session.status === 'finishing';
  const left = VOCATIONAL_MAX_ANSWERS - session.answers;
  const canFinish = session.answers >= VOCATIONAL_MIN_ANSWERS;

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [session.turns.length, sending?.reply]);

  const finish = useMutation({
    mutationFn: () =>
      api<VocationalSession>(`/guidance/vocational/${session.id}/finish`, {
        body: { locale: currentLocale() },
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: vocationalKey }),
  });

  async function send(e: FormEvent) {
    e.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    setError(null);
    setSending({ message, reply: '' });
    setDraft('');
    try {
      await postStream(
        `/guidance/vocational/${session.id}/message`,
        { message, locale: currentLocale() },
        (d) => setSending((s) => (s ? { ...s, reply: s.reply + d } : s)),
      );
      await qc.invalidateQueries({ queryKey: vocationalKey });
    } catch (err) {
      // Nada foi gravado: devolve o texto para o aluno tentar de novo.
      setError(err);
      setDraft(message);
    } finally {
      setSending(null);
    }
  }

  const bubble = (role: 'guide' | 'student', text: string, key: string) => (
    <li
      key={key}
      className={`max-w-[85%] rounded-[var(--radius-ctl)] px-4 py-2.5 whitespace-pre-line ${
        role === 'guide' ? 'self-start bg-surface-2' : 'self-end bg-primary text-on-primary'
      }`}
    >
      <span className="sr-only">
        {role === 'guide' ? t('guidance.voc.guide') : t('guidance.voc.you')}:{' '}
      </span>
      {role === 'guide' ? plain(text) : text}
    </li>
  );

  return (
    <div className="flex flex-col gap-4">
      <ol
        aria-label={t('guidance.voc.conversation')}
        className="m-0 flex list-none flex-col gap-3 rounded-[var(--radius-ctl)] border border-line bg-surface p-4"
      >
        {session.turns.map((tu, i) => bubble(tu.role, tu.text, String(i)))}
        {sending && bubble(STUDENT, sending.message, SENDING_KEY)}
        {sending && (
          <li className="max-w-[85%] self-start rounded-[var(--radius-ctl)] bg-surface-2 px-4 py-2.5 whitespace-pre-line">
            {plain(sending.reply) || (
              <Loader2 className="size-4 animate-spin" aria-label={t('guidance.voc.typing')} />
            )}
          </li>
        )}
      </ol>
      <div ref={endRef} />
      <p className="text-sm text-ink-muted" role="status">
        {t('guidance.voc.progress', { n: session.answers, max: VOCATIONAL_MAX_ANSWERS })}
      </p>
      {session.errorCode && (
        <Alert tone="danger">
          {t('guidance.voc.resultFailed')} {t(`errors.${session.errorCode}`, { defaultValue: '' })}
        </Alert>
      )}
      {!!error && (
        <Alert tone="danger">
          <ErrorMessage error={error} />
        </Alert>
      )}
      {finish.error && (
        <Alert tone="danger">
          <ErrorMessage error={finish.error} />
        </Alert>
      )}
      {finishing ? (
        <p role="status" className="flex items-center gap-2 font-semibold text-primary">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          {t('guidance.voc.finishing')}
        </p>
      ) : (
        <>
          {left > 0 && (
            <form onSubmit={send} className="flex flex-col gap-2">
              <label htmlFor={inputId} className="text-sm font-semibold">
                {t('guidance.voc.answer')}
              </label>
              <textarea
                id={inputId}
                rows={3}
                maxLength={VOCATIONAL_MESSAGE_MAX}
                value={draft}
                disabled={!!sending}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                className="rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3 py-2 text-base text-ink hover:border-ink-muted"
              />
              <div>
                <Button
                  type="submit"
                  loading={!!sending}
                  disabled={!draft.trim()}
                  icon={<Send className="size-4" aria-hidden />}
                >
                  {t('guidance.voc.send')}
                </Button>
              </div>
            </form>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Button
              variant={left > 0 ? 'secondary' : 'primary'}
              disabled={!canFinish || !!sending}
              loading={finish.isPending}
              onClick={() => finish.mutate()}
              icon={<Sparkles className="size-4" aria-hidden />}
            >
              {t('guidance.voc.finish')}
            </Button>
            {!canFinish && (
              <span className="text-sm text-ink-muted">
                {t('guidance.voc.minAnswers', { n: VOCATIONAL_MIN_ANSWERS })}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Result({ session }: { session: VocationalSession }) {
  const { t } = useTranslation();
  const r = session.result!;
  const levels = new Map(r.areas.map((a) => [a.code, a.level]));
  return (
    <div className="flex flex-col gap-6">
      <AiNotice />
      <p className="max-w-[65ch]">{r.summary}</p>
      <section aria-labelledby="voc-areas" className="flex flex-col gap-3">
        <h3 id="voc-areas" className="text-[1.25rem]">
          {t('guidance.voc.areas')}
        </h3>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {RIASEC.map((code) => {
            const level = levels.get(code) ?? 1;
            return (
              <li key={code} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{t(`guidance.riasec.${code}.name`)}</span>
                  <span className="text-sm text-ink-muted">
                    {t('guidance.voc.level', { n: level })}
                  </span>
                </div>
                <div
                  role="meter"
                  aria-valuemin={1}
                  aria-valuemax={5}
                  aria-valuenow={level}
                  aria-label={t(`guidance.riasec.${code}.name`)}
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${level * 20}%` }}
                  />
                </div>
                <p className="text-sm text-ink-muted">{t(`guidance.riasec.${code}.desc`)}</p>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="voc-courses" className="flex flex-col gap-3">
        <h3 id="voc-courses" className="text-[1.25rem]">
          {t('guidance.voc.courses')}
        </h3>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {r.courses.map((c) => (
            <li
              key={c.name}
              className="flex flex-col gap-2 rounded-[var(--radius-ctl)] border border-line bg-surface p-4"
            >
              <span className="font-semibold">{c.name}</span>
              <p className="text-sm">{c.why}</p>
              {c.careers.length > 0 && (
                <p className="text-sm text-ink-muted">
                  <span className="font-semibold">{t('guidance.voc.careers')}:</span>{' '}
                  {c.careers.join(', ')}
                </p>
              )}
              {c.subjects.length > 0 && (
                <p className="text-sm text-ink-muted">
                  <span className="font-semibold">{t('guidance.voc.subjects')}:</span>{' '}
                  {c.subjects.join(', ')}
                </p>
              )}
            </li>
          ))}
        </ul>
        <Link to="/universities" className="az-link text-sm">
          {t('guidance.voc.searchUniversities')}
        </Link>
      </section>
      <section aria-labelledby="voc-next" className="flex flex-col gap-2">
        <h3 id="voc-next" className="text-[1.25rem]">
          {t('guidance.voc.nextSteps')}
        </h3>
        <ul className="list-disc pl-5">
          {r.nextSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </section>
      <p className="text-sm text-ink-muted">{t('guidance.voc.disclaimer')}</p>
    </div>
  );
}

function VocationalTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const sessions = useVocational();
  const items = sessions.data?.items ?? [];
  const open = items.find((s) => s.status !== 'done');
  const [viewId, setViewId] = useState<string | null>(null);
  const latestDone = items.find((s) => s.status === 'done');
  const shown = open ?? items.find((s) => s.id === viewId) ?? latestDone;

  const start = useMutation({
    mutationFn: () =>
      api<VocationalSession>('/guidance/vocational', { body: { locale: currentLocale() } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vocationalKey }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/guidance/vocational/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setViewId(null);
      return qc.invalidateQueries({ queryKey: vocationalKey });
    },
  });

  if (sessions.isPending) return <Skeleton className="h-48 w-full" />;
  if (sessions.error)
    return <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />;

  return (
    <div className="flex flex-col gap-5">
      <p className="max-w-[65ch] text-ink-muted">{t('guidance.voc.intro')}</p>
      {!shown && (
        <EmptyState
          icon={<Compass className="size-6" />}
          title={t('guidance.voc.emptyTitle')}
          body={t('guidance.voc.emptyBody')}
        />
      )}
      {start.error && (
        <Alert tone="danger">
          <ErrorMessage error={start.error} />
        </Alert>
      )}
      {!open && (
        <Button
          className="w-fit"
          loading={start.isPending}
          onClick={() => start.mutate()}
          icon={
            shown ? (
              <RotateCcw className="size-4" aria-hidden />
            ) : (
              <MessageCircle className="size-4" aria-hidden />
            )
          }
        >
          {shown ? t('guidance.voc.restart') : t('guidance.voc.start')}
        </Button>
      )}
      {shown && (
        <article className="flex flex-col gap-4 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[1.375rem]">
              {shown.status === 'done'
                ? t('guidance.voc.resultTitle')
                : t('guidance.voc.chatTitle')}
            </h2>
            <Button
              variant="ghost"
              loading={remove.isPending}
              onClick={() => remove.mutate(shown.id)}
              icon={<Trash2 className="size-4" aria-hidden />}
            >
              {t('guidance.voc.delete')}
            </Button>
          </header>
          {shown.status === 'done' ? (
            <Result session={shown} />
          ) : (
            <Chat key={shown.id} session={shown} />
          )}
        </article>
      )}
      {items.filter((s) => s.status === 'done').length > 1 && (
        <nav aria-label={t('guidance.voc.history')} className="flex flex-col gap-2">
          <span className="az-label">{t('guidance.voc.history')}</span>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {items
              .filter((s) => s.status === 'done')
              .map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-pressed={s.id === shown?.id}
                    onClick={() => setViewId(s.id)}
                    className={`min-h-9 rounded-full border px-3 text-sm ${s.id === shown?.id ? 'border-primary font-semibold' : 'border-line-strong'}`}
                  >
                    {formatDate(s.createdAt)}
                  </button>
                </li>
              ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

const TABS = ['tests', 'vocational'] as const;

export function GuidancePage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<(typeof TABS)[number]>('tests');
  const baseId = useId();
  return (
    <>
      <PageTitle text={t('guidance.title')} subtitle={t('guidance.subtitle')} />
      <div
        role="tablist"
        aria-label={t('guidance.title')}
        className="mb-6 flex gap-1 border-b border-line"
      >
        {TABS.map((k) => (
          <button
            key={k}
            id={`${baseId}-tab-${k}`}
            role="tab"
            type="button"
            aria-selected={tab === k}
            aria-controls={`${baseId}-panel-${k}`}
            onClick={() => setTab(k)}
            className={`-mb-px min-h-11 border-b-2 px-4 font-semibold ${tab === k ? 'border-primary text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {t(`guidance.tabs.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${baseId}-panel-${tab}`} aria-labelledby={`${baseId}-tab-${tab}`}>
        {tab === 'tests' ? <TestsTab /> : <VocationalTab />}
      </div>
    </>
  );
}
