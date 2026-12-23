import { ArrowRight } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LegalFooter } from '../../components/layout/LegalFooter';
import { SkipLink } from '../../components/layout/SkipLink';
import { LanguageSwitcher } from '../../components/LanguageSwitcher';
import { Logo } from '../../components/Logo';
import { ThemeSwitcher } from '../../components/ThemeSwitcher';
import { useMe } from '../../lib/queries';

const btn =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--radius-ctl)] px-5 text-[0.95rem] font-semibold transition-colors duration-150';

/** E-mail público para escolas interessadas. Sem ele configurado, o botão não aparece. */
const CONTACT_EMAIL = String(import.meta.env.VITE_CONTACT_EMAIL ?? '').trim();

function Shot({ src, alt }: { src: string; alt: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={1600}
      height={1100}
      loading="lazy"
      className="h-auto w-full rounded-[var(--radius-panel)] border border-line-strong"
    />
  );
}

/**
 * Página pública. As imagens são telas reais do sistema com dados fictícios, e a página diz isso.
 */
export function LandingPage() {
  const { t } = useTranslation();
  const me = useMe();
  const loggedIn = !!me.data;
  const modules = t('modules.items', { returnObjects: true });
  const schoolItems = t('landing.schoolItems', { returnObjects: true });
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

  const schoolCta = CONTACT_EMAIL && (
    <a
      href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(t('landing.mailSubject'))}`}
      className={`${btn} border border-line-strong bg-surface text-ink hover:bg-surface-2`}
    >
      {t('landing.ctaSchool')}
    </a>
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
        {/* Abertura: proposta à esquerda, tela do painel à direita. */}
        <section className="bg-brand text-on-brand">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-8 lg:grid-cols-2 lg:py-20">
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
            <figure className="m-0 self-center">
              <Shot src="/shots/dashboard.webp" alt={t('landing.shotDashboard')} />
              <figcaption className="mt-2 text-sm text-on-brand-muted">
                {t('landing.shotNote')}
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Ferramentas do aluno. */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            <div>
              <h2 className="text-[2rem] leading-tight">{t('landing.statusTitle')}</h2>
              <p className="mt-3 max-w-[44ch] text-ink-muted">{t('landing.statusBody')}</p>
            </div>
            <ul className="m-0 grid list-none gap-x-10 p-0 sm:grid-cols-2">
              {modules.map((m) => (
                <li key={m.title} className="flex flex-col gap-2 border-t border-line py-5">
                  <h3 className="text-lg leading-snug">{m.title}</h3>
                  <p className="text-[0.95rem] text-ink-muted">{m.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <Shot src="/shots/study.webp" alt={t('landing.shotStudy')} />
          <div>
            <h2 className="text-[2rem] leading-tight">{t('landing.studyTitle')}</h2>
            <p className="mt-3 max-w-[48ch] text-ink-muted">{t('landing.studyBody')}</p>
          </div>
        </section>

        {/* O que a coordenação vê. */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex flex-col items-start gap-4">
            <h2 className="text-[2rem] leading-tight">{t('landing.schoolTitle')}</h2>
            <p className="max-w-[48ch] text-ink-muted">{t('landing.schoolBody')}</p>
            <ul className="m-0 flex list-none flex-col p-0">
              {schoolItems.map((text) => (
                <li key={text} className="border-t border-line py-3">
                  {text}
                </li>
              ))}
            </ul>
            {schoolCta}
          </div>
          <Shot src="/shots/school.webp" alt={t('landing.shotSchool')} />
        </section>

        {/* Princípios. */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="text-[2rem] leading-tight">{t('landing.principlesTitle')}</h2>
            <ol className="mt-8 grid list-none gap-8 p-0 md:grid-cols-3">
              {principles.map((p, i) => (
                <li key={p.title} className="flex flex-col gap-2 border-t-2 border-primary pt-4">
                  <span className="az-num text-sm text-ink-muted">{`§ ${i + 1}`}</span>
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
