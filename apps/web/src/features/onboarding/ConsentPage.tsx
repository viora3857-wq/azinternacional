import { consentSchema } from '@az/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { PageTitle } from '../../components/ui/PageTitle';
import { ErrorMessage } from '../../components/ui/States';
import { api } from '../../lib/api';
import { meKey } from '../../lib/queries';
import { useSignOut } from '../../lib/session-hooks';
import { focusFirstInvalid, validate, type FieldErrors } from '../../lib/validation';
import { LegalCheckboxes } from './LegalCheckboxes';

/** Novo aceite quando os termos ou a política mudam de versão. */
export function ConsentPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const signOut = useSignOut();
  const formRef = useRef<HTMLFormElement>(null);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const submit = useMutation({
    mutationFn: (body: object) => api<void>('/account/consent', { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: meKey }),
  });
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const { data, errors: errs } = validate(consentSchema, {
      acceptTerms: terms,
      acceptPrivacy: privacy,
    });
    setErrors(errs);
    if (!data) return focusFirstInvalid(formRef.current);
    submit.mutate(data);
  }
  return (
    <section>
      <PageTitle text={t('consent.title')} subtitle={t('consent.subtitle')} />
      <form ref={formRef} noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
        {submit.error && (
          <Alert tone="danger">
            <ErrorMessage error={submit.error} />
          </Alert>
        )}
        <LegalCheckboxes
          terms={terms}
          privacy={privacy}
          onTerms={setTerms}
          onPrivacy={setPrivacy}
          errors={errors}
        />
        <Button type="submit" block loading={submit.isPending}>
          {t('consent.submit')}
        </Button>
        <Button variant="ghost" block loading={signOut.isPending} onClick={() => signOut.mutate()}>
          {t('common.signOut')}
        </Button>
      </form>
    </section>
  );
}
