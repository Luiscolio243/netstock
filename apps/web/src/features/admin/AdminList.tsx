import { cn } from '../../lib/format';

/*
 * Admin lists stack on phones and line up in columns from lg up. Each list shares one grid template
 * between its header and its rows (full class names, so Tailwind finds them). The actions column has a
 * fixed width: each row is its own grid, so an `auto` column would differ per row and break alignment.
 */
export const USER_COLUMNS = 'lg:grid-cols-[minmax(0,1.6fr)_11rem_minmax(0,1fr)_minmax(0,1.1fr)_15rem]';
export const BRANCH_COLUMNS = 'lg:grid-cols-[minmax(0,1fr)_8rem_14rem]';
export const AGENT_KEY_COLUMNS = 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)_9rem]';
export const MODEL_COLUMNS = 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_12rem]';

/** Column titles, only from lg up (on phones each row says what it is). The last one aligns right. */
export function ListHead({ columns, labels }: { columns: string; labels: string[] }) {
  return (
    <div
      className={cn(
        'hidden gap-4 border-b border-border pb-2 text-xs font-semibold tracking-wide text-text-subtle uppercase lg:grid',
        columns,
      )}
    >
      {labels.map((label, i) => (
        <span key={label} className={i === labels.length - 1 ? 'text-right' : undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}
