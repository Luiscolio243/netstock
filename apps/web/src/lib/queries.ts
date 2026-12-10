import type {
  AgentKeyDto,
  BranchDto,
  CaptureSource,
  CreateAgentKeyInput,
  CreatedAgentKeyDto,
  BrandDto,
  CreateBranchInput,
  CreateBrandInput,
  CreateDeviceInput,
  CreateModelInput,
  CreateUserInput,
  DeviceDetailDto,
  DeviceDto,
  DeviceModelDto,
  DeviceStatus,
  Paginated,
  UpdateBranchInput,
  UpdateBrandInput,
  UpdateDeviceInput,
  UpdateModelInput,
  UpdateUserInput,
  UserDto,
  VisionExtractResponse,
  VisionStatusResponse,
} from '@netstock/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export const keys = {
  brands: (all = false) => ['catalog', 'brands', all] as const,
  branches: ['branches'] as const,
  users: ['users'] as const,
  agentKeys: ['agent-keys'] as const,
  devices: (filters: DeviceFilters) => ['devices', 'list', filters] as const,
  device: (id: string) => ['devices', 'detail', id] as const,
};

export interface DeviceFilters {
  q?: string;
  status?: DeviceStatus | '';
  source?: CaptureSource | '';
  brandId?: string;
  branchId?: string;
  /** Calendar days (YYYY-MM-DD) in the device's local time zone. */
  from?: string;
  to?: string;
  page?: number;
}

/** Turns local calendar days into an inclusive [start of day, end of day] ISO range. */
const dayStart = (day?: string) => (day ? new Date(`${day}T00:00:00`).toISOString() : undefined);
const dayEnd = (day?: string) => (day ? new Date(`${day}T23:59:59.999`).toISOString() : undefined);

// ---------- Catalog ----------

export const useBrands = (includeInactive = false) =>
  useQuery({
    queryKey: keys.brands(includeInactive),
    queryFn: () => api<BrandDto[]>('/catalog/brands', { query: { includeInactive } }),
    staleTime: 5 * 60_000,
  });

function useInvalidate(prefix: readonly unknown[]) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: prefix });
}

export function useCatalogMutations() {
  const invalidate = useInvalidate(['catalog']);
  return {
    createBrand: useMutation({
      mutationFn: (body: CreateBrandInput) => api<BrandDto>('/catalog/brands', { method: 'POST', body }),
      onSuccess: invalidate,
    }),
    updateBrand: useMutation({
      mutationFn: ({ id, ...body }: UpdateBrandInput & { id: string }) =>
        api<BrandDto>(`/catalog/brands/${id}`, { method: 'PATCH', body }),
      onSuccess: invalidate,
    }),
    createModel: useMutation({
      mutationFn: (body: CreateModelInput) =>
        api<DeviceModelDto>('/catalog/models', { method: 'POST', body }),
      onSuccess: invalidate,
    }),
    updateModel: useMutation({
      mutationFn: ({ id, ...body }: UpdateModelInput & { id: string }) =>
        api<DeviceModelDto>(`/catalog/models/${id}`, { method: 'PATCH', body }),
      onSuccess: invalidate,
    }),
  };
}

// ---------- Branches & users ----------

export const useBranches = () =>
  useQuery({ queryKey: keys.branches, queryFn: () => api<BranchDto[]>('/branches'), staleTime: 5 * 60_000 });

export function useBranchMutations() {
  const invalidate = useInvalidate(keys.branches);
  return {
    create: useMutation({
      mutationFn: (body: CreateBranchInput) => api<BranchDto>('/branches', { method: 'POST', body }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: UpdateBranchInput & { id: string }) =>
        api<BranchDto>(`/branches/${id}`, { method: 'PATCH', body }),
      onSuccess: invalidate,
    }),
  };
}

export const useAgentKeys = () =>
  useQuery({ queryKey: keys.agentKeys, queryFn: () => api<AgentKeyDto[]>('/agent-keys') });

export function useAgentKeyMutations() {
  const invalidate = useInvalidate(keys.agentKeys);
  return {
    create: useMutation({
      mutationFn: (body: CreateAgentKeyInput) =>
        api<CreatedAgentKeyDto>('/agent-keys', { method: 'POST', body }),
      onSuccess: invalidate,
    }),
    revoke: useMutation({
      mutationFn: (id: string) => api<AgentKeyDto>(`/agent-keys/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => api<UserDto[]>('/users') });

export function useUserMutations() {
  const invalidate = useInvalidate(keys.users);
  return {
    create: useMutation({
      mutationFn: (body: CreateUserInput) => api<UserDto>('/users', { method: 'POST', body }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: UpdateUserInput & { id: string }) =>
        api<UserDto>(`/users/${id}`, { method: 'PATCH', body }),
      onSuccess: invalidate,
    }),
  };
}

// ---------- Devices ----------

export const useDevices = (filters: DeviceFilters) =>
  useQuery({
    queryKey: keys.devices(filters),
    queryFn: () =>
      api<Paginated<DeviceDto>>('/devices', {
        query: {
          ...filters,
          from: dayStart(filters.from),
          to: dayEnd(filters.to),
          page: filters.page ?? 1,
          pageSize: 20,
        },
      }),
    placeholderData: keepPreviousData,
  });

export const useDevice = (id: string | undefined) =>
  useQuery({
    queryKey: keys.device(id ?? ''),
    queryFn: () => api<DeviceDetailDto>(`/devices/${id}`),
    enabled: Boolean(id),
  });

export const lookupDevice = (serial: string) =>
  api<DeviceDetailDto>('/devices/lookup', { query: { serial } });

/** Whether the server has an AI vision provider configured (hides the "Leer con IA" button otherwise). */
export const useVisionStatus = () =>
  useQuery({
    queryKey: ['vision', 'status'],
    queryFn: () => api<VisionStatusResponse>('/vision/status'),
    staleTime: 5 * 60_000,
  });

export const extractLabel = (image: Blob) => {
  const form = new FormData();
  form.append('image', image, 'label.jpg');
  return api<VisionExtractResponse>('/vision/extract', { method: 'POST', body: form });
};

export function useDeviceMutations() {
  const qc = useQueryClient();
  const onSaved = (device: DeviceDetailDto) => {
    qc.setQueryData(keys.device(device.id), device);
    return qc.invalidateQueries({ queryKey: ['devices', 'list'] });
  };
  return {
    create: useMutation({
      mutationFn: (body: CreateDeviceInput) => api<DeviceDetailDto>('/devices', { method: 'POST', body }),
      onSuccess: onSaved,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: UpdateDeviceInput & { id: string }) =>
        api<DeviceDetailDto>(`/devices/${id}`, { method: 'PATCH', body }),
      onSuccess: onSaved,
    }),
    uploadPhoto: useMutation({
      mutationFn: ({ id, photo }: { id: string; photo: Blob }) => {
        const form = new FormData();
        form.append('photo', photo, 'photo.jpg');
        return api<DeviceDetailDto>(`/devices/${id}/photo`, { method: 'POST', body: form });
      },
      onSuccess: onSaved,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api<void>(`/devices/${id}`, { method: 'DELETE' }),
      onSuccess: () => qc.invalidateQueries({ queryKey: ['devices'] }),
    }),
  };
}
