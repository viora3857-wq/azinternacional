import {
  ESSAY_KINDS,
  ESSAY_MAX,
  ESSAY_MIN,
  essayMaxTotal,
  essayRequestSchema,
  essayTotal,
  ESSAY_CRITERIA,
  type EssayKind,
  type EssayRecord,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, PenLine, RotateCcw, Send, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { RadioGroup } from '../../components/ui/RadioGroup';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

const essaysKey = ['essays'] as const;
type CriterionKey =
  'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'ideas' | 'organization' | 'language' | 'mechanics';
const num = (n: number) =>
  new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 }).format(n);

function useEssays() {
  return useQuery({
    queryKey: essaysKey,
    queryFn: () => api<{ items: EssayRecord[] }>('/essays'),
    refetchInterval: (q) =>
      q.state.data?.items.some((e) => e.status === 'pending') ? 4000 : false,
  });
}

function EssayForm({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const textId = useId();
  const [kind, setKind] = useState<EssayKind>('enem');
  const [theme, setTheme] = useState('');
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState<string[]>([]);
  const send = useMutation({
    mutationFn: (body: object) => api<EssayRecord>('/essays', { body }),
    onSuccess: async () => {
      setText('');
      setTheme('');
      await qc.invalidateQueries({ queryKey: essaysKey });
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const r = essayRequestSchema.safeParse({ kind, theme, text });
    if (!r.success) {
      setInvalid(r.error.issues.map((i) => String(i.path[0])));
      return;
    }
    setInvalid([]);
    send.mutate(r.data);
  }
  const length = text.trim().length;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <RadioGroup
        legend={t('essays.kind')}
        name="essay-kind"
        segmented
        value={kind}
        onChange={setKind}
        options={ESSAY_KINDS.map((k) => ({ value: k, label: t(`essays.kinds.${k}`) }))}
      />
      <TextField
        label={t('essays.theme')}
        hint={t(`essays.themeHint.${kind}`)}
        value={theme}
        maxLength={200}
        onChange={(e) => setTheme(e.target.value)}
        error={invalid.includes('theme') ? t('essays.themeError') : undefined}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-semibold">
          {t('essays.text')}
        </label>
        <textarea
          id={textId}
          rows={14}
          maxLength={ESSAY_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={invalid.includes('text') || undefined}
          className={`rounded-[var(--radius-ctl)] border bg-surface px-3 py-2 text-base text-ink ${invalid.includes('text') ? 'border-danger' : 'border-line-strong hover:border-ink-muted'}`}
        />
        <p className="flex justify-between text-xs text-ink-muted">
          <span>{t('essays.lengthHint', { min: num(ESSAY_MIN) })}</span>
          <span>
            {num(length)} / {num(ESSAY_MAX)}
          </span>
        </p>
        {invalid.includes('text') && (
          <p className="text-sm font-semibold text-danger">
            {t('essays.textError', { min: num(ESSAY_MIN), max: num(ESSAY_MAX) })}
          </p>
        )}
      </div>
      {send.error && (
        <Alert tone="danger">
          <ErrorMessage error={send.error} />
        </Alert>
      )}
      <div>
        <Button
          type="submit"
          disabled={disabled}
          loading={send.isPending}
          icon={<Send className="size-4" aria-hidden />}
        >
          {t('essays.submit')}
        </Button>
      </div>
    </form>
  );
}

function EssayCard({ essay }: { essay: EssayRecord }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api<void>(`/essays/${essay.id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: essaysKey }),
  });
  const retry = useMutation({
    mutationFn: () => api<EssayRecord>(`/essays/${essay.id}/retry`, { body: {} }),
    onSettled: () => qc.invalidateQueries({ queryKey: essaysKey }),
  });
  const r = essay.result;
  const max = ESSAY_CRITERIA[essay.kind].max;
  return (
    <article className="flex flex-col gap-4 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-primary">
            {t(`essays.kinds.${essay.kind}`)}
            <span className="font-normal text-ink-muted">{formatDate(essay.createdAt)}</span>
          </p>
          <h3 className="text-[1.25rem]">{essay.theme}</h3>
        </div>
        {r && (
          <Tag tone="primary">
            {t('essays.total', { score: num(essayTotal(r)), max: num(essayMaxTotal(essay.kind)) })}
          </Tag>
        )}
      </header>
      {essay.status === 'pending' && (
        <p role="status" className="flex items-center gap-2 font-semibold text-primary">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          {t('essays.grading')}
        </p>
      )}
      {essay.status === 'failed' && (
        <>
          <Alert tone="danger">
            {t('essays.failed')}{' '}
            {t(`errors.${essay.errorCode ?? 'AI_FAILED'}`, { defaultValue: '' })}
          </Alert>
          {retry.error && (
            <Alert tone="danger">
              <ErrorMessage error={retry.error} />
            </Alert>
          )}
          <div>
            <Button
              loading={retry.isPending}
              onClick={() => retry.mutate()}
              icon={<RotateCcw className="size-4" aria-hidden />}
            >
              {t('common.retry')}
            </Button>
          </div>
        </>
      )}
      {r && (
        <>
          <p>{r.summary}</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {r.criteria.map((c) => (
              <li key={c.key} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">
                    {t(`essays.criteria.${c.key as CriterionKey}`)}
                  </span>
                  <span className="text-sm">
                    {t('essays.score', { score: num(c.score), max: num(max) })}
                  </span>
                </div>
                <div
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={max}
                  aria-valuenow={c.score}
                  aria-label={t(`essays.criteria.${c.key as CriterionKey}`)}
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(c.score / max) * 100}%` }}
                  />
                </div>
                <p className="text-sm text-ink-muted">{c.comment}</p>
              </li>
            ))}
          </ul>
          {r.strengths.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="az-label">{t('essays.strengths')}</span>
              <ul className="list-disc pl-5 text-sm">
                {r.strengths.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <span className="az-label">{t('essays.improvements')}</span>
            <ul className="list-disc pl-5 text-sm">
              {r.improvements.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        </>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">{t('essays.showText')}</summary>
        <p className="mt-2 rounded bg-surface-2 px-3 py-2 text-sm whitespace-pre-line">
          {essay.text}
        </p>
      </details>
      <div>
        <Button
          variant="ghost"
          loading={remove.isPending}
          onClick={() => remove.mutate()}
          icon={<Trash2 className="size-4" aria-hidden />}
        >
          {t('essays.delete')}
        </Button>
      </div>
    </article>
  );
}

export function EssaysTab() {
  const { t } = useTranslation();
  const essays = useEssays();
  const items = essays.data?.items ?? [];
  const pending = items.some((e) => e.status === 'pending');
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-[65ch] text-ink-muted">{t('essays.intro')}</p>
      {essays.isPending && <Skeleton className="h-48 w-full" />}
      {essays.error && <ErrorState error={essays.error} onRetry={() => void essays.refetch()} />}
      {essays.data && (
        <>
          <EssayForm disabled={pending} />
          {items.length === 0 ? (
            <EmptyState
              icon={<PenLine className="size-6" />}
              title={t('essays.emptyTitle')}
              body={t('essays.emptyBody')}
            />
          ) : (
            <section aria-label={t('essays.list')} className="flex flex-col gap-5">
              <AiNotice />
              {items.map((e) => (
                <EssayCard key={e.id} essay={e} />
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
