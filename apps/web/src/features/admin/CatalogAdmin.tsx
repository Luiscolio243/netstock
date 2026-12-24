import { DEVICE_TYPE_LABELS, DEVICE_TYPES, type BrandDto, type DeviceType } from '@netstock/shared';
import { ChevronDown, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Card, Field, Input, Select, SkeletonRows } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/format';
import { useBrands, useCatalogMutations } from '../../lib/queries';
import { MODEL_COLUMNS } from './AdminList';
import { DeleteButton, UsageNote } from './DeleteButton';

const errorMessage = (err: unknown) => (err instanceof ApiError ? err.message : 'Ocurrió un error');

function NewModelForm({ brand }: { brand: BrandDto }) {
  const { createModel } = useCatalogMutations();
  const [name, setName] = useState('');
  const [type, setType] = useState<DeviceType>(brand.models[0]?.type ?? 'ONU');
  const [aliases, setAliases] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await createModel.mutateAsync({
        brandId: brand.id,
        name: name.trim(),
        type,
        aliases: aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      });
      toast.success(`Modelo ${name.trim()} agregado a ${brand.name}`);
      setName('');
      setAliases('');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <form
      onSubmit={submit}
      className="grid grid-cols-2 gap-2 rounded-md border border-border bg-surface-2 p-3"
    >
      <Input
        aria-label="Nombre del modelo"
        placeholder="Nuevo modelo"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Select
        aria-label="Tipo de equipo"
        value={type}
        onChange={(e) => setType(e.target.value as DeviceType)}
      >
        {DEVICE_TYPES.map((t) => (
          <option key={t} value={t}>
            {DEVICE_TYPE_LABELS[t]}
          </option>
        ))}
      </Select>
      <Input
        aria-label="Alias"
        placeholder="Alias separados por coma (opcional)"
        className="col-span-2"
        value={aliases}
        onChange={(e) => setAliases(e.target.value)}
      />
      <Button type="submit" variant="secondary" className="col-span-2" loading={createModel.isPending}>
        <Plus className="size-4" aria-hidden /> Agregar modelo
      </Button>
    </form>
  );
}

function BrandCard({ brand }: { brand: BrandDto }) {
  const { updateBrand, updateModel, removeBrand, removeModel } = useCatalogMutations();
  const [open, setOpen] = useState(false);

  const toggle = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <li className="rounded-md border border-border bg-surface-2/40">
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md px-4 py-3 text-left transition-colors hover:bg-surface-2"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span
          className={brand.active ? 'font-medium text-text' : 'font-medium text-text-subtle line-through'}
        >
          {brand.name}{' '}
          <span className="text-sm font-normal text-text-muted">
            ({brand.models.length} {brand.models.length === 1 ? 'modelo' : 'modelos'}
            {brand.usage && ` · ${brand.usage.devices} ${brand.usage.devices === 1 ? 'equipo' : 'equipos'}`})
          </span>
        </span>
        <ChevronDown
          className={cn('size-5 shrink-0 text-text-muted transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open && (
        <div className="space-y-4 border-t border-border p-4">
          <ul className="divide-y divide-border">
            {brand.models.map((m) => (
              <li
                key={m.id}
                className={cn(
                  'flex items-center justify-between gap-2 py-2 text-sm lg:grid lg:gap-4',
                  MODEL_COLUMNS,
                )}
              >
                <span className={cn('min-w-0', m.active ? 'text-text' : 'text-text-subtle line-through')}>
                  <span className="font-medium">{m.name}</span>{' '}
                  <span className="text-xs text-text-muted lg:hidden">· {DEVICE_TYPE_LABELS[m.type]}</span>{' '}
                  <UsageNote usage={m.usage} className="lg:hidden" />
                  {m.aliases.length > 0 && (
                    <span className="block text-xs text-text-subtle">Alias: {m.aliases.join(', ')}</span>
                  )}
                </span>
                <span className="hidden text-text-muted lg:block">{DEVICE_TYPE_LABELS[m.type]}</span>
                <UsageNote usage={m.usage} className="hidden lg:block" />
                <span className="flex shrink-0 items-center gap-1 lg:justify-end">
                  <Button
                    variant="ghost"
                    className="text-sm"
                    onClick={() =>
                      toggle(
                        () => updateModel.mutateAsync({ id: m.id, active: !m.active }),
                        m.active ? 'Modelo desactivado' : 'Modelo activado',
                      )
                    }
                  >
                    {m.active ? 'Desactivar' : 'Activar'}
                  </Button>
                  <DeleteButton
                    usage={m.usage}
                    iconOnly
                    question={`¿Borrar el modelo ${brand.name} ${m.name}?`}
                    done={`Modelo ${m.name} borrado`}
                    onDelete={() => removeModel.mutateAsync(m.id)}
                  />
                </span>
              </li>
            ))}
          </ul>
          <NewModelForm brand={brand} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="secondary"
              className="text-sm sm:flex-1"
              onClick={() =>
                toggle(
                  () => updateBrand.mutateAsync({ id: brand.id, active: !brand.active }),
                  brand.active ? 'Marca desactivada' : 'Marca activada',
                )
              }
            >
              {brand.active ? 'Desactivar marca' : 'Activar marca'}
            </Button>
            <DeleteButton
              usage={brand.usage}
              label="Borrar marca"
              className="sm:flex-1"
              question={
                brand.models.length === 0
                  ? `¿Borrar la marca ${brand.name}?`
                  : brand.models.length === 1
                    ? `¿Borrar la marca ${brand.name} y su modelo ${brand.models[0]!.name}?`
                    : `¿Borrar la marca ${brand.name} y sus ${brand.models.length} modelos?`
              }
              done={`Marca ${brand.name} borrada`}
              onDelete={() => removeBrand.mutateAsync(brand.id)}
            />
          </div>
        </div>
      )}
    </li>
  );
}

export function CatalogAdmin() {
  const { data: brands, isLoading } = useBrands(true);
  const { createBrand } = useCatalogMutations();
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await createBrand.mutateAsync({ name: name.trim(), serialPattern: pattern.trim() || null });
      toast.success(`Marca ${name.trim()} creada. Ahora agrégale modelos.`);
      setName('');
      setPattern('');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Catálogo de marcas y modelos</h2>
        <p className="max-w-prose text-sm text-text-muted">
          Las marcas y modelos nuevos aparecen de inmediato en el formulario, la lista y los reportes. Los que
          ya tienen equipos se desactivan para conservar el historial; solo los que no tienen ninguno se
          pueden borrar.
        </p>
      </div>
      {isLoading ? (
        <SkeletonRows rows={3} inset={false} />
      ) : (
        <ul className="space-y-2">
          {brands?.map((b) => (
            <BrandCard key={b.id} brand={b} />
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="space-y-3 border-t border-border pt-4">
        <Field label="Nueva marca" htmlFor="brand-name">
          <Input
            id="brand-name"
            placeholder="Ej. Huawei"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field
          label="Formato del serial (opcional)"
          htmlFor="brand-pattern"
          hint="Expresión regular. Si un serial no coincide se muestra un aviso, pero no bloquea el guardado."
        >
          <Input
            id="brand-pattern"
            className="serial"
            placeholder="^[A-Z0-9]{12}$"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="secondary" block loading={createBrand.isPending}>
          <Plus className="size-4" aria-hidden /> Crear marca
        </Button>
      </form>
    </Card>
  );
}
