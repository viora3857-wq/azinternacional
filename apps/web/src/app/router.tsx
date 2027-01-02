import { createBrowserRouter, Outlet } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { DocumentLayout, PublicLayout } from '../components/layout/PublicLayout';
import { PageSkeleton } from '../components/ui/Skeleton';
import { LoginPage } from '../features/auth/LoginPage';
import { MfaPage } from '../features/auth/MfaPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { MagicLinkPage } from '../features/auth/MagicLinkPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { TokenLoginPage } from '../features/auth/TokenLoginPage';
import { NotFoundPage } from '../features/misc/NotFoundPage';
import { ConsentPage } from '../features/onboarding/ConsentPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { SessionGate, StatusGate } from './gates';
import { RouteError } from './RouteError';

// Telas fora do caminho de login são carregadas sob demanda para o bundle inicial ficar leve.
export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <RouteError />,
    HydrateFallback: PageSkeleton,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/login/link', element: <MagicLinkPage /> },
      { path: '/login/verify', element: <TokenLoginPage kind="magic" /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/verify-email', element: <TokenLoginPage kind="email" /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/login/mfa', element: <MfaPage /> },
    ],
  },
  {
    path: '/',
    errorElement: <RouteError />,
    HydrateFallback: PageSkeleton,
    lazy: () =>
      import('../features/landing/LandingPage').then((m) => ({ Component: m.LandingPage })),
  },
  {
    element: <DocumentLayout />,
    errorElement: <RouteError />,
    HydrateFallback: PageSkeleton,
    children: [
      {
        path: '/privacy',
        lazy: () =>
          import('../features/legal/LegalPage').then((m) => ({
            Component: () => <m.LegalPage doc="privacy" />,
          })),
      },
      {
        path: '/terms',
        lazy: () =>
          import('../features/legal/LegalPage').then((m) => ({
            Component: () => <m.LegalPage doc="terms" />,
          })),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <SessionGate />,
    errorElement: <RouteError />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          {
            path: '/onboarding',
            element: (
              <StatusGate need="onboarding_required">
                {(me) => <OnboardingPage me={me} />}
              </StatusGate>
            ),
          },
          {
            path: '/consent',
            element: <StatusGate need="consent_required">{() => <ConsentPage />}</StatusGate>,
          },
        ],
      },
      {
        // Sem menu: a página é feita para imprimir ou salvar em PDF.
        element: <StatusGate need="active">{() => <Outlet />}</StatusGate>,
        children: [
          {
            path: '/admin/report',
            lazy: () =>
              import('../features/admin/ReportPage').then((m) => ({ Component: m.ReportPage })),
          },
        ],
      },
      {
        element: <StatusGate need="active">{(me) => <AppShell me={me} />}</StatusGate>,
        children: [
          {
            path: '/dashboard',
            lazy: () =>
              import('../features/dashboard/DashboardPage').then((m) => ({
                Component: m.DashboardPage,
              })),
          },
          {
            path: '/report-card',
            lazy: () =>
              import('../features/academic/ReportCardPage').then((m) => ({
                Component: m.ReportCardPage,
              })),
          },
          {
            path: '/universities',
            lazy: () =>
              import('../features/academic/UniversitiesPage').then((m) => ({
                Component: m.UniversitiesPage,
              })),
          },
          {
            path: '/study',
            lazy: () =>
              import('../features/study/StudyPage').then((m) => ({
                Component: m.StudyPage,
              })),
          },
          {
            path: '/exams',
            lazy: () =>
              import('../features/exams/ExamsPage').then((m) => ({
                Component: m.ExamsPage,
              })),
          },
          {
            path: '/guidance',
            lazy: () =>
              import('../features/guidance/GuidancePage').then((m) => ({
                Component: m.GuidancePage,
              })),
          },
          {
            path: '/admin',
            lazy: () =>
              import('../features/admin/AdminPage').then((m) => ({
                Component: m.AdminPage,
              })),
          },
          {
            path: '/profile',
            lazy: () =>
              import('../features/academic/ProfilePage').then((m) => ({
                Component: m.ProfilePage,
              })),
          },
          {
            path: '/settings',
            lazy: () =>
              import('../features/settings/SettingsPage').then((m) => ({
                Component: m.SettingsPage,
              })),
          },
        ],
      },
    ],
  },
]);
