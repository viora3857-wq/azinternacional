import { useTranslation } from 'react-i18next';

/** Logo da escola sobre fundo branco: funciona também no tema escuro e no painel do owner. */
export function SchoolLogo({
  school,
  small = false,
  className = '',
}: {
  school: { id: string; name: string; logo: string | null };
  small?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!school.logo) return null;
  return (
    <img
      src={`/api/schools/${school.id}/logo?v=${encodeURIComponent(school.logo)}`}
      alt={t('school.logo.alt', { name: school.name })}
      className={`w-fit rounded-[var(--radius-ctl)] border border-line bg-white object-contain p-1 ${small ? 'h-9 max-w-24' : 'h-14 max-w-44'} ${className}`}
    />
  );
}
