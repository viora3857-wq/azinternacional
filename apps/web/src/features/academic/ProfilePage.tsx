import {
  CREDENTIAL_KINDS,
  CREDENTIAL_RANGES,
  credentialInputSchema,
  type CredentialKind,
  type CredentialRecord,
} from '@az/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorMessage, ErrorState } from '../../components/ui/States';
import { TextField } from '../../components/ui/TextField';
import { api } from '../../lib/api';
import { credentialsKey, savedUniversitiesKey } from '../../lib/academic-queries';
import { formatDate } from '../../lib/format';
import { AchievementsSection, type OfficialResult } from './AchievementsSection';
import type { FieldErrors } from '../../lib/validation';

/** Perfil acadêmico: credenciais verificáveis registradas pelo aluno. */
export function ProfilePage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const kindId = useId();
  const [kind, setKind] = useState<CredentialKind>('ENEM');
  const [score, setScore] = useState('');
  const [takenOn, setTakenOn] = useState('');
  const [prefilled, setPrefilled] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const range = CREDENTIAL_RANGES[kind];

  const list = useQuery({
    queryKey: credentialsKey,
    queryFn: () => api<{ items: CredentialRecord[] }>('/credentials'),
  });
  const add = useMutation({
    mutationFn: (body: object) => api<CredentialRecord>('/credentials', { body }),
    onSuccess: async () => {
      setScore('');
      setTakenOn('');
      setPrefilled(false);
      await qc.invalidateQueries({ queryKey: credentialsKey });
      await qc.invalidateQueries({ queryKey: savedUniversitiesKey });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<void>(`/credentials/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: credentialsKey });
      await qc.invalidateQueries({ queryKey: savedUniversitiesKey });
    },
  });

  /** Comprovante de exame oficial lido na foto: preenche o formulário para o aluno conferir. */
  function fromPhoto(r: OfficialResult) {
    add.reset();
    setErrors({});
    setKind(r.kind);
    setScore(String(r.score).replace('.', ','));
    setTakenOn(r.takenOn ?? '');
    setPrefilled(true);
    requestAnimationFrame(() =>
      document.getElementById('exams-title')?.scrollIntoView({ behavior: 'smooth' }),
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const r = credentialInputSchema.safeParse({
      kind,
      score: Number(score.replace(',', '.')),
      takenOn,
    });
    const errs: FieldErrors = {};
    if (!r.success) {
      for (const i of r.error.issues) errs[String(i.path[0])] = 'errors.VALIDATION_FAILED';
    }
    if (!score.trim()) errs.score = 'errors.VALIDATION_FAILED';
    setErrors(errs);
    if (r.success && !errs.score) add.mutate(r.data);
  }

  return (
    <>
      <PageTitle text={t('profile.title')} subtitle={t('profile.subtitle')} />

      <AchievementsSection onOfficial={fromPhoto} />

      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-12 flex flex-col gap-4 border-t border-line pt-6"
      >
        <h2 id="exams-title" className="text-[1.375rem]">
          {t('profile.examsTitle')}
        </h2>
        {prefilled && <Alert tone="info">{t('profile.prefilled')}</Alert>}
        {add.error && (
          <Alert tone="danger">
            <ErrorMessage error={add.error} />
          </Alert>
        )}
        {add.isSuccess && <Alert tone="success">{t('profile.added')}</Alert>}
        <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={kindId} className="text-sm font-semibold">
              {t('profile.kind')}
            </label>
            <select
              id={kindId}
              value={kind}
              onChange={(e) => setKind(e.target.value as CredentialKind)}
              className="min-h-11 rounded-[var(--radius-ctl)] border border-line-strong bg-surface px-3"
            >
              {CREDENTIAL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
          <TextField
            label={t('profile.score')}
            hint={t('profile.range', { min: range.min, max: range.max })}
            inputMode="decimal"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            error={errors.score && t('profile.range', { min: range.min, max: range.max })}
          />
          <TextField
            label={t('profile.takenOn')}
            type="date"
            value={takenOn}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setTakenOn(e.target.value)}
            error={errors.takenOn && t('errors.VALIDATION_FAILED')}
          />
          <Button type="submit" loading={add.isPending}>
            {t('profile.add')}
          </Button>
        </div>
        <p className="text-sm text-ink-muted">
          {t('profile.expiresNote')} {t('profile.verifyNote')}
        </p>
      </form>

      <section className="mt-10 border-t border-line pt-6" aria-live="polite">
        {list.isPending && <Skeleton className="h-24 w-full" />}
        {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
        {list.data && list.data.items.length === 0 && (
          <EmptyState
            icon={<Award className="size-6" />}
            title={t('profile.emptyTitle')}
            body={t('profile.emptyBody')}
          />
        )}
        {list.data && list.data.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="az-label border-b border-line-strong px-2 py-2 text-left">
                    {t('profile.kind')}
                  </th>
                  <th className="az-label border-b border-line-strong px-2 py-2 text-right">
                    {t('profile.score')}
                  </th>
                  <th className="az-label border-b border-line-strong px-2 py-2 text-left">
                    {t('profile.takenOn')}
                  </th>
                  <th className="border-b border-line-strong" />
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((c) => (
                  <tr key={c.id}>
                    <td className="border-b border-line px-2 py-3 font-semibold">{c.kind}</td>
                    <td className="az-num border-b border-line px-2 py-3 text-right">{c.score}</td>
                    <td className="az-num border-b border-line px-2 py-3">
                      {formatDate(`${c.takenOn}T12:00:00Z`)}
                    </td>
                    <td className="border-b border-line px-2 py-1 text-right">
                      <Button
                        variant="ghost"
                        onClick={() => remove.mutate(c.id)}
                        icon={<Trash2 className="size-4" aria-hidden />}
                      >
                        {t('profile.delete')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
