import {
  COST_HORIZONS,
  estimateCost,
  universitySearchSchema,
  type ProbabilityResult,
  type University,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkCheck, BookmarkPlus, GraduationCap, Search, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { TextField } from '../../components/ui/TextField';
import { Tooltip } from '../../components/ui/Tooltip';
import { currentLocale } from '../../i18n';
import { savedUniversitiesKey as savedKey } from '../../lib/academic-queries';
import { api } from '../../lib/api';

interface SavedItem {
  id: string;
  university: University;
  probability: ProbabilityResult;
}
const TAGS = { pt: 'pt-BR', en: 'en-US', es: 'es' } as const;

function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat(TAGS[currentLocale()], { style: 'currency', currency }).format(
      value,
    );
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

function TuitionText({ u }: { u: University }) {
  const { t } = useTranslation();
  if (u.tuition.kind === 'free') return <>{t('universities.free')}</>;
  if (u.tuition.kind === 'not_found') return <>{t('universities.notFound')}</>;
  const value = money(u.tuition.amount, u.tuition.currency);
  return (
    <>
      {u.tuition.period === 'month'
        ? t('universities.perMonth', { value })
        : t('universities.perYear', { value })}
    </>
  );
}

function Facts({ u }: { u: University }) {
  const { t } = useTranslation();
  const rows: [string, React.ReactNode][] = [
    [
      t('universities.cutoff'),
      u.cutoff ? (
        <span className="az-num">{`${u.cutoff.value} · ${u.cutoff.exam}`}</span>
      ) : (
        t('universities.unknown')
      ),
    ],
    [t('universities.tuition'), <TuitionText key="t" u={u} />],
    [
      t('universities.duration'),
      u.durationYears ? t('universities.years', { n: u.durationYears }) : t('universities.unknown'),
    ],
    [
      t('universities.difficulty'),
      <span key="d" className="az-num">
        {t('universities.difficultyValue', { n: u.difficulty })}
      </span>,
    ],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-[var(--radius-ctl)] bg-surface-2 px-3 py-2.5">
            <dt className="az-label">{k}</dt>
            <dd className="mt-1 text-[0.95rem] font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      {u.subjects.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="az-label">{t('universities.subjects')}</span>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {u.subjects.map((sub) => (
              <li
                key={sub}
                className="rounded-full border border-line-strong px-2.5 py-0.5 text-sm"
              >
                {sub}
              </li>
            ))}
          </ul>
        </div>
      )}
      {u.studentProfile && (
        <details className="group text-sm">
          <summary className="az-link w-fit cursor-pointer list-none">
            {t('universities.studentProfile')}
          </summary>
          <p className="mt-2 max-w-[65ch] text-ink-muted">{u.studentProfile}</p>
        </details>
      )}
    </>
  );
}

function UniHeader({ u }: { u: University }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-semibold text-primary">{u.name}</p>
      <h3 className="mt-0.5 text-xl leading-snug">{u.course}</h3>
      <p className="mt-0.5 text-sm text-ink-muted">
        {[u.city, u.country].filter(Boolean).join(', ')}
      </p>
    </div>
  );
}

function ProbabilityExplain({ p }: { p: ProbabilityResult }) {
  const { t } = useTranslation();
  const pct = (v: number | undefined) => Math.round((v ?? 0) * 100);
  return (
    <span className="flex flex-col gap-1.5">
      <span>{t('universities.explainIntro')}</span>
      {p.steps.map((s, i) => {
        const kind = s.kind ?? '';
        let text: string;
        if (s.key === 'missing') {
          text =
            s.kind === 'TOEFL'
              ? t('universities.explainMissingLanguage')
              : t('universities.explainMissing', { kind });
        } else if (s.key === 'expired') text = t('universities.explainExpired', { kind });
        else if (s.key === 'normalized')
          text = t('universities.explainNormalized', { kind, value: pct(s.value) });
        else if (s.key === 'strength')
          text = t('universities.explainStrength', { value: pct(s.value) });
        else if (s.key === 'required')
          text = t('universities.explainRequired', { value: pct(s.value) });
        else text = t('universities.explainResult', { value: s.value });
        return (
          <span key={i} className="az-num text-xs">
            {text}
          </span>
        );
      })}
    </span>
  );
}

function CostTable({ u }: { u: University }) {
  const { t } = useTranslation();
  const est = estimateCost(u.tuition, u.durationYears);
  if (est.kind === 'free') return <p className="text-sm text-success">{t('cost.freeNote')}</p>;
  if (est.kind === 'not_found')
    return <p className="text-sm text-ink-muted">{t('cost.notFoundNote')}</p>;
  const label = {
    '3m': t('cost.m3'),
    '6m': t('cost.m6'),
    '1y': t('cost.y1'),
    full: t('cost.full'),
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="az-label pb-2 text-left">{t('cost.title')}</caption>
        <thead>
          <tr>
            {COST_HORIZONS.map((h) => (
              <th
                key={h}
                className="az-label border-b border-line-strong px-2 py-2 text-right whitespace-nowrap"
              >
                {label[h]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {COST_HORIZONS.map((h) => {
              const v = est.values[h];
              return (
                <td
                  key={h}
                  className="az-num border-b border-line px-2 py-2 text-right whitespace-nowrap"
                >
                  {v === null ? t('cost.unknownDuration') : money(v, est.currency)}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
      <p className="mt-1 text-xs text-ink-muted">{t('cost.body')}</p>
    </div>
  );
}

export function UniversitiesPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const destId = useId();
  const [query, setQuery] = useState('');
  const [destination, setDestination] = useState<'any' | 'brazil' | 'abroad'>('any');
  const [invalid, setInvalid] = useState(false);

  const saved = useQuery({
    queryKey: savedKey,
    queryFn: () => api<{ items: SavedItem[] }>('/universities/saved'),
  });
  const search = useMutation({
    mutationFn: (body: object) => api<{ results: University[] }>('/universities/search', { body }),
  });
  const follow = useMutation({
    mutationFn: (university: University) =>
      api<{ id: string }>('/universities/saved', { body: { university } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedKey }),
  });
  const unfollow = useMutation({
    mutationFn: (id: string) => api<void>(`/universities/saved/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedKey }),
  });

  const followedKeys = new Set(
    saved.data?.items.map((s) => `${s.university.name}|${s.university.course}`),
  );

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const r = universitySearchSchema.safeParse({ query, destination, locale: currentLocale() });
    setInvalid(!r.success);
    if (r.success) search.mutate(r.data);
  }

  return (
    <>
      <PageTitle text={t('universities.title')} subtitle={t('universities.subtitle')} />

      <section aria-labelledby="saved-title" className="border-t border-line pt-6">
        <h2 id="saved-title" className="mb-4 text-[1.375rem]">
          {t('universities.savedTitle')}
        </h2>
        {saved.isPending && <Skeleton className="h-28 w-full" />}
        {saved.error && <ErrorState error={saved.error} onRetry={() => void saved.refetch()} />}
        {saved.data && saved.data.items.length === 0 && (
          <EmptyState
            icon={<GraduationCap className="size-6" />}
            title={t('universities.savedEmpty')}
          />
        )}
        {saved.data && saved.data.items.length > 0 && (
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {saved.data.items.map((s) => (
              <li
                key={s.id}
                className="flex flex-col gap-5 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6"
              >
                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                  <UniHeader u={s.university} />
                  <div className="flex flex-col items-start gap-1 md:items-end">
                    <span className="az-label">{t('universities.probability')}</span>
                    <span
                      className="font-display text-[2.5rem] leading-none"
                      data-testid="probability"
                    >
                      {s.probability.percent === null ? '???' : `${s.probability.percent}%`}
                    </span>
                    <Tooltip label={t('universities.howCalculated')}>
                      <ProbabilityExplain p={s.probability} />
                    </Tooltip>
                    {s.probability.percent === null && (
                      <Link to="/profile" className="az-link text-sm">
                        {t('universities.goProfile')}
                      </Link>
                    )}
                  </div>
                </div>
                <Facts u={s.university} />
                <CostTable u={s.university} />
                <Button
                  variant="ghost"
                  className="w-fit"
                  onClick={() => unfollow.mutate(s.id)}
                  icon={<Trash2 className="size-4" aria-hidden />}
                >
                  {t('universities.remove')}
                </Button>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="search-title" className="mt-12 border-t border-line pt-6">
        <h2 id="search-title" className="mb-4 text-[1.375rem]">
          {t('universities.search')}
        </h2>
        <form
          onSubmit={onSearch}
          noValidate
          className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
        >
          <TextField
            label={t('universities.query')}
            hint={t('universities.queryHint')}
            value={query}
            maxLength={120}
            onChange={(e) => setQuery(e.target.value)}
            error={invalid ? t('errors.VALIDATION_FAILED') : undefined}
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={destId} className="text-sm font-semibold">
              {t('universities.destination')}
            </label>
            <select
              id={destId}
              value={destination}
              onChange={(e) => setDestination(e.target.value as typeof destination)}
              className="min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3"
            >
              <option value="any">{t('universities.any')}</option>
              <option value="brazil">{t('universities.brazil')}</option>
              <option value="abroad">{t('universities.abroad')}</option>
            </select>
          </div>
          <Button
            type="submit"
            loading={search.isPending}
            icon={<Search className="size-4" aria-hidden />}
          >
            {search.isPending ? t('universities.searching') : t('universities.search')}
          </Button>
        </form>

        <div className="mt-6 flex flex-col gap-4" aria-live="polite">
          {search.isPending && (
            <div className="flex flex-col gap-3" aria-hidden="true">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          )}
          {search.error && (
            <Alert tone="danger">
              <ErrorMessage error={search.error} />
            </Alert>
          )}
          {search.data && (
            <>
              <AiNotice />
              {search.data.results.length === 0 && (
                <p className="text-ink-muted">{t('universities.noResults')}</p>
              )}
              <ol className="m-0 flex list-none flex-col gap-4 p-0">
                {search.data.results.map((u) => {
                  const isFollowed = followedKeys.has(`${u.name}|${u.course}`);
                  return (
                    <li
                      key={`${u.name}|${u.course}`}
                      className="flex flex-col gap-4 rounded-[var(--radius-ctl)] border border-line bg-surface p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <UniHeader u={u} />
                        <Button
                          variant={isFollowed ? 'ghost' : 'secondary'}
                          disabled={isFollowed}
                          loading={follow.isPending && follow.variables === u}
                          onClick={() => follow.mutate(u)}
                          icon={
                            isFollowed ? (
                              <BookmarkCheck className="size-4" aria-hidden />
                            ) : (
                              <BookmarkPlus className="size-4" aria-hidden />
                            )
                          }
                        >
                          {isFollowed ? t('universities.following') : t('universities.follow')}
                        </Button>
                      </div>
                      <Facts u={u} />
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      </section>
    </>
  );
}
