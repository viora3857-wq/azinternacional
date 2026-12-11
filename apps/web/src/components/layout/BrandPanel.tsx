import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Logo } from '../Logo';

/** Quantos módulos já estão disponíveis (os primeiros da lista). Atualize quando uma fase entrar no ar. */
export const AVAILABLE_MODULES = 1;

/**
 * Índice de módulos com o estado real de cada um. É informação, não enfeite:
 * mostra o que existe e o que está em desenvolvimento.
 */
export function ModuleIndex({ tone = 'brand' }: { tone?: 'brand' | 'page' }) {
  const { t } = useTranslation();
  const items = t('modules.items', { returnObjects: true });
  const rule = tone === 'brand' ? 'border-brand-rule' : 'border-line';
  const muted = tone === 'brand' ? 'text-on-brand-muted' : 'text-ink-muted';
  return (
    <ol className="m-0 list-none p-0 text-sm">
      {items.map((m, i) => (
        <li
          key={m.title}
          className={`grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-2 border-t py-2.5 ${rule}`}
        >
          <span className={`font-mono text-xs ${muted}`}>{String(i + 1).padStart(2, '0')}</span>
          <span>{m.title}</span>
          <span
            className={`font-mono text-xs whitespace-nowrap ${i < AVAILABLE_MODULES ? '' : muted}`}
          >
            {i < AVAILABLE_MODULES ? t('modules.available') : t('modules.inDevelopment')}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <aside className="hidden bg-brand p-10 text-on-brand lg:flex lg:flex-col lg:justify-between lg:gap-10">
      <div className="flex flex-col gap-2">
        <Link to="/" className="w-fit">
          <Logo inverted />
        </Link>
        <p className="font-mono text-xs text-on-brand-muted">{t('brand.meaning')}</p>
      </div>
      <p className="max-w-md font-display text-[2.25rem] leading-[1.1] tracking-[-0.015em]">
        {t('brand.statement')}
      </p>
      <div>
        <p className="mb-2 font-mono text-xs tracking-[0.06em] text-on-brand-muted uppercase">
          {t('modules.title')}
        </p>
        <ModuleIndex />
      </div>
    </aside>
  );
}
