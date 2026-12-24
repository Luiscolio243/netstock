import { Loader2, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, Card } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { compressImage } from '../../lib/image';
import { extractLabel, useVisionStatus } from '../../lib/queries';
import { toAiPrefill, type DevicePrefill } from './assign';
import { stashLabelPhoto } from './labelPhoto';

const MAX_BYTES = 5 * 1024 * 1024;

interface Props {
  disabled?: boolean;
  onBusyChange: (busy: boolean) => void;
  onRead: (prefill: DevicePrefill) => Promise<void> | void;
}

/** Fallback for labels whose barcode cannot be read: a photo is sent to the AI vision endpoint. */
export function AiLabelReader({ disabled, onBusyChange, onRead }: Props) {
  const { data: status } = useVisionStatus();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  if (!status?.enabled) return null;

  const read = async (file: File) => {
    setBusy(true);
    onBusyChange(true);
    try {
      // ~1600px JPEG keeps small print legible and weighs a few hundred KB.
      let image = await compressImage(file, 1600, 0.85);
      if (image.size > MAX_BYTES) image = await compressImage(file, 1200, 0.7);
      const result = await extractLabel(image);
      const prefill = { ...toAiPrefill(result), labelPhotoId: stashLabelPhoto(image) };
      if (result.fallbackUsed) toast.info(`Leído con el proveedor de respaldo (${result.provider})`);
      await onRead(prefill);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo procesar la foto');
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  };

  return (
    <Card className="space-y-3">
      <p className="flex items-start gap-2 text-sm font-medium text-text-muted">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden /> ¿El código de barras no se lee?
        Toma una foto de la etiqueta y la IA llena el formulario.
      </p>
      {/* No `loading` prop: the button text itself says it is reading, next to the spinner. */}
      <Button
        block
        variant="secondary"
        disabled={disabled || busy}
        aria-busy={busy || undefined}
        onClick={() => input.current?.click()}
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : (
          <Sparkles className="size-4" aria-hidden />
        )}{' '}
        {busy ? 'Leyendo etiqueta…' : 'Leer con IA'}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      <p className="text-xs text-text-subtle">
        Revisa siempre los datos: los campos en amarillo son los que la IA no pudo leer con seguridad.
      </p>
    </Card>
  );
}
