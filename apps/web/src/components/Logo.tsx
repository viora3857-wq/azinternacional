import { useTranslation } from 'react-i18next';

/**
 * Logo LOFY ("Looking out for your future"), redesenhado em vetor a partir do arquivo original.
 * "LOF" usa a cor do texto; o "Y" usa o verde da marca. Assim o logo se adapta ao tema escuro.
 */
const VIEWBOX = '410 330 966 202';

function Glyphs({ ink, accent }: { ink: string; accent: string }) {
  return (
    <>
      {/* L */}
      <path d="M417 338h39v152h151v35H417z" fill={ink} />
      {/* O */}
      <path
        fillRule="evenodd"
        d="M759 333c69 0 124 44 124 98s-55 98-124 98-124-44-124-98 55-98 124-98zm0 33c-46 0-83 29-83 65s37 65 83 65 83-29 83-65-37-65-83-65z"
        fill={ink}
      />
      {/* F */}
      <path d="M928 338h182v34H967v45h134v34H967v74h-39z" fill={ink} />
      {/* Y */}
      <path d="M1135 338h48l68 79 69-79h49l-99 115v72h-39v-72z" fill={accent} />
    </>
  );
}

export function Wordmark({
  className = 'h-5 w-auto',
  inverted = false,
}: {
  className?: string;
  /** Sobre o painel verde: letras em papel, "Y" em sálvia clara. */
  inverted?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <svg viewBox={VIEWBOX} className={className} role="img" aria-label={t('common.appName')}>
      <Glyphs
        ink={inverted ? 'var(--az-on-brand)' : 'var(--az-ink)'}
        accent={inverted ? 'var(--az-on-brand-muted)' : 'var(--az-primary)'}
      />
    </svg>
  );
}

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return <Wordmark inverted={inverted} className="h-5 w-auto sm:h-[1.375rem]" />;
}
