import type { CreatedAgentKeyDto } from '@netstock/shared';
import { Check, Copy, KeyRound, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Card, EmptyState, Input, Select, SkeletonRows } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { cn, formatDateTime } from '../../lib/format';
import { useAgentKeyMutations, useAgentKeys, useBranches } from '../../lib/queries';
import { AGENT_KEY_COLUMNS, ListHead } from './AdminList';

/** API keys used by the MikroTik agent (X-Agent-Key). The full key is shown only once. */
export function AgentKeysAdmin() {
  const { data: keys, isLoading } = useAgentKeys();
  const { data: branches } = useBranches();
  const { create, revoke } = useAgentKeyMutations();
  const [name, setName] = useState('');
  const [branchId, setBranchId] = useState('');
  const [created, setCreated] = useState<CreatedAgentKeyDto | null>(null);
  const [copied, setCopied] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const key = await create.mutateAsync({ name: name.trim(), branchId });
      setCreated(key);
      setCopied(false);
      setName('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo crear la API key');
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.key);
      setCopied(true);
    } catch {
      toast.error('No se pudo copiar; selecciónala y cópiala a mano');
    }
  };

  const onRevoke = async (id: string, keyName: string) => {
    if (!window.confirm(`¿Revocar la key "${keyName}"? El agente que la use dejará de poder enviar equipos.`))
      return;
    try {
      await revoke.mutateAsync(id);
      toast.success(`Key "${keyName}" revocada`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo revocar');
    }
  };

  return (
    <div className="space-y-4">
      {created && (
        <Card tone="brand" className="space-y-3">
          <p className="flex items-start gap-2 text-sm font-semibold text-text" role="status">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
            Key "{created.name}" creada. Cópiala ahora: no se vuelve a mostrar.
          </p>
          <div className="flex gap-2">
            <code className="serial min-w-0 flex-1 rounded-md border border-border bg-bg px-3 py-2.5 text-sm break-all text-text select-all">
              {created.key}
            </code>
            <Button variant="secondary" size="icon" onClick={copy} aria-label="Copiar key">
              {copied ? (
                <Check className="size-4 text-success" aria-hidden />
              ) : (
                <Copy className="size-4" aria-hidden />
              )}
            </Button>
          </div>
          <p className="text-sm text-text-muted">
            Pégala en <span className="serial text-text">agent/config.yaml</span> como{' '}
            <span className="serial text-text">api_key</span>.
          </p>
          <Button variant="ghost" className="text-sm" onClick={() => setCreated(null)}>
            Ya la guardé
          </Button>
        </Card>
      )}

      <Card className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound className="size-5 text-brand" aria-hidden /> API keys del agente MikroTik
        </h2>
        {isLoading ? (
          <SkeletonRows rows={3} inset={false} />
        ) : !keys?.length ? (
          <EmptyState icon={<KeyRound className="size-8" />} title="Aún no hay keys.">
            Crea una para cada PC que corra el agente.
          </EmptyState>
        ) : (
          <div>
            <ListHead columns={AGENT_KEY_COLUMNS} labels={['Nombre', 'Sucursal', 'Último uso', 'Acciones']} />
            <ul className="divide-y divide-border">
              {keys.map((k) => {
                const branch = k.branch ? k.branch.name : 'Cualquier sucursal';
                const use = k.revokedAt
                  ? `Revocada ${formatDateTime(k.revokedAt)}`
                  : k.lastUsedAt
                    ? `Último uso ${formatDateTime(k.lastUsedAt)}`
                    : 'Sin usar';
                return (
                  <li
                    key={k.id}
                    className={cn(
                      'flex items-center justify-between gap-3 py-3 lg:grid lg:gap-4',
                      AGENT_KEY_COLUMNS,
                      k.revokedAt && 'text-text-subtle',
                    )}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        <span className={k.revokedAt ? 'line-through' : 'text-text'}>{k.name}</span>{' '}
                        <span className="serial text-xs text-text-muted">{k.prefix}…</span>
                      </p>
                      <p className="truncate text-sm text-text-muted lg:hidden">
                        {branch} · {use}
                      </p>
                    </div>
                    <span className="hidden truncate text-sm lg:block">{branch}</span>
                    <span className="hidden text-sm text-text-muted lg:block">{use}</span>
                    <span className="flex shrink-0 justify-end">
                      {!k.revokedAt && (
                        <Button
                          variant="danger-ghost"
                          className="text-sm"
                          onClick={() => void onRevoke(k.id, k.name)}
                        >
                          Revocar
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <form
          onSubmit={submit}
          className="grid gap-2 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]"
        >
          <Input
            aria-label="Nombre de la key"
            placeholder="Ej. Banco de pruebas LMM"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Select
            aria-label="Sucursal de la key"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
          >
            <option value="">Cualquier sucursal</option>
            {branches
              ?.filter((b) => b.active)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  Solo {b.name}
                </option>
              ))}
          </Select>
          <Button
            type="submit"
            variant="secondary"
            className="sm:col-span-2 lg:col-span-1"
            loading={create.isPending}
            disabled={name.trim().length < 2}
          >
            <Plus className="size-4" aria-hidden /> Crear API key
          </Button>
        </form>
      </Card>
    </div>
  );
}
