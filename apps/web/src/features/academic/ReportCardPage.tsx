import {
  analyzeReportCard,
  reportCardSaveSchema,
  type ReportCardAnalysis,
  type ReportCardRecord,
  type ReportCardSubject,
  type Strength,
} from '@az/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileImage, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { Tag } from '../../components/ui/Tag';
import { TextField } from '../../components/ui/TextField';
import { api } from '../../lib/api';
import { reportCardsKey, useReportCards, type SavedCard } from '../../lib/academic-queries';
import { formatDate } from '../../lib/format';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface Draft {
  scaleMax: number;
  terms: number;
  subjects: ReportCardSubject[];
}
type Analyzed =
  { readable: false } | { readable: true; extraction: Draft; analysis: ReportCardAnalysis };
const STRENGTH_TONE: Record<Strength, 'success' | 'warning' | 'danger'> = {
  strong: 'success',
  medium: 'warning',
  weak: 'danger',
};

export function StrengthTag({ value }: { value: Strength | null }) {
  const { t } = useTranslation();
  if (!value) return <span className="text-ink-muted">—</span>;
  return <Tag tone={STRENGTH_TONE[value]}>{t(`reportCard.${value}`)}</Tag>;
}

const fmt = (n: number | null) => (n === null ? '—' : String(Math.round(n * 100) / 100));

export function ReportCardPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [label, setLabel] = useState('');
  const [labelInvalid, setLabelInvalid] = useState(false);
  const cards = useReportCards();

  const analyze = useMutation({
    mutationFn: (file: File) => api<Analyzed>('/report-cards/analyze', { file }),
    onSuccess: (res) => setDraft(res.readable ? res.extraction : null),
  });
  const save = useMutation({
    mutationFn: (body: object) => api<ReportCardRecord>('/report-cards', { body }),
    onSuccess: async () => {
      setDraft(null);
      setLabel('');
      analyze.reset();
      await qc.invalidateQueries({ queryKey: reportCardsKey });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/report-cards/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportCardsKey }),
  });

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return setFileError(t('reportCard.wrongType'));
    if (file.size > MAX_BYTES) return setFileError(t('reportCard.tooBig'));
    setFileError(null);
    save.reset();
    analyze.mutate(file);
  }

  function setGrade(si: number, gi: number, raw: string) {
    if (!draft) return;
    const value = raw.trim() === '' ? null : Number(raw.replace(',', '.'));
    const subjects = draft.subjects.map((s, i) =>
      i === si
        ? {
            ...s,
            grades: s.grades.map((g, j) => (j === gi ? (Number.isFinite(value) ? value : g) : g)),
          }
        : s,
    );
    setDraft({ ...draft, subjects });
  }

  function onSave(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const parsed = reportCardSaveSchema.safeParse({ ...draft, label });
    setLabelInvalid(!label.trim());
    if (!parsed.success) return;
    save.mutate(parsed.data);
  }

  const live = draft ? analyzeReportCard(draft) : null;

  return (
    <>
      <PageTitle text={t('reportCard.title')} subtitle={t('reportCard.subtitle')} />

      <section
        aria-labelledby="upload-title"
        className="flex flex-col gap-4 border-t border-line pt-6"
      >
        <h2 id="upload-title" className="sr-only">
          {t('reportCard.uploadLabel')}
        </h2>
        <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-dashed border-line-strong p-6">
          <label htmlFor={inputId} className="flex items-center gap-2 font-semibold">
            <FileImage className="size-5 text-primary" aria-hidden />
            {t('reportCard.uploadLabel')}
          </label>
          <p className="text-sm text-ink-muted">{t('reportCard.uploadHint')}</p>
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={TYPES.join(',')}
            onChange={onFile}
            className="sr-only"
          />
          <Button
            className="w-fit"
            loading={analyze.isPending}
            onClick={() => inputRef.current?.click()}
            icon={<Upload className="size-4" aria-hidden />}
          >
            {analyze.isPending ? t('reportCard.analyzing') : t('reportCard.analyze')}
          </Button>
          <p className="text-sm text-ink-muted">{t('reportCard.photoPrivacy')}</p>
        </div>
        {fileError && <Alert tone="danger">{fileError}</Alert>}
        {analyze.error && (
          <Alert tone="danger">
            <ErrorMessage error={analyze.error} />
          </Alert>
        )}
        {analyze.data && !analyze.data.readable && (
          <Alert tone="warning">{t('reportCard.unreadable')}</Alert>
        )}
        {save.isSuccess && <Alert tone="success">{t('reportCard.saved')}</Alert>}
      </section>

      {draft && live && (
        <form
          onSubmit={onSave}
          noValidate
          className="mt-10 flex flex-col gap-5 border-t border-line pt-6"
        >
          <div>
            <h2 className="text-[1.375rem]">{t('reportCard.reviewTitle')}</h2>
            <p className="mt-1 text-ink-muted">{t('reportCard.reviewBody')}</p>
          </div>
          <AiNotice />
          <p className="az-label">{t('reportCard.scale', { max: draft.scaleMax })}</p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="az-label border-b border-line-strong px-2 py-2 text-left">
                    {t('reportCard.subject')}
                  </th>
                  {Array.from({ length: draft.terms }, (_, i) => (
                    <th
                      key={i}
                      className="az-label border-b border-line-strong px-2 py-2 text-right whitespace-nowrap"
                    >
                      {t('reportCard.term', { n: i + 1 })}
                    </th>
                  ))}
                  <th className="az-label border-b border-line-strong px-2 py-2 text-right">
                    {t('reportCard.average')}
                  </th>
                  <th className="az-label border-b border-line-strong px-2 py-2 text-left">
                    {t('reportCard.strength')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {draft.subjects.map((s, si) => (
                  <tr key={s.name}>
                    <td className="border-b border-line px-2 py-2">{s.name}</td>
                    {s.grades.map((g, gi) => (
                      <td key={gi} className="border-b border-line px-1 py-1 text-right">
                        <input
                          aria-label={t('reportCard.gradeAria', { subject: s.name, n: gi + 1 })}
                          inputMode="decimal"
                          defaultValue={g ?? ''}
                          onBlur={(e) => setGrade(si, gi, e.target.value)}
                          className="az-num w-16 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-2 py-1 text-right"
                        />
                      </td>
                    ))}
                    <td className="az-num border-b border-line px-2 py-2 text-right">
                      {fmt(live.subjects[si]!.average)}
                    </td>
                    <td className="border-b border-line px-2 py-2">
                      <StrengthTag value={live.subjects[si]!.strength} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <span className="az-label mr-2">{t('reportCard.overall')}</span>
            <span className="az-num text-lg">{fmt(live.overall)}</span>
          </p>
          <TextField
            label={t('reportCard.labelField')}
            hint={t('reportCard.labelHint')}
            maxLength={60}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            error={labelInvalid ? t('validation.accept') : undefined}
            className="max-w-sm"
          />
          {save.error && (
            <Alert tone="danger">
              <ErrorMessage error={save.error} />
            </Alert>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={save.isPending}>
              {t('reportCard.save')}
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {t('reportCard.discard')}
            </Button>
          </div>
        </form>
      )}

      <section aria-labelledby="history-title" className="mt-12 border-t border-line pt-6">
        <h2 id="history-title" className="mb-4 text-[1.375rem]">
          {t('reportCard.historyTitle')}
        </h2>
        {cards.isPending && (
          <div className="flex flex-col gap-3" aria-hidden="true">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {cards.error && <ErrorState error={cards.error} onRetry={() => void cards.refetch()} />}
        {cards.data && cards.data.items.length === 0 && (
          <EmptyState
            icon={<FileImage className="size-6" />}
            title={t('reportCard.emptyTitle')}
            body={t('reportCard.emptyBody')}
          />
        )}
        {cards.data && cards.data.items.length > 0 && (
          <ol className="m-0 flex list-none flex-col gap-8 p-0">
            {cards.data.items.map((c) => (
              <li key={c.id}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
                  <h3 className="text-lg">{c.label}</h3>
                  <span className="flex items-center gap-3">
                    <span className="az-num text-xs text-ink-muted">{formatDate(c.createdAt)}</span>
                    <Button
                      variant="ghost"
                      onClick={() => remove.mutate(c.id)}
                      icon={<Trash2 className="size-4" aria-hidden />}
                    >
                      {t('reportCard.delete')}
                    </Button>
                  </span>
                </div>
                <ReportCardTable card={c} />
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

export function ReportCardTable({ card }: { card: SavedCard }) {
  const { t } = useTranslation();
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="az-label border-b border-line-strong px-2 py-2 text-left">
              {t('reportCard.subject')}
            </th>
            {Array.from({ length: card.terms }, (_, i) => (
              <th
                key={i}
                className="az-label border-b border-line-strong px-2 py-2 text-right whitespace-nowrap"
              >
                {t('reportCard.term', { n: i + 1 })}
              </th>
            ))}
            <th className="az-label border-b border-line-strong px-2 py-2 text-right">
              {t('reportCard.average')}
            </th>
            <th className="az-label border-b border-line-strong px-2 py-2 text-right">
              {t('reportCard.rank')}
            </th>
            <th className="az-label border-b border-line-strong px-2 py-2 text-left">
              {t('reportCard.strength')}
            </th>
          </tr>
        </thead>
        <tbody>
          {card.analysis.subjects.map((s) => (
            <tr key={s.name}>
              <td className="border-b border-line px-2 py-2">{s.name}</td>
              {s.grades.map((g, i) => (
                <td key={i} className="az-num border-b border-line px-2 py-2 text-right">
                  {fmt(g)}
                </td>
              ))}
              <td className="az-num border-b border-line px-2 py-2 text-right">{fmt(s.average)}</td>
              <td className="az-num border-b border-line px-2 py-2 text-right">{s.rank ?? '—'}</td>
              <td className="border-b border-line px-2 py-2">
                <StrengthTag value={s.strength} />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="az-label px-2 py-2" colSpan={card.terms + 1}>
              {t('reportCard.overall')}
            </td>
            <td className="az-num px-2 py-2 text-right font-medium">
              {fmt(card.analysis.overall)}
            </td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
