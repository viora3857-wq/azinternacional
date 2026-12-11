import { ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AVAILABLE_MODULES } from '../../components/layout/BrandPanel';
import { LegalFooter } from '../../components/layout/LegalFooter';
import { SkipLink } from '../../components/layout/SkipLink';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { Logo } from '../../components/Logo';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';
import { Tag } from '../../components/ui/Tag';
import { useMe } from '../../lib/queries';

const btn =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-ctl)] px-5 text-[0.95rem] font-semibold transition-colors duration-150';

/**
 * Página pública. Descreve o produto e o estado real de cada módulo:
 * nada aqui simula uma funcionalidade que ainda não existe.
 */
export function LandingPage() {
  const { t } = useTranslation();
  const me = useMe();
  const loggedIn = !!me.data;
  const modules = t('modules.items', { returnObjects: true });
  const principles = t('landing.principles', { returnObjects: true });

  useEffect(() => {
    document.title = `${t('common.appName')} · ${t('landing.title')}`;
  }, [t]);

  const ctas = loggedIn ? (
    <Link to="/dashboard" className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
      {t('nav.goToDashboard')}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  ) : (
    <>
      <Link to="/register" className={`${btn} bg-primary text-on-primary hover:bg-primary-hover`}>
        {t('landing.ctaRegister')}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
      <Link
        to="/login"
        className={`${btn} border border-line-strong bg-surface text-ink hover:bg-surface-2`}
      >
        {t('landing.ctaLogin')}
      </Link>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link to="/">
            <Logo />
          </Link>
          <nav aria-label={t('nav.main')} className="flex flex-wrap items-center gap-3">
            <LanguageSwitcher />
            <ThemeSwitcher />
            {!loggedIn && (
              <Link to="/login" className="az-link text-sm">
                {t('nav.signIn')}
              </Link>
            )}
          </nav>
        </div>
      </header>

      <main id="main" className="flex-1">
        {/* Abertura: proposta à esquerda, índice real de módulos à direita. */}
        <section className="bg-brand text-on-brand">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:py-20">
            <div className="flex flex-col gap-6">
              <p className="font-mono text-xs tracking-[0.06em] text-on-brand-muted uppercase">
                {t('landing.label')}
              </p>
              <h1 className="text-[2.5rem] leading-[1.05] sm:text-[3.25rem]">
                {t('landing.headline')}
              </h1>
              <p className="max-w-[52ch] text-lg text-on-brand-muted">{t('landing.lead')}</p>
              <div className="flex flex-wrap gap-3 pt-2 [&_a:first-child]:bg-on-brand [&_a:first-child]:text-brand">
                {ctas}
              </div>
            </div>
            <div className="self-end">
              <p className="mb-2 font-mono text-xs tracking-[0.06em] text-on-brand-muted uppercase">
                {t('modules.title')}
              </p>
              <ol className="m-0 list-none p-0">
                {modules.map((m, i) => (
                  <li
                    key={m.title}
                    className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-2 border-t border-brand-rule py-2.5 text-sm"
                  >
                    <span className="font-mono text-xs text-on-brand-muted">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span>{m.title}</span>
                    <span
                      className={`font-mono text-xs whitespace-nowrap ${i < AVAILABLE_MODULES ? '' : 'text-on-brand-muted'}`}
                    >
                      {i < AVAILABLE_MODULES ? t('modules.available') : t('modules.inDevelopment')}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* O que existe hoje: cada módulo com descrição e estado. */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            <div>
              <h2 className="text-[2rem] leading-tight">{t('landing.statusTitle')}</h2>
              <p className="mt-3 max-w-[44ch] text-ink-muted">{t('landing.statusBody')}</p>
            </div>
            <ol className="m-0 grid list-none gap-x-10 p-0 sm:grid-cols-2">
              {modules.map((m, i) => (
                <li key={m.title} className="flex flex-col gap-2 border-t border-line py-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-lg leading-snug">
                      <span className="az-num mr-2 text-sm text-ink-muted">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      {m.title}
                    </h3>
                    <Tag tone={i < AVAILABLE_MODULES ? 'success' : 'neutral'}>
                      {i < AVAILABLE_MODULES ? t('modules.available') : t('modules.inDevelopment')}
                    </Tag>
                  </div>
                  <p className="text-[0.95rem] text-ink-muted">{m.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Princípios. */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="text-[2rem] leading-tight">{t('landing.principlesTitle')}</h2>
            <ol className="mt-8 grid list-none gap-8 p-0 md:grid-cols-3">
              {principles.map((p, i) => (
                <li key={p.title} className="flex flex-col gap-2 border-t-2 border-primary pt-4">
                  <span className="az-num text-sm text-accent">{`§ ${i + 1}`}</span>
                  <h3 className="text-xl leading-snug">{p.title}</h3>
                  <p className="text-[0.95rem] text-ink-muted">{p.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Fechamento com acesso claro. */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
          <div className="grid gap-6 border-t-2 border-ink pt-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div>
              <h2 className="text-[2rem] leading-tight">{t('landing.closingTitle')}</h2>
              <p className="mt-3 max-w-[56ch] text-ink-muted">{t('landing.closingBody')}</p>
            </div>
            <div className="flex flex-wrap gap-3 [&_a:first-child]:bg-primary [&_a:first-child]:text-on-primary">
              {ctas}
            </div>
          </div>
        </section>
      </main>
      <LegalFooter />
    </div>
  );
}
