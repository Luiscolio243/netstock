import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader, Spinner } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useDevice, useDeviceMutations } from '../../lib/queries';
import { DeviceForm, type DeviceFormValues } from './DeviceForm';

export function EditDevicePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: device, isLoading } = useDevice(id);
  const { update } = useDeviceMutations();

  if (isLoading || !device) return <Spinner />;

  const onSubmit = async ({ photo: _photo, source: _source, ...data }: DeviceFormValues) => {
    try {
      await update.mutateAsync({ id: device.id, ...data });
      toast.success('Cambios guardados');
      navigate(`/devices/${device.id}`, { replace: true });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudieron guardar los cambios');
    }
  };

  return (
    <div>
      <PageHeader title="Editar equipo" subtitle={<span className="font-mono">{device.serial}</span>} />
      <DeviceForm
        initial={{
          serial: device.serial,
          mac: device.mac ?? '',
          gponSn: device.gponSn ?? '',
          extraIds: device.extraIds ?? undefined,
          modelId: device.model.id,
          branchId: device.branch.id,
          status: device.status,
          notes: device.notes ?? '',
          source: device.source,
        }}
        allowPhoto={false}
        submitLabel="Guardar cambios"
        onSubmit={onSubmit}
      />
    </div>
  );
}
