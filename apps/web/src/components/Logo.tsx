import { useTranslation } from 'react-i18next';

/** Lacre: círculo serrilhado com monograma. Gerado uma vez; a mesma forma serve de selo de "verificado". */
const SEAL_PATH = (() => {
  let d = '';
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = i % 2 ? 28 : 31;
    d += `${i ? 'L' : 'M'}${(32 + r * Math.cos(a)).toFixed(2)} ${(32 + r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
})();

/** `inverted`: sobre o painel verde o lacre vira papel, para não perder contraste. */
export function Seal({
  className = 'size-8',
  inverted = false,
}: {
  className?: string;
  inverted?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d={SEAL_PATH} fill={inverted ? 'var(--az-on-brand)' : 'var(--az-seal)'} />
      <circle
        cx="32"
        cy="32"
        r="21"
        fill="none"
        stroke={inverted ? 'var(--az-brand)' : 'var(--az-bg)'}
        strokeWidth="1.5"
      />
      <text
        x="32"
        y="38.5"
        textAnchor="middle"
        fontFamily="'Newsreader Variable', Georgia, serif"
        fontSize="19"
        fontWeight="600"
        fill={inverted ? 'var(--az-brand)' : 'var(--az-bg)'}
      >
        {t('common.monogram')}
      </text>
    </svg>
  );
}

export function Logo({ inverted = false }: { inverted?: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-2.5">
      <Seal inverted={inverted} />
      <span
        className={`font-display text-lg font-semibold tracking-tight ${inverted ? 'text-on-brand' : 'text-ink'}`}
      >
        {t('common.appName')}
      </span>
    </span>
  );
}
