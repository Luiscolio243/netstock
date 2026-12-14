import { DEVICE_TYPE_LABELS, DEVICE_TYPES, type BrandDto, type DeviceType } from '@netstock/shared';
import { ChevronDown, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Card, Field, Input, Select, Spinner } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useBrands, useCatalogMutations } from '../../lib/queries';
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
    <form onSubmit={submit} className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/60 p-3">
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
    <li className="rounded-xl border border-slate-800">
      <button
        type="button"
        className="flex w-full items-center justify-between px-3 py-3 text-left"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className={brand.active ? 'font-medium' : 'font-medium text-slate-500 line-through'}>
          {brand.name}{' '}
          <span className="text-xs font-normal text-slate-400">
            ({brand.models.length} {brand.models.length === 1 ? 'modelo' : 'modelos'}
            {brand.usage && ` · ${brand.usage.devices} ${brand.usage.devices === 1 ? 'equipo' : 'equipos'}`})
          </span>
        </span>
        <ChevronDown className={`size-4 transition ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-800 p-3">
          <ul className="space-y-1">
            {brand.models.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                <span className={m.active ? '' : 'text-slate-500 line-through'}>
                  {m.name} <span className="text-xs text-slate-400">· {DEVICE_TYPE_LABELS[m.type]}</span>{' '}
                  <UsageNote usage={m.usage} />
                  {m.aliases.length > 0 && (
                    <span className="block text-xs text-slate-500">Alias: {m.aliases.join(', ')}</span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  className="min-h-8 px-2 text-xs"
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
              </li>
            ))}
          </ul>
          <NewModelForm brand={brand} />
          <Button
            variant="ghost"
            block
            className="text-sm"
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
            className="min-h-11 w-full text-sm"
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
    <Card className="space-y-3">
      <div>
        <h2 className="font-semibold">Catálogo de marcas y modelos</h2>
        <p className="text-sm text-slate-400">
          Las marcas y modelos nuevos aparecen de inmediato en el formulario, la lista y los reportes. Los que
          ya tienen equipos se desactivan para conservar el historial; solo los que no tienen ninguno se
          pueden borrar.
        </p>
      </div>
      {isLoading ? (
        <Spinner />
      ) : (
        <ul className="space-y-2">
          {brands?.map((b) => (
            <BrandCard key={b.id} brand={b} />
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="space-y-2 border-t border-slate-800 pt-3">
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
            className="font-mono"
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
