import { LEGAL_VERSIONS } from '@az/shared';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/ui/Alert';
import { PageTitle } from '../../components/ui/PageTitle';
import { formatDate } from '../../lib/format';

/** Enquanto VITE_LEGAL_DRAFT não for "false", mostra o aviso de rascunho. */
const IS_DRAFT = import.meta.env.VITE_LEGAL_DRAFT !== 'false';

/** "7. Adolescentes" -> { n: "7", title: "Adolescentes" } */
function splitNumber(title: string) {
  const m = /^(\d+)\.\s*(.*)$/.exec(title);
  return m ? { n: m[1]!, title: m[2]! } : { n: '', title };
}

/** Leitura editorial: número da seção na margem, sumário fixo no desktop, linha de ~68 caracteres. */
export function LegalPage({ doc }: { doc: 'privacy' | 'terms' }) {
  const { t } = useTranslation();
  const sections = t(`legal.${doc}.sections`, { returnObjects: true }).map((s) => ({
    ...s,
    ...splitNumber(s.title),
  }));
  return (
    <article>
      <PageTitle
        text={t(`legal.${doc}.title`)}
        label={t('legal.version', { date: formatDate(`${LEGAL_VERSIONS[doc]}T12:00:00Z`) })}
      />
      {IS_DRAFT && (
        <div className="mb-10 max-w-[68ch]">
          <Alert tone="warning">{t('legal.draftNotice')}</Alert>
        </div>
      )}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="flex flex-col">
          {sections.map((s, i) => (
            <section
              key={s.title}
              id={`s${i + 1}`}
              className="grid scroll-mt-8 grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 border-t border-line py-6 sm:grid-cols-[3.5rem_minmax(0,1fr)]"
            >
              <span className="az-num pt-1.5 text-sm text-ink-muted" aria-hidden="true">
                {s.n ? `§ ${s.n}` : ''}
              </span>
              <div className="flex max-w-[68ch] flex-col gap-3">
                <h2 className="text-[1.375rem] leading-tight">{s.title}</h2>
                {s.body.map((p) => (
                  <p key={p} className="text-[1.0625rem] leading-relaxed text-ink">
                    {p}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
        <nav aria-label={t('legal.contents')} className="hidden lg:block">
          <div className="sticky top-8">
            <p className="az-label mb-2">{t('legal.contents')}</p>
            <ol className="flex flex-col gap-1 text-sm">
              {sections.map((s, i) => (
                <li key={s.title}>
                  <a
                    href={`#s${i + 1}`}
                    className="flex gap-2 py-0.5 text-ink-muted hover:text-ink"
                  >
                    <span className="az-num w-6 shrink-0 text-xs">{s.n}</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>
      </div>
    </article>
  );
}
