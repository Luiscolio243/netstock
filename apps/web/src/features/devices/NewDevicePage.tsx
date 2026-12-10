import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { compressImage } from '../../lib/image';
import { useDeviceMutations } from '../../lib/queries';
import type { DevicePrefill } from '../scan/assign';
import { getLabelPhoto } from '../scan/labelPhoto';
import { DeviceForm, type DeviceFormValues } from './DeviceForm';

export function NewDevicePage() {
  const navigate = useNavigate();
  const prefill = (useLocation().state as { prefill?: DevicePrefill } | null)?.prefill;
  const { create, uploadPhoto } = useDeviceMutations();
  const labelPhoto = getLabelPhoto(prefill?.labelPhotoId);

  const onSubmit = async ({ photo, ...data }: DeviceFormValues) => {
    try {
      const device = await create.mutateAsync(data);
      if (photo) {
        try {
          // The label photo was already compressed before the AI read.
          const upload = photo === labelPhoto ? photo : await compressImage(photo);
          await uploadPhoto.mutateAsync({ id: device.id, photo: upload });
        } catch {
          toast.warning('Equipo guardado, pero la foto no se pudo subir. Puedes intentarlo desde su ficha.');
        }
      }
      toast.success(`Equipo ${device.serial} registrado`);
      navigate(`/devices/${device.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DEVICE_EXISTS' && err.body.deviceId) {
        toast.info(err.message, { description: 'Mostrando el registro existente' });
        navigate(`/devices/${err.body.deviceId}`, { replace: true, state: { fromScan: true } });
        return;
      }
      toast.error(err instanceof ApiError ? err.message : 'No se pudo guardar el equipo');
    }
  };

  return (
    <div>
      <PageHeader
        title="Registrar equipo"
        subtitle={
          prefill?.source === 'BARCODE'
            ? 'Datos leídos de la etiqueta: revísalos antes de guardar'
            : prefill?.source === 'AI_VISION'
              ? 'Datos leídos con IA de la foto: revísalos contra la etiqueta antes de guardar'
              : undefined
        }
      />
      <DeviceForm
        initial={{
          serial: prefill?.serial ?? '',
          mac: prefill?.mac ?? '',
          gponSn: prefill?.gponSn ?? '',
          extraIds: prefill?.extraIds,
          modelId: prefill?.modelId,
          source: prefill?.source ?? 'MANUAL',
        }}
        initialBrandId={prefill?.brandId}
        review={prefill?.lowConfidence}
        aiRead={prefill?.aiRead}
        labelPhoto={labelPhoto}
        submitLabel="Guardar equipo"
        onSubmit={onSubmit}
      />
    </div>
  );
}
