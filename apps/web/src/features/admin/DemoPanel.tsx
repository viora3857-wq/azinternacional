import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ui/States';
import { api } from '../../lib/api';
import { useOpenDemo } from '../../lib/session-hooks';

export function DemoPanel({ exists }: { exists: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const create = useMutation({
    mutationFn: () => api('/demo', { body: {} }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api('/demo', { method: 'DELETE' }),
    onSuccess: refresh,
  });
  const open = useOpenDemo();
  const busy = create.isPending || remove.isPending || open.isPending;
  const error = create.error ?? remove.error ?? open.error;
  return (
    <>
      <p className="max-w-[70ch] text-sm text-ink-muted">{t('demo.body')}</p>
      {exists ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => open.mutate('admin')}>
              {t('demo.asAdmin')}
            </Button>
            <Button disabled={busy} onClick={() => open.mutate('student')}>
              {t('demo.asStudent')}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              loading={create.isPending}
              onClick={() => create.mutate()}
              icon={<RotateCcw className="size-4" aria-hidden />}
            >
              {t('demo.reset')}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              loading={remove.isPending}
              onClick={() => remove.mutate()}
              icon={<Trash2 className="size-4" aria-hidden />}
            >
              {t('demo.remove')}
            </Button>
          </div>
          <p className="max-w-[70ch] text-sm text-ink-muted">{t('demo.openNote')}</p>
        </>
      ) : (
        <Button
          className="w-fit"
          loading={create.isPending}
          onClick={() => create.mutate()}
          icon={<Plus className="size-4" aria-hidden />}
        >
          {t('demo.create')}
        </Button>
      )}
      {error && (
        <Alert tone="danger">
          <ErrorMessage error={error} />
        </Alert>
      )}
    </>
  );
}
