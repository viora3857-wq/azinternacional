import {
  ACHIEVEMENT_KINDS,
  achievementInputSchema,
  type AchievementInput,
  type AchievementKind,
  type AchievementRecord,
  type DocumentExtraction,
  type Relevance,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, FileBadge, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { currentLocale } from '../../i18n';
import { achievementsKey } from '../../lib/academic-queries';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const TONE: Record<Relevance, 'success' | 'warning' | 'neutral'> = {
  high: 'success',
  medium: 'warning',
  low: 'neutral',
};

const VERIFICATION_TONE = {
  requested: 'neutral',
  verified: 'success',
  rejected: 'danger',
} as const;

export type OfficialResult = NonNullable<
  Extract<DocumentExtraction, { readable: true }>['official']
>;

interface Draft {
  kind: AchievementKind;
  title: string;
  issuer: string;
  result: string;
  hours: string;
  issuedOn: string;
  relevance: Relevance | null;
  relevanceNote: string | null;
}
const EMPTY: Draft = {
  kind: 'certificate',
  title: '',
  issuer: '',
  result: '',
  hours: '',
  issuedOn: '',
  relevance: null,
  relevanceNote: null,
};
const toDraft = (d: AchievementInput): Draft => ({
  kind: d.kind,
  title: d.title,
  issuer: d.issuer ?? '',
  result: d.result ?? '',
  hours: d.hours === null ? '' : String(d.hours),
  issuedOn: d.issuedOn ?? '',
  relevance: d.relevance,
  relevanceNote: d.relevanceNote,
});

function RelevanceTag({ value }: { value: Relevance }) {
  const { t } = useTranslation();
  return <Tag tone={TONE[value]}>{t(`documents.relevance.${value}`)}</Tag>;
}

/**
 * Diplomas, certificados e resultados. A IA lê a foto e o aluno confere antes de salvar.
 * Notas de exames oficiais vão para o formulário de exames, logo abaixo na página.
 */
export function AchievementsSection({ onOfficial }: { onOfficial: (r: OfficialResult) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const inputId = useId();
  const kindId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [invalid, setInvalid] = useState<string[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  const list = useQuery({
    queryKey: achievementsKey,
    queryFn: () => api<{ items: AchievementRecord[] }>('/achievements'),
  });
  const analyze = useMutation({
    mutationFn: (file: File) =>
      api<DocumentExtraction>(`/achievements/analyze?locale=${currentLocale().slice(0, 2)}`, {
        file,
      }),
    onSuccess: (res) => {
      setInvalid([]);
      if (!res.readable) return setDraft(null);
      if (res.official) {
        setDraft(null);
        onOfficial(res.official);
      } else setDraft(toDraft(res.document));
    },
  });
  const save = useMutation({
    mutationFn: (body: AchievementInput) => api<AchievementRecord>('/achievements', { body }),
    onSuccess: async () => {
      setDraft(null);
      analyze.reset();
      await qc.invalidateQueries({ queryKey: achievementsKey });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/achievements/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: achievementsKey }),
  });

  const verify = useMutation({
    mutationFn: (id: string) => api<void>(`/achievements/${id}/verification`, { body: {} }),
    onSuccess: () => qc.invalidateQueries({ queryKey: achievementsKey }),
  });

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return setFileError(t('documents.wrongType'));
    if (file.size > MAX_BYTES) return setFileError(t('reportCard.tooBig'));
    setFileError(null);
    save.reset();
    analyze.mutate(file);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const r = achievementInputSchema.safeParse({
      ...draft,
      issuer: draft.issuer.trim() || null,
      result: draft.result.trim() || null,
      hours: draft.hours.trim() ? Number(draft.hours) : null,
      issuedOn: draft.issuedOn || null,
    });
    const errs = r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
    if (draft.issuedOn > today) errs.push('issuedOn');
    setInvalid(errs);
    if (r.success && errs.length === 0) save.mutate(r.data);
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <section aria-labelledby="documents-title" className="border-t border-line pt-6">
      <h2 id="documents-title" className="text-[1.375rem]">
        {t('documents.title')}
      </h2>
      <p className="mt-1 max-w-[62ch] text-ink-muted">{t('documents.subtitle')}</p>

      <div className="mt-4 flex flex-col gap-3 rounded-[var(--radius-panel)] border border-dashed border-line-strong p-5">
        <label htmlFor={inputId} className="font-semibold">
          {t('documents.uploadLabel')}
        </label>
        <p className="text-sm text-ink-muted">{t('documents.uploadHint')}</p>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={TYPES.join(',')}
          onChange={onFile}
          className="sr-only"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            loading={analyze.isPending}
            onClick={() => inputRef.current?.click()}
            icon={<Upload className="size-4" aria-hidden />}
          >
            {analyze.isPending ? t('documents.reading') : t('documents.read')}
          </Button>
          {!draft && (
            <Button
              variant="secondary"
              onClick={() => {
                save.reset();
                analyze.reset();
                setInvalid([]);
                setDraft(EMPTY);
              }}
            >
              {t('documents.manual')}
            </Button>
          )}
        </div>
        <p className="text-sm text-ink-muted">{t('documents.privacy')}</p>
      </div>

      <div className="mt-4 flex flex-col gap-3 empty:hidden" aria-live="polite">
        {fileError && <Alert tone="danger">{fileError}</Alert>}
        {(analyze.error ?? remove.error ?? verify.error) && (
          <Alert tone="danger">
            <ErrorMessage error={analyze.error ?? remove.error ?? verify.error} />
          </Alert>
        )}
        {analyze.data?.readable === false && (
          <Alert tone="warning">{t('documents.unreadable')}</Alert>
        )}
        {save.isSuccess && <Alert tone="success">{t('documents.saved')}</Alert>}
      </div>

      {draft && (
        <form
          onSubmit={onSubmit}
          noValidate
          aria-label={t('documents.review')}
          className="mt-6 flex flex-col gap-4 rounded-[var(--radius-panel)] border border-line bg-surface p-5"
        >
          <div>
            <h3 className="text-lg">{t('documents.review')}</h3>
            <p className="text-sm text-ink-muted">{t('documents.reviewHint')}</p>
          </div>
          {draft.relevance && (
            <>
              <AiNotice />
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <RelevanceTag value={draft.relevance} />
                {draft.relevanceNote}
              </p>
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={kindId} className="text-sm font-semibold">
                {t('documents.kind')}
              </label>
              <select
                id={kindId}
                value={draft.kind}
                onChange={(e) => set({ kind: e.target.value as AchievementKind })}
                className="min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3"
              >
                {ACHIEVEMENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`documents.kinds.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <TextField
              label={t('documents.name')}
              value={draft.title}
              maxLength={160}
              onChange={(e) => set({ title: e.target.value })}
              error={invalid.includes('title') && t('documents.nameError')}
            />
            <TextField
              label={t('documents.issuer')}
              value={draft.issuer}
              maxLength={120}
              onChange={(e) => set({ issuer: e.target.value })}
            />
            <TextField
              label={t('documents.result')}
              value={draft.result}
              maxLength={120}
              onChange={(e) => set({ result: e.target.value })}
            />
            <TextField
              label={t('documents.hours')}
              inputMode="numeric"
              value={draft.hours}
              onChange={(e) => set({ hours: e.target.value })}
              error={invalid.includes('hours') && t('documents.hoursError')}
            />
            <TextField
              label={t('documents.issuedOn')}
              type="date"
              max={today}
              value={draft.issuedOn}
              onChange={(e) => set({ issuedOn: e.target.value })}
              error={invalid.includes('issuedOn') && t('documents.dateError')}
            />
          </div>
          {save.error && (
            <Alert tone="danger">
              <ErrorMessage error={save.error} />
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>
              {t('documents.save')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDraft(null);
                analyze.reset();
              }}
            >
              {t('documents.cancel')}
            </Button>
          </div>
        </form>
      )}

      <div className="mt-6">
        {list.isPending && <Skeleton className="h-24 w-full" />}
        {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.data?.items.length === 0 && (
          <EmptyState
            icon={<FileBadge className="size-6" />}
            title={t('documents.emptyTitle')}
            body={t('documents.emptyBody')}
          />
        )}
        {list.data && list.data.items.length > 0 && (
          <p className="mb-3 max-w-[70ch] text-sm text-ink-muted">{t('documents.askNote')}</p>
        )}
        {list.data && list.data.items.length > 0 && (
          <ul className="m-0 flex list-none flex-col p-0">
            {list.data.items.map((a) => (
              <li
                key={a.id}
                className="flex items-start justify-between gap-3 border-t border-line py-4"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{a.title}</span>
                    {a.relevance && <RelevanceTag value={a.relevance} />}
                    {a.verification !== 'none' && (
                      <Tag tone={VERIFICATION_TONE[a.verification]}>
                        {t(`documents.verification.${a.verification}`)}
                      </Tag>
                    )}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {[
                      t(`documents.kinds.${a.kind}`),
                      a.issuer,
                      a.result,
                      a.hours && t('documents.hoursValue', { n: a.hours }),
                      a.issuedOn && formatDate(`${a.issuedOn}T12:00:00Z`),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {a.relevanceNote && <p className="text-sm">{a.relevanceNote}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end">
                  {(a.verification === 'none' || a.verification === 'rejected') && (
                    <Button
                      variant="ghost"
                      onClick={() => verify.mutate(a.id)}
                      loading={verify.isPending && verify.variables === a.id}
                      icon={<BadgeCheck className="size-4" aria-hidden />}
                      aria-label={t('documents.askAria', { title: a.title })}
                    >
                      {t('documents.ask')}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    onClick={() => remove.mutate(a.id)}
                    loading={remove.isPending && remove.variables === a.id}
                    icon={<Trash2 className="size-4" aria-hidden />}
                    aria-label={t('documents.deleteAria', { title: a.title })}
                  >
                    {t('profile.delete')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
