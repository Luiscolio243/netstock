import { zodResolver } from '@hookform/resolvers/zod';
import {
  createDeviceSchema,
  DEVICE_TYPE_LABELS,
  matchesSerialPattern,
  type CreateDeviceData,
  type CreateDeviceInput,
} from '@netstock/shared';
import { Camera, ImageOff, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StatusPicker } from '../../components/StatusPicker';
import { Button, Card, Field, Input, Select, Spinner, Textarea } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useBranches, useBrands } from '../../lib/queries';
import type { DevicePrefill, ReviewField } from '../scan/assign';

export interface DeviceFormValues extends CreateDeviceData {
  photo: Blob | null;
}

interface Props {
  initial: Partial<CreateDeviceInput>;
  submitLabel: string;
  /** Edit mode hides the photo picker (photos are replaced from the detail page). */
  allowPhoto?: boolean;
  /** AI read: preselected brand when the model could not be matched. */
  initialBrandId?: string;
  /** AI read: fields to highlight in amber until the technician edits them. */
  review?: ReviewField[];
  aiRead?: DevicePrefill['aiRead'];
  /** AI read: the label photo, offered as the device photo. */
  labelPhoto?: Blob | null;
  onSubmit: (values: DeviceFormValues) => Promise<void>;
}

const REVIEW_LABELS: Record<ReviewField, string> = {
  brand: 'marca',
  modelId: 'modelo',
  serial: 'S/N',
  mac: 'MAC',
  gponSn: 'GPON SN',
};
const REVIEW_HINT = '⚠ La IA no está segura de este valor: compáralo con la etiqueta.';
const aiReadHint = (read: string | null | undefined, what: string) =>
  read ? `⚠ La IA leyó "${read}"` : `⚠ La IA no encontró ${what}`;

type ExtraRow = { key: string; value: string };

export function DeviceForm({
  initial,
  submitLabel,
  allowPhoto = true,
  initialBrandId: brandHint,
  review = [],
  aiRead,
  labelPhoto = null,
  onSubmit,
}: Props) {
  const { data: brands, isLoading } = useBrands();
  const { data: branches } = useBranches();
  const { user } = useAuth();
  const initialBrandId = useMemo(
    () => brands?.find((b) => b.models.some((m) => m.id === initial.modelId))?.id ?? brandHint ?? '',
    [brands, initial.modelId, brandHint],
  );
  const [brandEdited, setBrandEdited] = useState(false);
  // The user's pick wins; until then the brand follows the model being edited (or the AI hint).
  const [pickedBrandId, setBrandId] = useState<string | null>(null);
  const brandId = pickedBrandId ?? initialBrandId;
  const [extras, setExtras] = useState<ExtraRow[]>(
    Object.entries(initial.extraIds ?? {}).map(([key, value]) => ({ key, value })),
  );
  const [photo, setPhoto] = useState<Blob | null>(labelPhoto);
  const [attachPhoto, setAttachPhoto] = useState(true);
  const photoIsLabel = Boolean(labelPhoto && photo === labelPhoto);

  // One object URL per photo, revoked when the photo changes or the form unmounts.
  const photoPreview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => void (photoPreview && URL.revokeObjectURL(photoPreview)), [photoPreview]);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<CreateDeviceInput, unknown, CreateDeviceData>({
    resolver: zodResolver(createDeviceSchema),
    defaultValues: {
      serial: '',
      mac: '',
      gponSn: '',
      notes: '',
      source: 'MANUAL',
      ...initial,
      modelId: initial.modelId ?? '',
      branchId: initial.branchId ?? user?.branchId ?? '',
    },
  });

  // The <select> options arrive after the form is built, and until then the browser shows the
  // first option while the form keeps another value (a Yécora technician saw "Los Mochis").
  // Put the form's value back on the select once the lists load; users without a branch get the
  // first active one.
  const branchValue = useWatch({ control, name: 'branchId' });
  useEffect(() => {
    if (!branches) return;
    setValue('branchId', branchValue || (branches.find((b) => b.active)?.id ?? ''));
  }, [branches, branchValue, setValue]);
  const modelValue = useWatch({ control, name: 'modelId' });
  useEffect(() => {
    if (brands && modelValue) setValue('modelId', modelValue);
  }, [brands, modelValue, setValue]);

  const brand = brands?.find((b) => b.id === brandId);
  const serial = useWatch({ control, name: 'serial' });
  const serialLooksOff = Boolean(
    serial && brand?.serialPattern && !matchesSerialPattern(serial, brand.serialPattern),
  );

  // A flagged field stays amber until the technician touches it.
  const needsReview = (field: ReviewField) =>
    review.includes(field) && (field === 'brand' ? !brandEdited : !dirtyFields[field]);
  const pending = review.filter(needsReview);

  const submit = handleSubmit(async (data) => {
    const extraIds = Object.fromEntries(
      extras.filter((r) => r.key.trim() && r.value.trim()).map((r) => [r.key.trim(), r.value.trim()]),
    );
    await onSubmit({
      ...data,
      extraIds: Object.keys(extraIds).length ? extraIds : null,
      photo: photoIsLabel && !attachPhoto ? null : photo,
    });
  });

  if (isLoading) return <Spinner />;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {pending.length > 0 && (
        <div
          role="status"
          className="flex gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200"
        >
          <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Revisa contra la etiqueta: <strong>{pending.map((f) => REVIEW_LABELS[f]).join(', ')}</strong>. La
            IA no pudo leerlos con seguridad.
          </p>
        </div>
      )}
      <Card className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Marca"
            htmlFor="brand"
            warning={needsReview('brand') ? aiReadHint(aiRead?.brand, 'la marca') : undefined}
          >
            <Select
              id="brand"
              value={brandId}
              warn={needsReview('brand')}
              onChange={(e) => {
                setBrandEdited(true);
                setBrandId(e.target.value);
                const models = brands?.find((b) => b.id === e.target.value)?.models ?? [];
                setValue('modelId', models.length === 1 ? models[0].id : '', { shouldValidate: false });
              }}
            >
              <option value="">Elegir…</option>
              {brands?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Modelo"
            htmlFor="modelId"
            error={errors.modelId && 'Elige el modelo'}
            warning={needsReview('modelId') ? aiReadHint(aiRead?.model, 'el modelo') : undefined}
          >
            <Select
              id="modelId"
              disabled={!brand}
              invalid={Boolean(errors.modelId)}
              warn={needsReview('modelId')}
              {...register('modelId')}
            >
              <option value="">{brand ? 'Elegir…' : '—'}</option>
              {brand?.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {DEVICE_TYPE_LABELS[m.type]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="S/N (serial de la etiqueta)"
          htmlFor="serial"
          error={errors.serial?.message}
          warning={needsReview('serial') ? REVIEW_HINT : undefined}
          hint={
            serialLooksOff
              ? `⚠ No coincide con el formato habitual de ${brand?.name}. Verifícalo.`
              : undefined
          }
        >
          <Input
            id="serial"
            className="font-mono uppercase"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            invalid={Boolean(errors.serial)}
            warn={needsReview('serial')}
            {...register('serial')}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="MAC (opcional)"
            htmlFor="mac"
            error={errors.mac?.message}
            warning={needsReview('mac') ? REVIEW_HINT : undefined}
          >
            <Input
              id="mac"
              className="font-mono uppercase"
              placeholder="AA:BB:CC:DD:EE:FF"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              invalid={Boolean(errors.mac)}
              warn={needsReview('mac')}
              {...register('mac')}
            />
          </Field>
          <Field
            label="GPON SN (opcional)"
            htmlFor="gponSn"
            error={errors.gponSn?.message}
            warning={needsReview('gponSn') ? REVIEW_HINT : undefined}
          >
            <Input
              id="gponSn"
              className="font-mono uppercase"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              warn={needsReview('gponSn')}
              {...register('gponSn')}
            />
          </Field>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-300">Otros identificadores</span>
            <Button
              type="button"
              variant="ghost"
              className="min-h-8 px-2 text-sm"
              onClick={() => setExtras((rows) => [...rows, { key: '', value: '' }])}
              disabled={extras.length >= 10}
            >
              <Plus className="size-4" aria-hidden /> Agregar
            </Button>
          </div>
          {extras.map((row, i) => (
            <div key={i} className="flex gap-2">
              <Input
                aria-label="Nombre del identificador"
                placeholder="Ej. Device ID"
                className="w-2/5"
                value={row.key}
                onChange={(e) =>
                  setExtras((rows) => rows.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)))
                }
              />
              <Input
                aria-label="Valor del identificador"
                className="flex-1 font-mono"
                value={row.value}
                onChange={(e) =>
                  setExtras((rows) => rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))
                }
              />
              <button
                type="button"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-800 hover:text-red-300"
                aria-label="Quitar identificador"
                onClick={() => setExtras((rows) => rows.filter((_, j) => j !== i))}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-3">
        <Field label="Sucursal" htmlFor="branchId">
          <Select id="branchId" {...register('branchId')}>
            {branches
              ?.filter((b) => b.active || b.id === branchValue)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.active ? b.name : `${b.name} (inactiva)`}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Estado" error={errors.status && 'Elige un estado'}>
          <Controller
            control={control}
            name="status"
            render={({ field }) => <StatusPicker value={field.value} onChange={field.onChange} />}
          />
        </Field>
        <Field label="Notas (opcional)" htmlFor="notes" error={errors.notes?.message}>
          <Textarea
            id="notes"
            placeholder="Ej. Puerto PON quemado, sin LED de power…"
            {...register('notes')}
          />
        </Field>

        {allowPhoto && (
          <div className="space-y-2">
            <span className="text-sm font-medium text-slate-300">Foto (opcional)</span>
            {photoPreview ? (
              <div className="relative">
                <img
                  src={photoPreview}
                  alt={photoIsLabel ? 'Foto de la etiqueta' : 'Vista previa'}
                  className={`max-h-60 w-full rounded-xl object-cover ${photoIsLabel && !attachPhoto ? 'opacity-40' : ''}`}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="absolute top-2 right-2 min-h-9 px-2"
                  onClick={() => setPhoto(null)}
                >
                  <ImageOff className="size-4" aria-hidden /> Quitar
                </Button>
                {photoIsLabel && (
                  <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      className="size-5 accent-brand-500"
                      checked={attachPhoto}
                      onChange={(e) => setAttachPhoto(e.target.checked)}
                    />
                    Adjuntar esta foto de la etiqueta al equipo
                  </label>
                )}
              </div>
            ) : (
              <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 text-sm text-slate-300 hover:border-slate-500">
                <Camera className="size-5" aria-hidden /> Tomar o elegir foto
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
          </div>
        )}
      </Card>

      <Button type="submit" block loading={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
