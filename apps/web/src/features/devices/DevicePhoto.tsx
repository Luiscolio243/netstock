import { useQuery } from '@tanstack/react-query';
import { Camera, ImageOff } from 'lucide-react';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui';
import { apiBlobUrl } from '../../lib/api';
import { cn } from '../../lib/format';
import { compressImage } from '../../lib/image';
import { useDeviceMutations } from '../../lib/queries';

/** Photos are behind auth, so they are fetched with the token and shown through an object URL. */
export function DevicePhoto({
  deviceId,
  hasPhoto,
  version,
  readOnly = false,
}: {
  deviceId: string;
  hasPhoto: boolean;
  version: string;
  readOnly?: boolean;
}) {
  const { uploadPhoto } = useDeviceMutations();
  const { data: url } = useQuery({
    queryKey: ['devices', 'photo', deviceId, version],
    queryFn: () => apiBlobUrl(`/devices/${deviceId}/photo`),
    enabled: hasPhoto,
    staleTime: Infinity,
    gcTime: 60_000,
  });

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      await uploadPhoto.mutateAsync({ id: deviceId, photo: await compressImage(file) });
      toast.success('Foto actualizada');
    } catch {
      toast.error('No se pudo subir la foto');
    }
  };

  return (
    <div className="space-y-2">
      {hasPhoto && url ? (
        <img
          src={url}
          alt="Foto del equipo"
          className="max-h-72 w-full rounded-md bg-surface-2 object-cover"
        />
      ) : (
        <div
          className={cn(
            'flex h-28 items-center justify-center gap-2 rounded-md border border-dashed border-border text-sm text-text-subtle',
            hasPhoto && 'animate-pulse bg-surface-2 motion-reduce:animate-none',
          )}
          role={hasPhoto ? 'status' : undefined}
        >
          <ImageOff className="size-5" aria-hidden /> {hasPhoto ? 'Cargando foto…' : 'Sin foto'}
        </div>
      )}
      {!readOnly && (
        <>
          <Button
            variant="secondary"
            block
            loading={uploadPhoto.isPending}
            onClick={() => document.getElementById(`photo-${deviceId}`)?.click()}
          >
            <Camera className="size-4" aria-hidden /> {hasPhoto ? 'Reemplazar foto' : 'Agregar foto'}
          </Button>
          <input
            id={`photo-${deviceId}`}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </>
      )}
    </div>
  );
}
