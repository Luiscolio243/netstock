import type { CreatedAgentKeyDto } from '@netstock/shared';
import { Check, Copy, KeyRound, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Card, Input, Select, Spinner } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { useAgentKeyMutations, useAgentKeys, useBranches } from '../../lib/queries';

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
        <Card className="space-y-2 border-emerald-500/40 bg-emerald-500/10">
          <p className="text-sm font-semibold text-emerald-200">
            Key "{created.name}" creada. Cópiala ahora: no se vuelve a mostrar.
          </p>
          <div className="flex gap-2">
            <code className="min-w-0 flex-1 rounded-lg bg-slate-950 px-2.5 py-2 font-mono text-xs break-all select-all">
              {created.key}
            </code>
            <Button variant="secondary" className="shrink-0" onClick={copy} aria-label="Copiar key">
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            </Button>
          </div>
          <p className="text-xs text-slate-400">
            Pégala en <span className="font-mono">agent/config.yaml</span> como{' '}
            <span className="font-mono">api_key</span>.
          </p>
          <Button variant="ghost" className="min-h-8 px-2 text-xs" onClick={() => setCreated(null)}>
            Ya la guardé
          </Button>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <KeyRound className="size-4 text-violet-300" aria-hidden /> API keys del agente MikroTik
        </h2>
        {isLoading ? (
          <Spinner />
        ) : !keys?.length ? (
          <p className="text-sm text-slate-400">
            Aún no hay keys. Crea una para cada PC que corra el agente.
          </p>
        ) : (
          <ul className="divide-y divide-slate-800">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className={`min-w-0 ${k.revokedAt ? 'text-slate-500' : ''}`}>
                  <p className="truncate font-medium">
                    {k.name} <span className="font-mono text-xs text-slate-400">{k.prefix}…</span>
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {k.branch ? k.branch.name : 'Cualquier sucursal'} ·{' '}
                    {k.revokedAt
                      ? `Revocada ${formatDateTime(k.revokedAt)}`
                      : k.lastUsedAt
                        ? `Último uso ${formatDateTime(k.lastUsedAt)}`
                        : 'Sin usar'}
                  </p>
                </div>
                {!k.revokedAt && (
                  <Button
                    variant="ghost"
                    className="min-h-8 shrink-0 px-2 text-xs text-red-300"
                    onClick={() => void onRevoke(k.id, k.name)}
                  >
                    Revocar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submit} className="grid gap-2 border-t border-slate-800 pt-3 sm:grid-cols-2">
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
            className="sm:col-span-2"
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
