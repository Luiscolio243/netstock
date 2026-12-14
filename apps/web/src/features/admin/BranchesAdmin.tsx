import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Card, Input, Spinner } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useBranchMutations, useBranches } from '../../lib/queries';
import { DeleteButton, UsageNote } from './DeleteButton';

export function BranchesAdmin() {
  const { data: branches, isLoading } = useBranches();
  const { create, update, remove } = useBranchMutations();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await create.mutateAsync({ name: name.trim(), code: code.trim().toUpperCase() });
      toast.success(`Sucursal ${name.trim()} creada`);
      setName('');
      setCode('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo crear la sucursal');
    }
  };

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Sucursales</h2>
      {isLoading ? (
        <Spinner />
      ) : (
        <ul className="divide-y divide-slate-800">
          {branches?.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 py-2.5">
              <span className="min-w-0">
                <span className={b.active ? '' : 'text-slate-500 line-through'}>
                  {b.name} <span className="font-mono text-xs text-slate-400">{b.code}</span>
                </span>
                <UsageNote usage={b.usage} className="block" />
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <DeleteButton
                  usage={b.usage}
                  question={`¿Borrar la sucursal ${b.name}?`}
                  done={`Sucursal ${b.name} borrada`}
                  onDelete={() => remove.mutateAsync(b.id)}
                />
                <Button
                  variant="ghost"
                  className="min-h-8 px-2 text-xs"
                  onClick={() =>
                    void update
                      .mutateAsync({ id: b.id, active: !b.active })
                      .catch((err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Error'))
                  }
                >
                  {b.active ? 'Desactivar' : 'Activar'}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="grid grid-cols-[1fr_6rem] gap-2 border-t border-slate-800 pt-3">
        <Input
          aria-label="Nombre de la sucursal"
          placeholder="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          aria-label="Código"
          placeholder="Código"
          className="font-mono uppercase"
          maxLength={10}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          className="col-span-2"
          loading={create.isPending}
          disabled={!name.trim() || !code.trim()}
        >
          <Plus className="size-4" aria-hidden /> Agregar sucursal
        </Button>
      </form>
    </Card>
  );
}
