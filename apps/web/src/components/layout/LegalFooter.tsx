import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Wordmark } from '../Logo';

export function LegalFooter() {
  const { t } = useTranslation();
  return (
    <footer className="border-t border-line px-4 py-5 text-sm text-ink-muted sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
        <span className="inline-flex items-center gap-3">
          <Wordmark className="h-3.5 w-auto" />
          <span className="font-mono text-xs">{t('brand.meaning')}</span>
        </span>
        <nav aria-label={t('nav.footer')} className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/privacy" className="underline underline-offset-4 hover:text-ink">
            {t('nav.privacy')}
          </Link>
          <Link to="/terms" className="underline underline-offset-4 hover:text-ink">
            {t('nav.terms')}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
