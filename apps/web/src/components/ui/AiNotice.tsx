import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Aviso obrigatório em todo conteúdo gerado por IA. */
export function AiNotice() {
  const { t } = useTranslation();
  return (
    <p className="flex items-start gap-2 border-l-[3px] border-l-line-strong bg-surface px-3 py-2 text-sm text-ink-muted">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
      {t('ai.notice')}
    </p>
  );
}
