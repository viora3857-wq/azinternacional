import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

type Tone = 'info' | 'success' | 'warning' | 'danger';

/** Aviso: barra lateral na cor do tom + ícone. Cada tom tem forma reconhecível, não só cor. */
const STYLES: Record<Tone, { bar: string; icon: ReactNode }> = {
  info: {
    bar: 'border-l-info bg-info-soft',
    icon: <Info className="size-5 text-info" aria-hidden />,
  },
  success: {
    bar: 'border-l-success bg-success-soft',
    icon: <CircleCheck className="size-5 text-success" aria-hidden />,
  },
  warning: {
    bar: 'border-l-warning bg-warning-soft',
    icon: <TriangleAlert className="size-5 text-warning" aria-hidden />,
  },
  danger: {
    bar: 'border-l-danger bg-danger-soft',
    icon: <CircleAlert className="size-5 text-danger" aria-hidden />,
  },
};

export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
}) {
  const s = STYLES[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex gap-3 border-l-[3px] px-4 py-3 text-ink ${s.bar}`}
    >
      <span className="mt-0.5 shrink-0">{s.icon}</span>
      <div className="flex flex-col gap-1 text-[0.95rem]">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}
