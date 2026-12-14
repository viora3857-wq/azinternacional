import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Tooltip acessível: abre com mouse, foco do teclado ou toque; Esc fecha.
 * O conteúdo fica ligado ao botão por aria-describedby enquanto aberto.
 */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <span ref={wrap} className="relative inline-flex">
      <button
        type="button"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary underline decoration-dotted underline-offset-4"
      >
        <Info className="size-4" aria-hidden />
        {label}
      </button>
      {open && (
        <span
          role="tooltip"
          id={id}
          className="pointer-events-none absolute right-0 bottom-full z-40 mb-2 w-[min(22rem,80vw)] rounded-[var(--radius-panel)] border border-line bg-surface p-4 text-sm text-ink shadow-[var(--shadow-overlay)]"
        >
          {children}
        </span>
      )}
    </span>
  );
}
