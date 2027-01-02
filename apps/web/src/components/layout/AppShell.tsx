import { isStaff, type Me } from '@az/shared';
import {
  Award,
  CalendarRange,
  ClipboardCheck,
  Compass,
  FileImage,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Settings,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { usePersistLocale, useSignOut } from '../../lib/session-hooks';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { Logo, Wordmark } from '../Logo';
import { SchoolLogo } from '../SchoolLogo';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { DemoBanner } from './DemoBanner';
import { LegalFooter } from './LegalFooter';
import { SkipLink } from './SkipLink';

/** Abas fixas no celular; o resto fica em "Mais". */
const MOBILE_TABS = ['/dashboard', '/report-card', '/study', '/exams'];

/**
 * Área logada. Desktop: menu lateral fixo, agrupado pela jornada do aluno.
 * Celular: barra curta no topo e abas embaixo, ao alcance do polegar.
 * Só entram itens que existem de verdade; módulos futuros aparecem quando forem lançados.
 */
export function AppShell({ me }: { me: Me }) {
  const { t } = useTranslation();
  const signOut = useSignOut();
  const persistLocale = usePersistLocale();

  const groups = [
    {
      label: t('nav.journey'),
      links: [
        { to: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard },
        { to: '/report-card', label: t('nav.reportCard'), icon: FileImage },
        { to: '/universities', label: t('nav.universities'), icon: GraduationCap },
        {
          to: '/study',
          label: t('nav.study'),
          short: t('nav.studyShort'),
          icon: CalendarRange,
        },
        { to: '/exams', label: t('nav.exams'), short: t('nav.examsShort'), icon: ClipboardCheck },
        { to: '/guidance', label: t('nav.guidance'), short: t('nav.guidanceShort'), icon: Compass },
        { to: '/profile', label: t('nav.profile'), short: t('nav.profileShort'), icon: Award },
      ],
    },
    {
      label: t('nav.account'),
      links: [
        // Só para equipe da escola e dono; o servidor confere o papel em toda rota.
        ...(isStaff(me.role)
          ? [
              {
                to: '/admin',
                label: me.role === 'teacher' ? t('admin.teacherTitle') : t('nav.admin'),
                short: t('nav.adminShort'),
                icon: ShieldCheck,
              },
            ]
          : []),
        {
          to: '/settings',
          label: t('nav.settings'),
          short: t('nav.settingsShort'),
          icon: Settings,
        },
      ],
    },
  ];
  const links = groups.flatMap((g) => g.links);
  const tabs = links.filter((l) => MOBILE_TABS.includes(l.to));
  const rest = links.filter((l) => !MOBILE_TABS.includes(l.to));
  const { pathname } = useLocation();
  const inRest = rest.some((l) => pathname.startsWith(l.to));
  const [moreOpen, setMoreOpen] = useState(false);
  const tabClass = (active: boolean) =>
    `flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-center text-xs leading-tight font-semibold ${
      active ? 'text-primary shadow-[inset_0_2px_0_var(--az-primary)]' : 'text-ink-muted'
    }`;

  return (
    <div
      className={`min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] ${me.role === 'owner' ? 'az-owner' : ''}`}
    >
      <SkipLink />

      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 border-r border-line px-4 py-6 lg:flex">
        <Link to="/dashboard" className="px-2">
          <Logo />
        </Link>
        {me.school?.logo && <SchoolLogo school={me.school} className="mx-2 -mt-3" />}
        <nav aria-label={t('nav.main')} className="flex flex-col gap-6">
          {groups.map((g) => (
            <div key={g.label}>
              <p className="az-label px-2 pb-2">{g.label}</p>
              <ul className="flex flex-col gap-0.5">
                {g.links.map(({ to, label, icon: Icon }) => (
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
            </div>
          ))}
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
          <Link to="/dashboard">
            <Wordmark className="h-4 w-auto" />
          </Link>
          {me.school?.logo && <SchoolLogo school={me.school} small />}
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

        {me.school?.isDemo && <DemoBanner />}
        <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 sm:py-12">
          <Outlet />
        </main>
        <LegalFooter />
      </div>

      <nav
        aria-label={t('nav.main')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-5">
          {tabs.map(({ to, label, short, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} className={({ isActive }) => tabClass(isActive)}>
                <Icon className="size-5" aria-hidden />
                {short ?? label}
              </NavLink>
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              className={tabClass(inRest)}
              onClick={() => setMoreOpen(true)}
            >
              <Menu className="size-5" aria-hidden />
              {t('nav.more')}
            </button>
          </li>
        </ul>
        <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} title={t('nav.more')}>
          <ul className="flex flex-col">
            {rest.map(({ to, label, icon: Icon }) => (
              <li key={to} className="border-t border-line">
                <NavLink
                  to={to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex min-h-12 items-center gap-3 font-semibold ${isActive ? 'text-primary' : 'text-ink'}`
                  }
                >
                  <Icon className="size-5" aria-hidden />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
          <Button variant="secondary" block className="mt-4" onClick={() => setMoreOpen(false)}>
            {t('nav.close')}
          </Button>
        </Dialog>
      </nav>
    </div>
  );
}
