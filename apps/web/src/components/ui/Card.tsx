import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  description?: ReactNode;
  as?: 'section' | 'div' | 'article';
  headingLevel?: 2 | 3;
  /** "rule": seção separada por linha fina (padrão). "panel": caixa, só quando agrupar for necessário. */
  variant?: 'rule' | 'panel';
}

/**
 * Seção do "Registro". Por padrão não é caixa: uma linha fina no topo separa o conteúdo.
 * O painel com borda fica para formulários e grupos que precisam de contorno.
 */
export function Card({
  title,
  description,
  as: Tag = 'section',
  headingLevel = 2,
  variant = 'rule',
  className = '',
  children,
  ...rest
}: CardProps) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const shell =
    variant === 'panel'
      ? 'rounded-[var(--radius-panel)] border border-line bg-surface p-5 sm:p-6'
      : 'border-t border-line pt-5';
  return (
    <Tag className={`${shell} ${className}`} {...rest}>
      {title && <H className="text-[1.375rem] leading-tight text-ink">{title}</H>}
      {description && <p className="mt-1 text-[0.95rem] text-ink-muted">{description}</p>}
      {(title || description) && children ? <div className="mt-4">{children}</div> : children}
    </Tag>
  );
}
