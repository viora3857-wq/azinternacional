import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Logo } from '../Logo';

/** Lista das ferramentas da plataforma, mostrada ao lado do login. */
function ModuleIndex() {
  const { t } = useTranslation();
  return (
    <ul className="m-0 list-none p-0 text-sm">
      {t('modules.items', { returnObjects: true }).map((m) => (
        <li key={m.title} className="border-t border-brand-rule py-2.5">
          {m.title}
        </li>
      ))}
    </ul>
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
