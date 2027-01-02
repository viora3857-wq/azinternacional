import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { ErrorMessage } from '../../components/ui/States';
import { api } from '../../lib/api';

/** Define quem é professor e quais turmas acompanha. */
export function TeacherEditor({
  userId,
  who,
  teaches,
  isTeacher,
  classes,
}: {
  userId: string;
  who: string;
  teaches: string[];
  isTeacher: boolean;
  classes: string[];
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(teaches);
  const save = useMutation({
    mutationFn: (list: string[]) =>
      api(`/admin/users/${userId}/teacher`, { method: 'PATCH', body: { classes: list } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin'] });
      setOpen(false);
    },
  });
  if (!open)
    return (
      <Button
        variant="ghost"
        onClick={() => {
          setChosen(teaches);
          setOpen(true);
        }}
        aria-label={
          isTeacher
            ? t('school.teacher.editClassesAria', { name: who })
            : t('school.teacher.editAria', { name: who })
        }
      >
        {isTeacher ? t('school.teacher.editClasses') : t('school.teacher.edit')}
      </Button>
    );
  function submit(e: FormEvent) {
    e.preventDefault();
    if (chosen.length) save.mutate(chosen);
  }
  return (
    <form
      onSubmit={submit}
      className="flex w-full flex-col gap-3 rounded-[var(--radius-ctl)] border border-line-strong p-4"
    >
      <p className="max-w-[60ch] text-sm text-ink-muted">
        {classes.length ? t('school.teacher.hint') : t('school.teacher.noClasses')}
      </p>
      {classes.length > 0 && (
        <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
          <legend className="mb-2 text-sm font-semibold">{t('school.teacher.classes')}</legend>
          {classes.map((c) => (
            <Checkbox
              key={c}
              label={c}
              checked={chosen.includes(c)}
              onChange={(e) =>
                setChosen((list) => (e.target.checked ? [...list, c] : list.filter((x) => x !== c)))
              }
            />
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        {classes.length > 0 && (
          <Button type="submit" disabled={!chosen.length} loading={save.isPending}>
            {t('school.teacher.save')}
          </Button>
        )}
        {isTeacher && (
          <Button variant="secondary" disabled={save.isPending} onClick={() => save.mutate([])}>
            {t('school.teacher.stop')}
          </Button>
        )}
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t('documents.cancel')}
        </Button>
      </div>
      {save.error && (
        <p role="alert" className="text-sm text-danger">
          <ErrorMessage error={save.error} />
        </p>
      )}
    </form>
  );
}
