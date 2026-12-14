import { parseExplanation, splitBold, type Slides } from '@az/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AiNotice } from '../../components/ui/AiNotice';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorMessage } from '../../components/ui/States';
import { currentLocale } from '../../i18n';
import { api } from '../../lib/api';
import { postStream } from '../../lib/stream';

export interface Topic {
  subject: string;
  topic: string;
}

/** Texto com **negrito**; todo o resto é texto puro (React escapa, nunca vira HTML). */
function Rich({ text }: { text: string }) {
  return (
    <>
      {splitBold(text).map((p, i) =>
        p.bold ? <strong key={i}>{p.text}</strong> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}

export function Explanation({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 text-[0.975rem] leading-relaxed">
      {parseExplanation(text).map((b, i) =>
        b.kind === 'heading' ? (
          <h3 key={i} className="mt-2 text-lg first:mt-0">
            <Rich text={b.text} />
          </h3>
        ) : b.kind === 'list' ? (
          <ul key={i} className="ml-5 flex list-disc flex-col gap-1">
            {b.items.map((it, j) => (
              <li key={j}>
                <Rich text={it} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="max-w-[68ch]">
            <Rich text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}

type StreamState =
  | { status: 'streaming'; text: string }
  | { status: 'done'; text: string }
  | { status: 'error'; error: unknown };

function ExplainTab({ topic }: { topic: Topic }) {
  const [attempt, setAttempt] = useState(0);
  // Cada tentativa é um componente novo: estado limpo, sem resto da anterior.
  return <ExplainStream key={attempt} topic={topic} onRetry={() => setAttempt((n) => n + 1)} />;
}

function ExplainStream({ topic, onRetry }: { topic: Topic; onRetry: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<StreamState>({ status: 'streaming', text: '' });

  useEffect(() => {
    const ctrl = new AbortController();
    let text = '';
    postStream(
      '/study/explain',
      { ...topic, locale: currentLocale() },
      (d) => {
        text += d;
        setState({ status: 'streaming', text });
      },
      ctrl.signal,
    )
      .then(() => setState({ status: 'done', text }))
      .catch((error: unknown) => {
        if (ctrl.signal.aborted) return;
        // O texto parcial é descartado: só mostramos explicação que chegou inteira.
        setState({ status: 'error', error });
      });
    return () => ctrl.abort();
  }, [topic]);

  if (state.status === 'error') {
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="danger">
          <ErrorMessage error={state.error} />
        </Alert>
        <Button
          variant="secondary"
          className="w-fit"
          onClick={onRetry}
          icon={<RotateCcw className="size-4" aria-hidden />}
        >
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="az-label">
        {state.status === 'streaming' ? t('study.writing') : t('study.ready')}
      </p>
      {state.text ? (
        <div aria-busy={state.status === 'streaming'}>
          <Explanation text={state.text} />
          {state.status === 'streaming' && (
            <span aria-hidden className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-primary" />
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
    </div>
  );
}

function SlidesTab({ topic }: { topic: Topic }) {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const q = useQuery({
    queryKey: ['study-slides', topic.subject, topic.topic, currentLocale()],
    queryFn: () => api<Slides>('/study/slides', { body: { ...topic, locale: currentLocale() } }),
    staleTime: Infinity,
    retry: false,
  });
  if (q.isPending)
    return (
      <div className="flex flex-col gap-2" aria-hidden="true">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  if (q.error)
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="danger">
          <ErrorMessage error={q.error} />
        </Alert>
        <Button variant="secondary" className="w-fit" onClick={() => void q.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    );
  const slides = q.data.slides;
  const slide = slides[Math.min(i, slides.length - 1)]!;
  return (
    <div className="flex flex-col gap-4">
      <section
        aria-roledescription={t('study.slide')}
        aria-label={t('study.slideOf', { n: i + 1, total: slides.length })}
        className="flex min-h-56 flex-col gap-4 rounded-[var(--radius-panel)] border border-line-strong bg-bg p-6 sm:p-8"
      >
        <span className="az-label">{t('study.slideOf', { n: i + 1, total: slides.length })}</span>
        <h3 className="text-2xl leading-snug">{slide.title}</h3>
        <ul className="ml-5 flex list-disc flex-col gap-2 text-[1.05rem]">
          {slide.bullets.map((b, j) => (
            <li key={j}>{b}</li>
          ))}
        </ul>
      </section>
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="secondary"
          disabled={i === 0}
          onClick={() => setI((n) => n - 1)}
          icon={<ChevronLeft className="size-4" aria-hidden />}
        >
          {t('study.prev')}
        </Button>
        <Button
          variant="secondary"
          disabled={i >= slides.length - 1}
          onClick={() => setI((n) => n + 1)}
          icon={<ChevronRight className="size-4" aria-hidden />}
        >
          {t('study.next')}
        </Button>
      </div>
    </div>
  );
}

const MODES = ['explain', 'slides'] as const;

export function TopicPanel({
  topic,
  mode,
  onMode,
  onClose,
}: {
  topic: Topic | null;
  mode: 'explain' | 'slides';
  onMode: (m: 'explain' | 'slides') => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      wide
      open={topic !== null}
      onClose={onClose}
      title={topic ? `${topic.subject}: ${topic.topic}` : ''}
    >
      {topic && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label={t('study.material')} className="flex gap-2">
              {MODES.map((m) => (
                <Button
                  key={m}
                  variant={mode === m ? 'primary' : 'secondary'}
                  aria-pressed={mode === m}
                  onClick={() => onMode(m)}
                >
                  {t(m === 'explain' ? 'study.explain' : 'study.slides')}
                </Button>
              ))}
            </div>
            <Button variant="ghost" onClick={onClose} icon={<X className="size-4" aria-hidden />}>
              {t('common.close')}
            </Button>
          </div>
          <AiNotice />
          {mode === 'explain' ? <ExplainTab topic={topic} /> : <SlidesTab topic={topic} />}
        </div>
      )}
    </Dialog>
  );
}
