import { SOURCE_LABELS, STATUS_LABELS, type CaptureSource, type DeviceStatus } from '@netstock/shared';
import {
  AlertCircle,
  ChevronDown,
  FileSpreadsheet,
  Keyboard,
  Loader2,
  RadioTower,
  ScanBarcode,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../lib/format';
import { buttonClass, type ButtonSize, type ButtonVariant } from './button-styles';
import { STATUS_STYLES } from './status-colors';

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    block?: boolean;
  }
>(({ variant = 'primary', size = 'md', loading, block, className, children, disabled, ...props }, ref) => (
  <button
    ref={ref}
    disabled={disabled || loading}
    aria-busy={loading || undefined}
    className={buttonClass({ variant, size, block, className })}
    {...props}
  >
    {/* While loading the content stays in place (invisible) so the button keeps its width. */}
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 items-center justify-center gap-2',
        loading && 'invisible',
      )}
    >
      {children}
    </span>
    {loading && <Loader2 className="absolute size-5 animate-spin" aria-hidden />}
  </button>
));
Button.displayName = 'Button';

/**
 * Border and focus ring for a field: red when invalid, dashed amber when the AI was not sure about the
 * value, brand otherwise. Each state sets its own focus colors so no two classes compete.
 */
const fieldBorder = (invalid?: boolean, warn?: boolean) =>
  invalid
    ? 'border-danger bg-surface-2 focus:ring-danger/30'
    : warn
      ? 'border-dashed border-warn bg-warn/10 focus:border-brand focus:ring-brand/30'
      : 'border-border-field bg-surface-2 hover:border-text-subtle focus:border-brand focus:ring-brand/30';

const fieldBase =
  'w-full min-w-0 rounded-md border px-3.5 py-2.5 text-text placeholder:text-text-subtle outline-none transition-colors focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; warn?: boolean }
>(({ className, invalid, warn, ...props }, ref) => (
  <input
    ref={ref}
    aria-invalid={invalid || undefined}
    className={cn(
      fieldBase,
      'min-h-11',
      fieldBorder(invalid, warn),
      isDateType(props.type) && dateField,
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

const isDateType = (type?: string) => type === 'date' || type === 'datetime-local' || type === 'time';

/**
 * iOS Safari sizes date inputs by their content: empty ones collapse and filled ones overflow a
 * grid column. Plain appearance, a fixed minimum height and left-aligned text keep them in line.
 */
const dateField =
  'block min-h-11 appearance-none text-left [&::-webkit-date-and-time-value]:text-left [&::-webkit-date-and-time-value]:min-h-[1.5em]';

/**
 * Native <select> (best picker on phones) with the browser arrow replaced by our own chevron.
 * className goes to the wrapper, so widths like w-40 work as before.
 */
export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean; warn?: boolean }
>(({ className, invalid, warn, ...props }, ref) => (
  <div className={cn('relative min-w-0', className)}>
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        fieldBase,
        'peer min-h-11 cursor-pointer appearance-none pr-10',
        fieldBorder(invalid, warn),
      )}
      {...props}
    />
    <ChevronDown
      className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-text-muted peer-disabled:opacity-50"
      aria-hidden
    />
  </div>
));
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} rows={3} className={cn(fieldBase, fieldBorder(), className)} {...props} />
  ),
);
Textarea.displayName = 'Textarea';

/** "Revisar" tag in front of an AI notice: dashed amber, so it never looks like the Netinstall badge. */
export function ReviewTag() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-sm border border-dashed border-warn px-1.5 text-xs leading-5 font-semibold text-warn">
      Revisar
    </span>
  );
}

export function Field({
  label,
  error,
  warning,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  error?: string;
  /** Amber notice (e.g. low AI confidence). Shown instead of the hint, below an error. */
  warning?: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p className="flex items-start gap-1.5 text-sm text-danger" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : warning ? (
        <p className="flex items-start gap-2 text-sm text-warn">
          <ReviewTag />
          <span>{warning}</span>
        </p>
      ) : (
        hint && <p className="text-xs text-text-subtle">{hint}</p>
      )}
    </div>
  );
}

const cardTones = {
  default: 'border-border bg-surface',
  /** A block that should stand out from its neighbours (the Panel total). */
  raised: 'border-border bg-surface-2',
  /** Something to act on now (a key shown only once). */
  brand: 'border-brand/50 bg-brand-soft',
} as const;

/** Surface with a 1 px border and no shadow. Colors go through tone, not className, so they never compete. */
export function Card({
  tone = 'default',
  className,
  children,
}: {
  tone?: keyof typeof cardTones;
  className?: string;
  children: ReactNode;
}) {
  return <div className={cn('rounded-lg border p-4 sm:p-5', cardTones[tone], className)}>{children}</div>;
}

/** Label-shaped tag (not a pill). tone carries the color classes. */
export function Badge({
  tone = 'border border-border text-text-muted',
  icon: Icon,
  size = 'md',
  strong = true,
  children,
}: {
  tone?: string;
  icon?: LucideIcon;
  size?: 'sm' | 'md' | 'lg';
  /** Semibold (status, results) or medium (secondary info such as the origin). */
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-sm whitespace-nowrap',
        size === 'lg'
          ? 'gap-1.5 px-2.5 py-1 text-sm'
          : size === 'sm'
            ? 'gap-1 px-1.5 py-px text-xs'
            : 'gap-1 px-2 py-0.5 text-xs',
        strong ? 'font-semibold' : 'font-medium',
        tone,
      )}
    >
      {Icon && <Icon className={size === 'lg' ? 'size-4' : 'size-3.5'} aria-hidden />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, size }: { status: DeviceStatus; size?: 'sm' | 'md' | 'lg' }) {
  const style = STATUS_STYLES[status];
  return (
    <Badge tone={style.badge} icon={style.icon} size={size}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const sourceIcons: Record<CaptureSource, LucideIcon> = {
  BARCODE: ScanBarcode,
  MANUAL: Keyboard,
  AI_VISION: Sparkles,
  AGENT: RadioTower,
  IMPORT: FileSpreadsheet,
};

/**
 * Where the record came from: phone scan, typed, AI photo, the MikroTik agent or an Excel import.
 * Always neutral: color is reserved for the device status.
 */
export function SourceBadge({ source }: { source: CaptureSource }) {
  return (
    <Badge icon={sourceIcons[source]} size="sm" strong={false}>
      {SOURCE_LABELS[source]}
    </Badge>
  );
}

export function Spinner({ label = 'Cargando…', hint }: { label?: string; hint?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-text-muted" role="status">
      <div className="flex items-center gap-2">
        <Loader2 className="size-5 animate-spin text-brand" aria-hidden />
        <span>{label}</span>
      </div>
      {hint && <WakingHint />}
    </div>
  );
}

/** Placeholder rows while a list loads for the first time. */
export function SkeletonRows({
  rows = 5,
  inset = true,
  className,
}: {
  rows?: number;
  /** Side padding, for lists drawn inside their own border (the device list). */
  inset?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('divide-y divide-border', className)} role="status">
      <span className="sr-only">Cargando…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={cn('flex min-h-16 items-center gap-3 py-3', inset && 'px-4')} aria-hidden>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-2/5 animate-pulse rounded-sm bg-surface-3 motion-reduce:animate-none" />
            <div className="h-3 w-3/5 animate-pulse rounded-sm bg-surface-2 motion-reduce:animate-none" />
          </div>
          <div className="h-5 w-20 animate-pulse rounded-sm bg-surface-2 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

/** Thin bar on top of a list while it refetches (filters, page change). */
export function ProgressBar({ active }: { active: boolean }) {
  return (
    <div className="h-0.5 overflow-hidden rounded-full" aria-hidden>
      {active && <div className="h-full w-1/3 animate-progress bg-brand motion-reduce:animate-none" />}
    </div>
  );
}

/**
 * The API runs on Render's free plan, which sleeps after 15 minutes without traffic and takes up to a
 * minute to wake. A request still pending after a few seconds is almost always that, so say so
 * instead of leaving a spinner that looks stuck.
 */
export function WakingHint({ afterMs = 4000 }: { afterMs?: number }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), afterMs);
    return () => clearTimeout(timer);
  }, [afterMs]);
  if (!show) return null;
  return (
    <p className="max-w-xs text-center text-sm text-text-muted" role="status">
      El servidor se está despertando (no se usó en un rato). Puede tardar hasta un minuto; no cierres la
      página.
    </p>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-text sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  tone = 'empty',
  children,
}: {
  icon?: ReactNode;
  title: string;
  /** error: a load that failed (red border and icon) instead of a list with nothing in it. */
  tone?: 'empty' | 'error';
  children?: ReactNode;
}) {
  const error = tone === 'error';
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-lg border px-6 py-10 text-center',
        error ? 'border-danger/50 bg-danger/5' : 'border-dashed border-border',
      )}
      role={error ? 'alert' : undefined}
    >
      {(icon || error) && (
        <div className={error ? 'text-danger' : 'text-text-subtle'}>
          {icon ?? <AlertCircle className="size-8" aria-hidden />}
        </div>
      )}
      <p className="font-semibold text-text">{title}</p>
      {children && <div className="text-sm text-text-muted">{children}</div>}
    </div>
  );
}
