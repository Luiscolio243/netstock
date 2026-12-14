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
  ImportPreviewDto,
  ImportResultDto,
  Paginated,
  StatsResponse,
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
import { api, apiDownload } from './api';

export const keys = {
  brands: (all = false) => ['catalog', 'brands', all] as const,
  branches: ['branches'] as const,
  users: ['users'] as const,
  agentKeys: ['agent-keys'] as const,
  devices: (filters: DeviceFilters) => ['devices', 'list', filters] as const,
  device: (id: string) => ['devices', 'detail', id] as const,
  stats: (filters: StatsFilters) => ['stats', filters] as const,
};

export interface StatsFilters {
  /** Calendar days (YYYY-MM-DD). */
  from?: string;
  to?: string;
  branchId?: string;
  bucket: 'day' | 'week';
}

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
    removeBrand: useMutation({
      mutationFn: (id: string) => api<void>(`/catalog/brands/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
    removeModel: useMutation({
      mutationFn: (id: string) => api<void>(`/catalog/models/${id}`, { method: 'DELETE' }),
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
    remove: useMutation({
      mutationFn: (id: string) => api<void>(`/branches/${id}`, { method: 'DELETE' }),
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
    remove: useMutation({
      mutationFn: (id: string) => api<void>(`/users/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

// ---------- Devices ----------

/** Same query string for the list and the Excel export, so the file matches what is on screen. */
const deviceQuery = ({ page: _page, ...filters }: DeviceFilters) => ({
  ...filters,
  from: dayStart(filters.from),
  to: dayEnd(filters.to),
});

export const useDevices = (filters: DeviceFilters) =>
  useQuery({
    queryKey: keys.devices(filters),
    queryFn: () =>
      api<Paginated<DeviceDto>>('/devices', {
        query: { ...deviceQuery(filters), page: filters.page ?? 1, pageSize: 20 },
      }),
    placeholderData: keepPreviousData,
  });

/** Downloads the .xlsx of every device matching the filters; resolves with how many rows it has. */
export async function exportDevices(filters: DeviceFilters): Promise<number> {
  const headers = await apiDownload('/devices/export', deviceQuery(filters));
  return Number(headers.get('X-Export-Count') ?? 0);
}

export const useStats = (filters: StatsFilters) =>
  useQuery({
    queryKey: keys.stats(filters),
    queryFn: () =>
      api<StatsResponse>('/stats', {
        query: { ...filters, from: dayStart(filters.from), to: dayEnd(filters.to) },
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
    void qc.invalidateQueries({ queryKey: ['stats'] });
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

// ---------- Excel import (Admin → Importar) ----------

export interface ImportOptions {
  file: File;
  branchId: string;
  /** Brand where missing models are created; '' = do not create them. */
  createModelsBrandId: string;
}

const importForm = ({ file, branchId, createModelsBrandId }: ImportOptions) => {
  const form = new FormData();
  form.append('file', file, file.name);
  if (branchId) form.append('branchId', branchId);
  if (createModelsBrandId) form.append('createModelsBrandId', createModelsBrandId);
  return form;
};

export function useDeviceImport() {
  const qc = useQueryClient();
  return {
    preview: useMutation({
      mutationFn: (options: ImportOptions) =>
        api<ImportPreviewDto>('/import/devices/preview', { method: 'POST', body: importForm(options) }),
    }),
    run: useMutation({
      mutationFn: (options: ImportOptions) =>
        api<ImportResultDto>('/import/devices', { method: 'POST', body: importForm(options) }),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: ['stats'] });
        void qc.invalidateQueries({ queryKey: ['catalog'] });
        return qc.invalidateQueries({ queryKey: ['devices'] });
      },
    }),
  };
}
