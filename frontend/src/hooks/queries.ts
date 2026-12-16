import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { AuditItem, Driver, Duty, DutyStatus, Leave, LeaveType, Paged, Report, ReportFilter, Role, Rotation, User } from '../lib/types';

// --- Okuma ---
export const useRotation = () => useQuery({ queryKey: ['rotation'], queryFn: () => api.get<Rotation>('/rotation') });

export const useDrivers = () =>
  useQuery({ queryKey: ['drivers'], queryFn: async () => (await api.get<{ items: Driver[] }>('/drivers')).items });

export interface DutyFilter {
  from?: string;
  to?: string;
  driverId?: number;
  status?: DutyStatus;
  page?: number;
  pageSize?: number;
}
export const useDuties = (filter: DutyFilter) =>
  useQuery({
    queryKey: ['duties', filter],
    queryFn: () => api.get<Paged<Duty>>('/duties', { ...filter }),
    placeholderData: keepPreviousData,
  });

export const useLeaves = () =>
  useQuery({ queryKey: ['leaves'], queryFn: async () => (await api.get<{ items: Leave[] }>('/leaves')).items });

export const useReport = (filter: ReportFilter) =>
  useQuery({
    queryKey: ['report', filter],
    queryFn: () => api.get<Report>('/reports/summary', { ...filter }),
    placeholderData: keepPreviousData,
  });

export const useAudit = (page: number, enabled: boolean) =>
  useQuery({
    queryKey: ['audit', page],
    queryFn: () => api.get<Paged<AuditItem>>('/audit', { page, pageSize: 30 }),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useUsers = (enabled: boolean) =>
  useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ items: User[]; limits: { maxAdmins: number; maxViewers: number } }>('/users'),
    enabled,
  });

// --- Yazma ---
// Her başarılı (ya da çakışmayla reddedilen) işlemden sonra tüm veriler tazelenir;
// diğer ekranlar aynı tazelemeyi sunucudan gelen canlı bildirimle yapar.
function useWrite<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => qc.invalidateQueries() });
}

export const useAssignDuty = () =>
  useWrite((b: { expectedDriverId: number; note?: string; assignedByName?: string }) => api.post<Duty>('/rotation/assign', b));
export const useSetCurrent = () =>
  useWrite((b: { driverId: number; reason: string }) => api.post<Rotation>('/rotation/set-current', b));

export interface DriverInput {
  fullName: string;
  phone: string;
  code: string;
}
export const useCreateDriver = () => useWrite((b: DriverInput) => api.post<Driver>('/drivers', b));
export const useUpdateDriver = () =>
  useWrite(({ id, ...b }: { id: number } & Partial<DriverInput & { active: boolean }>) => api.patch<Driver>(`/drivers/${id}`, b));
export const useReorderDrivers = () =>
  useWrite((b: { driverIds: number[]; reason: string }) => api.put<{ items: Driver[] }>('/drivers/order', b));

export const useCancelDuty = () =>
  useWrite(({ id, reason }: { id: number; reason: string }) => api.post<Duty>(`/duties/${id}/cancel`, { reason }));

export const useCreateLeave = () =>
  useWrite((b: { driverId: number; type: LeaveType; startDate: string; endDate: string; note?: string }) => api.post<Leave>('/leaves', b));
export const useCancelLeave = () => useWrite((id: number) => api.post<Leave>(`/leaves/${id}/cancel`));

export const useCreateUser = () =>
  useWrite((b: { username: string; fullName: string; password: string; role: Role }) => api.post<User>('/users', b));
export const useUpdateUser = () =>
  useWrite(({ id, ...b }: { id: number; fullName?: string; password?: string; role?: Role; active?: boolean }) =>
    api.patch<User>(`/users/${id}`, b),
  );
export const useChangePassword = () =>
  useWrite((b: { currentPassword: string; newPassword: string }) => api.post<void>('/auth/change-password', b));
