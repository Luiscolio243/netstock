import { SOURCE_LABELS, STATUS_LABELS, type CaptureSource, type DeviceStatus } from '@netstock/shared';
import {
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
import { statusDot } from './status-colors';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-brand-500 text-slate-950 hover:bg-brand-400 disabled:bg-brand-500/50',
  secondary: 'bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700',
  ghost: 'text-slate-300 hover:bg-slate-800',
  danger: 'bg-red-600/90 text-white hover:bg-red-500',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; block?: boolean }
>(({ variant = 'primary', loading, block, className, children, disabled, ...props }, ref) => (
  <button
    ref={ref}
    disabled={disabled || loading}
    className={cn(
      'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold transition',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-400 disabled:cursor-not-allowed disabled:opacity-60',
      variants[variant],
      block && 'w-full',
      className,
    )}
    {...props}
  >
    {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
    {children}
  </button>
));
Button.displayName = 'Button';

/** Border for a field: red when invalid, amber when the AI was not sure about the value. */
const fieldBorder = (invalid?: boolean, warn?: boolean) =>
  invalid ? 'border-red-500' : warn ? 'border-amber-400 bg-amber-400/10' : 'border-slate-700';

const fieldBase =
  'w-full min-w-0 rounded-xl border bg-slate-900 px-3.5 py-2.5 text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; warn?: boolean }
>(({ className, invalid, warn, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(fieldBase, fieldBorder(invalid, warn), isDateType(props.type) && dateField, className)}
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

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean; warn?: boolean }
>(({ className, invalid, warn, ...props }, ref) => (
  <select ref={ref} className={cn(fieldBase, fieldBorder(invalid, warn), className)} {...props} />
));
Select.displayName = 'Select';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} rows={3} className={cn(fieldBase, 'border-slate-700', className)} {...props} />
  ),
);
Textarea.displayName = 'Textarea';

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
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-300">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-red-400" role="alert">
          {error}
        </p>
      ) : warning ? (
        <p className="text-xs text-amber-300">{warning}</p>
      ) : (
        hint && <p className="text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-2xl border border-slate-800 bg-slate-900/60 p-4', className)}>{children}</div>
  );
}

const statusStyles: Record<DeviceStatus, string> = {
  RECOVERED: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  DAMAGED: 'bg-red-500/15 text-red-300 ring-red-500/30',
  NO_POWER: 'bg-orange-500/15 text-orange-300 ring-orange-500/30',
  NEEDS_NETINSTALL: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  E_WASTE: 'bg-slate-500/20 text-slate-300 ring-slate-500/30',
  IN_REVIEW: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
};

export function StatusBadge({ status }: { status: DeviceStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1',
        statusStyles[status],
      )}
    >
      <span className={cn('size-1.5 rounded-full', statusDot[status])} aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}

const sourceStyles: Record<CaptureSource, { icon: LucideIcon; className: string }> = {
  BARCODE: { icon: ScanBarcode, className: 'text-sky-300 ring-sky-400/30' },
  MANUAL: { icon: Keyboard, className: 'text-slate-300 ring-slate-500/30' },
  AI_VISION: { icon: Sparkles, className: 'text-amber-300 ring-amber-400/30' },
  AGENT: { icon: RadioTower, className: 'text-violet-300 ring-violet-400/30' },
  IMPORT: { icon: FileSpreadsheet, className: 'text-emerald-300 ring-emerald-400/30' },
};

/** Where the record came from: phone scan, typed, AI photo, the MikroTik agent or an Excel import. */
export function SourceBadge({ source }: { source: CaptureSource }) {
  const { icon: Icon, className } = sourceStyles[source];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1',
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {SOURCE_LABELS[source]}
    </span>
  );
}

export function Spinner({ label = 'Cargando…', hint }: { label?: string; hint?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-slate-400" role="status">
      <div className="flex items-center gap-2">
        <Loader2 className="size-5 animate-spin" aria-hidden />
        <span>{label}</span>
      </div>
      {hint && <WakingHint />}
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
    <p className="max-w-xs text-center text-sm text-slate-400" role="status">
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
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-800 px-6 py-10 text-center">
      {icon && <div className="text-slate-500">{icon}</div>}
      <p className="font-semibold text-slate-200">{title}</p>
      {children && <div className="text-sm text-slate-400">{children}</div>}
    </div>
  );
}
