import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { config } from "../config";
import * as authApi from "../data/auth";
import * as svc from "../data/service";
import { publishPano } from "../data/pano";
import {
  actor,
  checkTokens,
  readStore,
  refreshHead,
  storeFor,
  useSession,
  useSync,
  writeStore,
} from "../data/session";
import {
  DomainError,
  STATE_PATH,
  type AuditEntry,
  type AuditFile,
  type Driver,
  type Duty,
  type DutyFile,
  type LeaveType,
  type Role,
  type State,
} from "../domain/model";
import { rotationView } from "../domain/views";
import type { TxResult } from "../github/store";
import { istanbulDate } from "../lib/time";

// Sorgular veri dalının commit'ine göre anahtarlanır: commit değişince yeniden okunur,
// değişmedikçe hiç istek atılmaz (commit içerikleri değişmez).

const useHead = () => useSync((s) => s.head);

/** İstanbul'a göre bugün; gece yarısı geçince ekran kendiliğinden güncellenir. */
export function useToday(): string {
  const [today, setToday] = useState(() => istanbulDate());
  useEffect(() => {
    const t = setInterval(() => setToday(istanbulDate()), 30_000);
    return () => clearInterval(t);
  }, []);
  return today;
}

export function useStateData() {
  const head = useHead();
  return useQuery({
    queryKey: ["state", head],
    enabled: !!head,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const state = await readStore().readJson<State>(head!, STATE_PATH);
      if (!state)
        throw new DomainError("NOT_SETUP", "Kayıt dosyası bulunamadı.");
      return state;
    },
  });
}

export function useRotation() {
  const state = useStateData();
  const today = useToday();
  const data = useMemo(
    () => (state.data ? rotationView(state.data, today) : undefined),
    [state.data, today],
  );
  return { ...state, data };
}

/** Şoför id -> şoför (görev/izin listelerinde güncel ad ve sicil için). */
export function useDriverMap(): Map<number, Driver> {
  const state = useStateData();
  return useMemo(
    () => new Map((state.data?.drivers ?? []).map((d) => [d.id, d])),
    [state.data],
  );
}

export function useDuties() {
  const head = useHead();
  return useQuery({
    queryKey: ["duties", head],
    enabled: !!head,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Duty[]> => {
      const files = await readStore().listJson<DutyFile>(head!, "gorevler/");
      return files
        .flatMap((f) => f.data.duties)
        .sort(
          (a, b) => b.assignedAt.localeCompare(a.assignedAt) || b.id - a.id,
        );
    },
  });
}

export function useAudit(enabled: boolean) {
  const head = useHead();
  return useQuery({
    queryKey: ["audit", head],
    enabled: enabled && !!head,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<AuditEntry[]> => {
      const files = await readStore().listJson<AuditFile>(head!, "islemler/");
      return files
        .flatMap((f) => f.data.entries)
        .sort((a, b) => b.at.localeCompare(a.at));
    },
  });
}

// --- yazma ---

function useWrite<I, R>(fn: (ctx: svc.Ctx, input: I) => Promise<TxResult<R>>) {
  return useMutation({
    mutationFn: async (input: I) =>
      (await fn({ store: writeStore(), actor: actor() }, input)).result,
    // Başarıda da çakışmada da en güncel veriyi göster; şoför panosunu hemen güncelle.
    onSettled: async () => {
      await refreshHead();
      const head = useSync.getState().head;
      if (head)
        void publishPano(readStore("data"), writeStore("app"), head).catch(
          (e) => console.warn("Pano güncellenemedi.", e),
        );
    },
  });
}

export const useAssignDuty = () =>
  useWrite(
    (
      ctx,
      i: { expectedDriverId: number; note?: string; assignedByName?: string },
    ) => svc.assignDuty(ctx, i),
  );
export const useSetCurrent = () =>
  useWrite((ctx, i: { driverId: number; reason: string }) =>
    svc.setCurrentDriver(ctx, i),
  );

export interface DriverInput {
  fullName: string;
}
export const useCreateDriver = () =>
  useWrite((ctx, i: DriverInput) => svc.createDriver(ctx, i));
export const useUpdateDriver = () =>
  useWrite(
    (
      ctx,
      {
        id,
        ...patch
      }: { id: number } & Partial<DriverInput & { active: boolean }>,
    ) => svc.updateDriver(ctx, id, patch),
  );
export const useReorderDrivers = () =>
  useWrite((ctx, i: { driverIds: number[]; reason: string }) =>
    svc.reorderDrivers(ctx, i.driverIds, i.reason),
  );
export const useCompleteDuty = () =>
  useWrite((ctx, i: { id: number; assignedAt: string }) =>
    svc.completeDuty(ctx, i),
  );
export const useCancelDuty = () =>
  useWrite((ctx, i: { id: number; assignedAt: string; reason: string }) =>
    svc.cancelDuty(ctx, i),
  );
export const useCreateLeave = () =>
  useWrite(
    (
      ctx,
      i: {
        driverId: number;
        type: LeaveType;
        startDate: string;
        endDate: string;
        note?: string;
      },
    ) => svc.createLeave(ctx, i),
  );
export const useCancelLeave = () =>
  useWrite((ctx, id: number) => svc.cancelLeave(ctx, id));
export const useResetHistory = () =>
  useWrite((ctx, i: { confirm: string }) => svc.resetHistory(ctx, i));

// --- kullanıcılar (ana daldaki public/auth.json) ---

async function loadAuth(): Promise<authApi.AuthFile> {
  const store = readStore("app");
  const head = await store.getHead(config.authBranch);
  const auth = head
    ? await store.readJson<authApi.AuthFile>(head, config.authPath)
    : null;
  if (!auth)
    throw new DomainError("NOT_SETUP", "Kullanıcı dosyası bulunamadı.");
  return auth;
}

export function useUsers(enabled: boolean) {
  return useQuery({
    queryKey: ["users"],
    enabled,
    queryFn: async () =>
      authApi.listUsers(await loadAuth(), useSession.getState().session!),
  });
}

/** Kullanıcı işlemi + işlem kaydı. */
function useUserWrite<I>(
  fn: (
    session: authApi.Session,
    input: I,
  ) => Promise<{
    action: string;
    info?: Record<string, unknown>;
    session?: authApi.Session;
  }>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: I) => {
      const { session, update } = useSession.getState();
      const res = await fn(session!, input);
      if (res.session) update(res.session);
      await svc.recordAudit(
        { store: writeStore(), actor: actor() },
        { action: res.action, entity: "User", after: res.info ?? null },
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["users"] });
      void refreshHead();
    },
  });
}

const userInfo = (u: authApi.UserInfo) => ({
  username: u.username,
  fullName: u.fullName,
  role: u.role,
});

export const useCreateUser = () =>
  useUserWrite(
    async (
      s,
      i: { username: string; fullName: string; password: string; role: Role },
    ) => ({
      action: "USER_CREATE",
      info: userInfo(await authApi.addUser(writeStore("app"), s, i)),
    }),
  );
export const useUpdateUser = () =>
  useUserWrite(
    async (
      s,
      {
        id,
        ...i
      }: { id: string; fullName: string; role: Role; password: string },
    ) => ({
      action: "USER_UPDATE",
      info: userInfo(await authApi.updateUser(writeStore("app"), s, id, i)),
    }),
  );
export const useRemoveUser = () =>
  useUserWrite(async (s, id: string) => ({
    action: "USER_REMOVE",
    info: userInfo(await authApi.removeUser(writeStore("app"), s, id)),
  }));
export const useChangePassword = () =>
  useUserWrite(
    async (s, i: { currentPassword: string; newPassword: string }) => ({
      action: "USER_PASSWORD_CHANGE",
      session: await authApi.changeOwnPassword(
        writeStore("app"),
        s,
        i.currentPassword,
        i.newPassword,
      ),
    }),
  );
export const useRotateTokens = () =>
  useUserWrite(async (s, i: { readToken: string; writeToken: string }) => {
    await checkTokens(i.readToken.trim(), i.writeToken.trim());
    return {
      action: "TOKENS_ROTATE",
      session: await authApi.rotateTokens(
        storeFor(i.writeToken.trim(), "app"),
        s,
        i,
      ),
    };
  });

/** Şoförler, halkadaki sıraya göre. */
export function useDrivers() {
  const state = useStateData();
  const data = useMemo(
    () =>
      state.data
        ? [...state.data.drivers].sort(
            (a, b) => a.orderIndex - b.orderIndex || a.id - b.id,
          )
        : undefined,
    [state.data],
  );
  return { ...state, data };
}

/** İzinler, en yeniden eskiye. */
export function useLeaves() {
  const state = useStateData();
  const data = useMemo(
    () =>
      state.data
        ? [...state.data.leaves].sort(
            (a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id,
          )
        : undefined,
    [state.data],
  );
  return { ...state, data };
}
