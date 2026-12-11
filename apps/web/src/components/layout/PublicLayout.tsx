import { useTranslation } from 'react-i18next';
import { Link, Outlet } from 'react-router-dom';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { Logo } from '../Logo';
import { ThemeSwitcher } from '../ThemeSwitcher';
import { BrandPanel } from './BrandPanel';
import { LegalFooter } from './LegalFooter';
import { SkipLink } from './SkipLink';

/** Telas de acesso e documentos: painel de marca (desktop) + coluna de conteúdo. */
export function PublicLayout() {
  useTranslation();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <SkipLink />
      <BrandPanel />
      <div className="flex min-h-dvh flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-8 lg:border-b-0">
          <Link to="/" className="lg:invisible">
            <Logo />
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </header>
        <main id="main" className="flex flex-1 justify-center px-4 py-10 sm:px-8 lg:items-center">
          <div className="w-full max-w-[26rem]">
            <Outlet />
          </div>
        </main>
        <LegalFooter />
      </div>
    </div>
  );
}

/** Variante larga para leitura (políticas, termos, 404). */
export function DocumentLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link to="/">
            <Logo />
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8">
        <Outlet />
      </main>
      <LegalFooter />
    </div>
  );
}
