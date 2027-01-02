import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImageUp, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { SchoolLogo } from '../../components/SchoolLogo';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ui/States';
import { api } from '../../lib/api';
import { shrinkLogo } from '../../lib/logo-image';
import { meKey } from '../../lib/queries';

export function LogoEditor({
  school,
}: {
  school: { id: string; name: string; logo: string | null };
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [unreadable, setUnreadable] = useState(false);
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin'] }),
      qc.invalidateQueries({ queryKey: meKey }),
    ]);
  };
  const path = `/admin/schools/${school.id}/logo`;
  const save = useMutation({
    mutationFn: (file: Blob) => api(path, { file }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api(path, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUnreadable(false);
    try {
      save.mutate(await shrinkLogo(file));
    } catch {
      setUnreadable(true);
    }
  }
  const error = save.error ?? remove.error;
  return (
    <>
      <p className="max-w-[70ch] text-sm text-ink-muted">{t('school.logo.hint')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <SchoolLogo school={school} />
        <label htmlFor={inputId} className="sr-only">
          {t('school.logo.choose')}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          tabIndex={-1}
          onChange={(e) => void onFile(e)}
          className="sr-only"
        />
        <Button
          variant="secondary"
          loading={save.isPending}
          onClick={() => inputRef.current?.click()}
          icon={<ImageUp className="size-4" aria-hidden />}
        >
          {school.logo ? t('school.logo.change') : t('school.logo.choose')}
        </Button>
        {school.logo && (
          <Button
            variant="ghost"
            loading={remove.isPending}
            onClick={() => remove.mutate()}
            icon={<Trash2 className="size-4" aria-hidden />}
          >
            {t('school.logo.remove')}
          </Button>
        )}
      </div>
      {(unreadable || error) && (
        <Alert tone="danger">
          {unreadable ? t('school.logo.invalid') : <ErrorMessage error={error} />}
        </Alert>
      )}
    </>
  );
}
