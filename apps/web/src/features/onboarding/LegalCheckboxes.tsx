import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Checkbox } from '../../components/ui/Checkbox';
import type { FieldErrors } from '../../lib/validation';

// Tag <doc> no texto traduzido (não <link>: é elemento HTML vazio e o i18next descartaria o conteúdo).
const doc = (to: string) => (
  <Link
    to={to}
    target="_blank"
    rel="noopener"
    className="font-semibold text-primary underline underline-offset-4"
  />
);

/** Aceite dos termos e da política: no cadastro e quando os documentos mudam. */
export function LegalCheckboxes({
  terms,
  privacy,
  onTerms,
  onPrivacy,
  errors,
}: {
  terms: boolean;
  privacy: boolean;
  onTerms: (v: boolean) => void;
  onPrivacy: (v: boolean) => void;
  errors: FieldErrors;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3">
      <Checkbox
        name="acceptTerms"
        checked={terms}
        onChange={(e) => onTerms(e.target.checked)}
        error={errors.acceptTerms && t(errors.acceptTerms)}
        label={<Trans i18nKey="onboarding.acceptTerms" components={{ doc: doc('/terms') }} />}
      />
      <Checkbox
        name="acceptPrivacy"
        checked={privacy}
        onChange={(e) => onPrivacy(e.target.checked)}
        error={errors.acceptPrivacy && t(errors.acceptPrivacy)}
        label={<Trans i18nKey="onboarding.acceptPrivacy" components={{ doc: doc('/privacy') }} />}
      />
    </div>
  );
}
