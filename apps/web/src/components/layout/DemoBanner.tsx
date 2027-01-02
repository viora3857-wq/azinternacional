import { useTranslation } from 'react-i18next';
import { useMeContext } from '../../app/me-context';
import { useOpenDemo } from '../../lib/session-hooks';
import { Button } from '../ui/Button';
import { ErrorMessage } from '../ui/States';

/** Aviso permanente de que os dados são fictícios, com a troca entre os dois pontos de vista. */
export function DemoBanner() {
  const { t } = useTranslation();
  const me = useMeContext();
  const open = useOpenDemo();
  const other = me.role === 'admin' ? 'student' : 'admin';
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface-2 px-4 py-2 sm:px-8">
      <p className="text-sm font-semibold">{t('demo.banner')}</p>
      <Button variant="secondary" loading={open.isPending} onClick={() => open.mutate(other)}>
        {other === 'admin' ? t('demo.asAdmin') : t('demo.asStudent')}
      </Button>
      {open.error && (
        <p role="alert" className="w-full text-sm text-danger">
          <ErrorMessage error={open.error} />
        </p>
      )}
    </div>
  );
}
