import { cn } from '../lib/format';

/** danger-ghost: destructive action that is not the main one (Borrar, Revocar, Eliminar equipo). */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';
/** md 44 px (default), lg 52 px (main action of a screen), icon 44 × 44. */
export type ButtonSize = 'md' | 'lg' | 'icon';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-bg hover:bg-brand-hover',
  secondary: 'border border-border-field bg-surface-2 text-text hover:bg-surface-3',
  ghost: 'text-text-muted hover:bg-surface-3 hover:text-text',
  danger: 'bg-danger-solid text-white hover:bg-danger-solid-hover',
  'danger-ghost': 'text-danger hover:bg-danger/10',
};

// md has no font size: it inherits the 16 px base, so a call site may pass text-sm.
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-11 px-4 py-2',
  lg: 'min-h-13 px-5 py-3 text-lg',
  icon: 'size-11 shrink-0 p-0',
};

/**
 * Classes of a button, for <button> and for links that must look exactly like one
 * ("Nuevo", "Editar", the Captura LHG launchers).
 */
export function buttonClass({
  variant = 'primary',
  size = 'md',
  block,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string } = {}) {
  return cn(
    'relative inline-flex select-none items-center justify-center gap-2 rounded-md font-semibold transition-colors',
    'active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
    'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
    variants[variant],
    sizes[size],
    block && 'w-full',
    className,
  );
}
