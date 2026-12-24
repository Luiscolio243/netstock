import { describeUsage, type UsageDto } from '@netstock/shared';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/format';

/**
 * "Borrar" for a branch, user, brand or model created by mistake. It only shows up when nothing
 * uses the record (the API checks again); anything in use is deactivated instead, so the history
 * keeps its names.
 */
export function DeleteButton({
  usage,
  question,
  done,
  onDelete,
  label = 'Borrar',
  iconOnly,
  className,
}: {
  usage: UsageDto | undefined;
  /** Confirmation, e.g. "¿Borrar la sucursal Yécora?" */
  question: string;
  /** Toast after deleting, e.g. "Sucursal borrada" */
  done: string;
  onDelete: () => Promise<unknown>;
  label?: string;
  iconOnly?: boolean;
  className?: string;
}) {
  if (!usage || describeUsage(usage)) return null;

  const run = async () => {
    if (!window.confirm(`${question} No se puede deshacer.`)) return;
    try {
      await onDelete();
      toast.success(done);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo borrar');
    }
  };

  return (
    <Button
      variant="danger-ghost"
      size={iconOnly ? 'icon' : 'md'}
      className={cn(!iconOnly && 'text-sm', className)}
      onClick={() => void run()}
      aria-label={iconOnly ? question.replace(/^¿|\?$/g, '') : undefined}
      title={iconOnly ? label : undefined}
    >
      <Trash2 className="size-4" aria-hidden />
      {!iconOnly && label}
    </Button>
  );
}

/** "54 equipos y 2 usuarios" or "Sin uso", under the name of a branch, user, brand or model. */
export function UsageNote({ usage, className }: { usage: UsageDto | undefined; className?: string }) {
  if (!usage) return null;
  return (
    <span className={cn('text-xs text-text-subtle', className)}>{describeUsage(usage) ?? 'Sin uso'}</span>
  );
}
