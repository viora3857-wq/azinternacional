import { useTranslation } from 'react-i18next';
import { useMeContext } from '../../app/me-context';
import { DEMO_LABEL, DEMO_VIEWS, useOpenDemo } from '../../lib/session-hooks';
import { Button } from '../ui/Button';
import { ErrorMessage } from '../ui/States';

/** Aviso permanente de que os dados são fictícios, com a troca entre os pontos de vista. */
export function DemoBanner() {
  const { t } = useTranslation();
  const me = useMeContext();
  const open = useOpenDemo();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface-2 px-4 py-2 sm:px-8">
      <p className="text-sm font-semibold">{t('demo.banner')}</p>
      <div className="flex flex-wrap gap-2">
        {DEMO_VIEWS.filter((v) => v !== me.role).map((v) => (
          <Button
            key={v}
            variant="secondary"
            disabled={open.isPending}
            loading={open.isPending && open.variables === v}
            onClick={() => open.mutate(v)}
          >
            {t(DEMO_LABEL[v])}
          </Button>
        ))}
      </div>
      {open.error && (
        <p role="alert" className="w-full text-sm text-danger">
          <ErrorMessage error={open.error} />
        </p>
      )}
    </div>
  );
}
