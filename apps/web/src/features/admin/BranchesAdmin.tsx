import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Card, Input, SkeletonRows } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/format';
import { useBranchMutations, useBranches } from '../../lib/queries';
import { BRANCH_COLUMNS, ListHead } from './AdminList';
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
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Sucursales</h2>
      {isLoading ? (
        <SkeletonRows rows={3} inset={false} />
      ) : (
        <div>
          <ListHead columns={BRANCH_COLUMNS} labels={['Nombre', 'Código', 'Acciones']} />
          <ul className="divide-y divide-border">
            {branches?.map((b) => (
              <li
                key={b.id}
                className={cn(
                  'flex items-center justify-between gap-2 py-3 lg:grid lg:gap-4',
                  BRANCH_COLUMNS,
                )}
              >
                <span className="min-w-0">
                  <span className={b.active ? 'font-medium text-text' : 'text-text-subtle line-through'}>
                    {b.name} <span className="serial text-xs text-text-muted lg:hidden">{b.code}</span>
                  </span>
                  <UsageNote usage={b.usage} className="block" />
                </span>
                <span className="serial hidden text-sm text-text-muted lg:block">{b.code}</span>
                <span className="flex shrink-0 items-center gap-1 lg:justify-end">
                  <DeleteButton
                    usage={b.usage}
                    question={`¿Borrar la sucursal ${b.name}?`}
                    done={`Sucursal ${b.name} borrada`}
                    onDelete={() => remove.mutateAsync(b.id)}
                  />
                  <Button
                    variant="secondary"
                    className="text-sm"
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
        </div>
      )}
      <form
        onSubmit={submit}
        className="grid grid-cols-[1fr_7rem] gap-2 border-t border-border pt-4 lg:grid-cols-[1fr_8rem_auto]"
      >
        <Input
          aria-label="Nombre de la sucursal"
          placeholder="Nombre"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          aria-label="Código"
          placeholder="Código"
          className="serial uppercase"
          maxLength={10}
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          className="col-span-2 lg:col-span-1"
          loading={create.isPending}
          disabled={!name.trim() || !code.trim()}
        >
          <Plus className="size-4" aria-hidden /> Agregar sucursal
        </Button>
      </form>
    </Card>
  );
}
