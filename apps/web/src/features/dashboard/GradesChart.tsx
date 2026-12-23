import type { ReportCardAnalysis } from '@az/shared';
import { useTranslation } from 'react-i18next';
import { currentLocale } from '../../i18n';

const num = (n: number) =>
  new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 }).format(n);

/**
 * Média por matéria em barras, da mais baixa para a mais alta, com a variação entre
 * a primeira e a última nota. Todo valor também está em texto: a barra é reforço visual.
 */
export function GradesChart({ card }: { card: { analysis: ReportCardAnalysis } }) {
  const { t } = useTranslation();
  const { scaleMax, subjects } = card.analysis;
  const rows = subjects
    .flatMap((s) => {
      if (s.average === null) return [];
      const present = s.grades.filter((g): g is number => g !== null);
      const delta =
        present.length > 1 ? Math.round((present.at(-1)! - present[0]!) * 10) / 10 : null;
      return [{ name: s.name, average: s.average, delta }];
    })
    .sort((a, b) => a.average - b.average);

  const deltaText = (d: number) =>
    d > 0
      ? t('dashboard.deltaUp', { n: num(d) })
      : d < 0
        ? t('dashboard.deltaDown', { n: num(-d) })
        : t('dashboard.deltaSame');

  return (
    <figure className="m-0">
      <figcaption className="mb-4 text-sm text-ink-muted">
        {t('dashboard.chartNote', { max: num(scaleMax) })}
      </figcaption>
      <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
        {rows.map((r) => (
          <li key={r.name} title={`${r.name}: ${num(r.average)}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span>{r.name}</span>
              <span className="flex shrink-0 items-baseline gap-3">
                {r.delta !== null && (
                  <span className="text-sm text-ink-muted">{deltaText(r.delta)}</span>
                )}
                <span className="az-num font-semibold">{num(r.average)}</span>
              </span>
            </div>
            <div className="mt-1.5 h-2.5 bg-surface-2" aria-hidden>
              <div
                className="h-full rounded-r-[4px] bg-primary"
                style={{ width: `${Math.min(100, (r.average / scaleMax) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      {rows.some((r) => r.delta !== null) && (
        <p className="mt-4 text-sm text-ink-muted">{t('dashboard.deltaNote')}</p>
      )}
    </figure>
  );
}
