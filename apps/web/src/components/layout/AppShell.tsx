import type { Me } from '@az/shared';
import { LayoutDashboard, LogOut, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { usePersistLocale, useSignOut } from '../../lib/session-hooks';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { Logo, Seal } from '../Logo';
import { LegalFooter } from './LegalFooter';
import { SkipLink } from './SkipLink';

/**
 * Área logada. Desktop: menu lateral fixo, agrupado pela jornada do aluno.
 * Celular: barra curta no topo e abas embaixo, ao alcance do polegar.
 * Só entram itens que existem de verdade; módulos futuros aparecem quando forem lançados.
 */
export function AppShell({ me }: { me: Me }) {
  const { t } = useTranslation();
  const signOut = useSignOut();
  const persistLocale = usePersistLocale();

  const links = [
    { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <SkipLink />

      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 border-r border-line px-4 py-6 lg:flex">
        <Link to="/dashboard" className="px-2">
          <Logo />
        </Link>
        <nav aria-label={t('nav.main')}>
          <p className="az-label px-2 pb-2">{t('nav.account')}</p>
          <ul className="flex flex-col gap-0.5">
            {links.map(({ to, label, icon: Icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    `flex min-h-10 items-center gap-3 rounded-[var(--radius-ctl)] px-2.5 text-[0.95rem] font-semibold transition-colors duration-150 ${
                      isActive
                        ? 'bg-surface-2 text-ink shadow-[inset_3px_0_0_var(--az-primary)]'
                        : 'text-ink-muted hover:bg-surface-2 hover:text-ink'
                    }`
                  }
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto flex flex-col gap-3 border-t border-line px-2 pt-4">
          <p className="truncate text-sm text-ink" title={me.email}>
            {me.displayName ?? me.email}
          </p>
          <LanguageSwitcher onPersist={persistLocale} />
          <button
            type="button"
            onClick={() => signOut.mutate()}
            disabled={signOut.isPending}
            className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-ink-muted hover:text-ink"
          >
            <LogOut className="size-4" aria-hidden />
            {t('common.signOut')}
          </button>
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col pb-16 lg:pb-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-bg/95 px-4 py-2.5 backdrop-blur lg:hidden">
          <Link to="/dashboard" aria-label={t('common.appName')}>
            <Seal className="size-8" />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher onPersist={persistLocale} />
            <button
              type="button"
              onClick={() => signOut.mutate()}
              disabled={signOut.isPending}
              className="inline-flex size-11 items-center justify-center rounded-[var(--radius-ctl)] text-ink-muted hover:bg-surface-2 hover:text-ink"
            >
              <LogOut className="size-5" aria-hidden />
              <span className="sr-only">{t('common.signOut')}</span>
            </button>
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 sm:py-12">
          <Outlet />
        </main>
        <LegalFooter />
      </div>

      <nav
        aria-label={t('nav.main')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-2">
          {links.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                    isActive
                      ? 'text-primary shadow-[inset_0_2px_0_var(--az-primary)]'
                      : 'text-ink-muted'
                  }`
                }
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
