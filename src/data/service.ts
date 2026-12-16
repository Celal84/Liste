// İş işlemleri: her biri veri dalında tek bir commit'tir (bkz. GitStore.transact).
// Kurallar eski sunucu sürümüyle aynıdır; eşzamanlılık git'in "yalnızca ileri sarma"
// kuralıyla sağlanır.
import { config } from "../config";
import { onLeaveDriverIds } from "../domain/leave";
import {
  auditPath,
  DomainError,
  dutyPath,
  emptyState,
  STATE_PATH,
  type Actor,
  type AuditEntry,
  type AuditFile,
  type Driver,
  type Duty,
  type DutyFile,
  type Leave,
  type LeaveType,
  type State,
} from "../domain/model";
import {
  assignNext,
  driverStatus,
  findCurrent,
  moveToQueueEnd,
} from "../domain/rotation";
import { onDutyIds, unavailableIds } from "../domain/views";
import { LEAVE_LABEL } from "../domain/labels";
import type { GitStore, Tx, TxResult } from "../github/store";
import {
  formatDate,
  istanbulDate,
  istanbulMonth,
  istanbulYear,
  isValidDate,
} from "../lib/time";

export interface Ctx {
  store: GitStore;
  actor: Actor;
  now?: Date;
}

// --- yardımcılar ---

function text(
  value: string | null | undefined,
  opts: { label: string; min?: number; max: number },
): string | null {
  const v = (value ?? "").trim();
  if (v.length > opts.max)
    throw new DomainError(
      "VALIDATION",
      `${opts.label} en fazla ${opts.max} karakter olabilir.`,
    );
  if (opts.min && v.length < opts.min) {
    throw new DomainError(
      "VALIDATION",
      opts.min <= 1
        ? `${opts.label} zorunludur.`
        : `${opts.label} en az ${opts.min} karakter olmalıdır.`,
    );
  }
  return v || null;
}
const required = (
  value: string,
  opts: { label: string; min: number; max: number },
) => text(value, opts)!;
const reasonText = (value: string) =>
  required(value, { label: "Neden", min: 3, max: 500 });

async function loadState(tx: Tx): Promise<State> {
  const state = await tx.read<State>(STATE_PATH);
  if (!state)
    throw new DomainError(
      "NOT_SETUP",
      "Kayıt dosyası bulunamadı. Kurulum tamamlanmamış.",
    );
  return state;
}

function findDriver(state: State, id: number): Driver {
  const d = state.drivers.find((x) => x.id === id);
  if (!d) throw new DomainError("NOT_FOUND", "Şoför bulunamadı.");
  return d;
}

const sortedDrivers = (state: State) =>
  [...state.drivers].sort((a, b) => a.orderIndex - b.orderIndex || a.id - b.id);

async function audit(
  tx: Tx,
  ctx: Ctx,
  at: Date,
  e: Omit<
    AuditEntry,
    "id" | "at" | "user" | "entityId" | "reason" | "before" | "after"
  > &
    Partial<AuditEntry>,
) {
  const path = auditPath(istanbulMonth(at));
  const file = (await tx.read<AuditFile>(path)) ?? { entries: [] };
  file.entries.push({
    id: crypto.randomUUID(),
    at: at.toISOString(),
    user: ctx.actor,
    action: e.action,
    entity: e.entity,
    entityId: e.entityId ?? null,
    reason: e.reason ?? null,
    before: e.before ?? null,
    after: e.after ?? null,
  });
  tx.write(path, file);
}

function run<R>(
  ctx: Ctx,
  fn: (tx: Tx, now: Date) => Promise<R>,
): Promise<TxResult<R>> {
  return ctx.store.transact(config.dataBranch, (tx) =>
    fn(tx, ctx.now ?? new Date()),
  );
}

const snapshot = (d: Driver) => ({
  fullName: d.fullName,
  phone: d.phone,
  code: d.code,
  active: d.active,
  orderIndex: d.orderIndex,
});

// --- kurulum ---

/** Veri dalını ilk kez oluşturur. Şoför adları verilen sırayla eklenir. */
export async function initializeData(
  store: GitStore,
  actor: Actor,
  driverNames: string[],
  now = new Date(),
): Promise<string> {
  const state = emptyState();
  const at = now.toISOString();
  for (const name of driverNames.map((n) => n.trim()).filter(Boolean)) {
    const id = state.nextId.driver++;
    state.drivers.push({
      id,
      fullName: name.slice(0, 100),
      phone: null,
      code: null,
      active: true,
      orderIndex: id,
      createdAt: at,
      updatedAt: at,
    });
  }
  state.rotation.currentDriverId = state.drivers[0]?.id ?? null;
  const auditFile: AuditFile = {
    entries: [
      {
        id: crypto.randomUUID(),
        at,
        user: actor,
        action: "SETUP",
        entity: "State",
        entityId: null,
        reason: null,
        before: null,
        after: { drivers: state.drivers.map((d) => d.fullName) },
      },
    ],
  };
  return store.createBranch(
    config.dataBranch,
    { [STATE_PATH]: state, [auditPath(istanbulMonth(now))]: auditFile },
    "Kurulum: kayıt dalı oluşturuldu",
  );
}

// --- şoförler ---

export async function createDriver(
  ctx: Ctx,
  input: { fullName: string; phone?: string | null; code?: string | null },
) {
  const fullName = required(input.fullName, {
    label: "Ad soyad",
    min: 2,
    max: 100,
  });
  const phone = text(input.phone, { label: "Telefon", max: 30 });
  const code = text(input.code, { label: "Sicil no", max: 30 });
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const at = now.toISOString();
    const id = state.nextId.driver++;
    // Yeni şoför her zaman sıranın sonuna eklenir.
    const orderIndex =
      Math.max(0, ...state.drivers.map((d) => d.orderIndex)) + 1;
    const driver: Driver = {
      id,
      fullName,
      phone,
      code,
      active: true,
      orderIndex,
      createdAt: at,
      updatedAt: at,
    };
    state.drivers.push(driver);
    if (state.rotation.currentDriverId === null)
      state.rotation.currentDriverId = id;
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "DRIVER_CREATE",
      entity: "Driver",
      entityId: id,
      after: snapshot(driver),
    });
    tx.setMessage(`Şoför eklendi: ${fullName}`);
    return driver;
  });
}

/** Şoför silinmez; active=false ile arşivlenir ve rotasyondan çıkar. */
export async function updateDriver(
  ctx: Ctx,
  id: number,
  patch: {
    fullName?: string;
    phone?: string | null;
    code?: string | null;
    active?: boolean;
  },
) {
  const clean = {
    ...(patch.fullName !== undefined && {
      fullName: required(patch.fullName, {
        label: "Ad soyad",
        min: 2,
        max: 100,
      }),
    }),
    ...(patch.phone !== undefined && {
      phone: text(patch.phone, { label: "Telefon", max: 30 }),
    }),
    ...(patch.code !== undefined && {
      code: text(patch.code, { label: "Sicil no", max: 30 }),
    }),
    ...(patch.active !== undefined && { active: patch.active }),
  };
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const driver = findDriver(state, id);
    const before = snapshot(driver);
    Object.assign(driver, clean, { updatedAt: now.toISOString() });
    tx.write(STATE_PATH, state);
    const action =
      clean.active === undefined || clean.active === before.active
        ? "DRIVER_UPDATE"
        : clean.active
          ? "DRIVER_ACTIVATE"
          : "DRIVER_DEACTIVATE";
    await audit(tx, ctx, now, {
      action,
      entity: "Driver",
      entityId: id,
      before,
      after: snapshot(driver),
    });
    tx.setMessage(`Şoför güncellendi: ${driver.fullName}`);
    return driver;
  });
}

/** Halkadaki sıralamayı yeniden belirler. Manuel müdahaledir, neden zorunludur. */
export async function reorderDrivers(
  ctx: Ctx,
  driverIds: number[],
  reason: string,
) {
  const why = reasonText(reason);
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const existing = new Set(state.drivers.map((d) => d.id));
    const unique = new Set(driverIds);
    if (
      unique.size !== driverIds.length ||
      unique.size !== existing.size ||
      driverIds.some((i) => !existing.has(i))
    ) {
      throw new DomainError(
        "INVALID_ORDER",
        "Sıralama listesi tüm şoförleri birer kez içermelidir.",
      );
    }
    const before = sortedDrivers(state).map((d) => ({
      id: d.id,
      fullName: d.fullName,
    }));
    driverIds.forEach((id, i) => (findDriver(state, id).orderIndex = i + 1));
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "ROTATION_REORDER",
      entity: "Rotation",
      reason: why,
      before: { order: before },
      after: {
        order: driverIds.map((id) => ({
          id,
          fullName: findDriver(state, id).fullName,
        })),
      },
    });
    tx.setMessage("Sıralama yeniden düzenlendi");
    return sortedDrivers(state);
  });
}

// --- rotasyon ---

/**
 * Görev Ver: sıradaki şoföre görev kaydı açar ve sırayı ilerletir.
 * expectedDriverId, ekranda görünen sıradaki şofördür; dal bu arada değiştiyse ve sıra
 * artık başka şoförde ise işlem reddedilir (ROTATION_CHANGED).
 */
export async function assignDuty(
  ctx: Ctx,
  input: {
    expectedDriverId: number;
    note?: string | null;
    assignedByName?: string | null;
  },
) {
  const note = text(input.note, { label: "Not", max: 500 });
  const assignedByName = text(input.assignedByName, {
    label: "Görevi veren",
    max: 100,
  });
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const result = assignNext(
      state.drivers,
      state.rotation.currentDriverId,
      unavailableIds(state, istanbulDate(now)),
    );
    if (!result)
      throw new DomainError(
        "NO_ELIGIBLE_DRIVER",
        "Görev verilebilecek uygun şoför yok.",
      );
    if (result.assigned.id !== input.expectedDriverId) {
      throw new DomainError(
        "ROTATION_CHANGED",
        `Sıra değişti: şu an sıradaki şoför ${result.assigned.fullName}. Ekran güncellendi, lütfen tekrar deneyin.`,
      );
    }
    const duty: Duty = {
      id: state.nextId.duty++,
      driverId: result.assigned.id,
      driverName: result.assigned.fullName,
      assignedAt: now.toISOString(),
      note,
      assignedByName,
      assignedBy: ctx.actor,
      status: "ACTIVE",
      cancelledAt: null,
      cancelledBy: null,
      cancelledReason: null,
    };
    const path = dutyPath(istanbulYear(now));
    const file = (await tx.read<DutyFile>(path)) ?? { duties: [] };
    file.duties.push(duty);
    tx.write(path, file);

    const before = state.rotation.currentDriverId;
    state.rotation.currentDriverId = result.nextPointerId;
    state.rotation.onDuty = [
      ...(state.rotation.onDuty ?? []).filter(
        (x) => x.driverId !== duty.driverId,
      ),
      { driverId: duty.driverId, dutyId: duty.id, since: duty.assignedAt },
    ];
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "DUTY_ASSIGN",
      entity: "Duty",
      entityId: duty.id,
      before: { pointerDriverId: before },
      after: {
        driverId: duty.driverId,
        driverName: duty.driverName,
        pointerDriverId: result.nextPointerId,
      },
    });
    tx.setMessage(`Görev: ${duty.driverName}`);
    return duty;
  });
}

/** Manuel sıra değişikliği: sıradaki şoförü elle belirler. */
export async function setCurrentDriver(
  ctx: Ctx,
  input: { driverId: number; reason: string },
) {
  const why = reasonText(input.reason);
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const onLeave = onLeaveDriverIds(state.leaves, istanbulDate(now));
    const target = findDriver(state, input.driverId);
    const status = driverStatus(target, onLeave, onDutyIds(state));
    if (status !== "ELIGIBLE") {
      throw new DomainError(
        "DRIVER_NOT_ELIGIBLE",
        status === "PASSIVE"
          ? "Pasif şoföre sıra verilemez."
          : status === "ON_DUTY"
            ? "Bu şoför görevde. Önce görevini tamamlandı olarak işaretleyin."
            : "İzinli/raporlu şoföre sıra verilemez. Önce izni iptal edin.",
      );
    }
    const previous = findCurrent(
      state.drivers,
      state.rotation.currentDriverId,
      unavailableIds(state, istanbulDate(now)),
    );
    state.rotation.currentDriverId = target.id;
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "ROTATION_MANUAL_SET",
      entity: "Rotation",
      reason: why,
      before: {
        driverId: previous?.id ?? null,
        driverName: previous?.fullName ?? null,
      },
      after: { driverId: target.id, driverName: target.fullName },
    });
    tx.setMessage(`Sıra elle değiştirildi: ${target.fullName}`);
  });
}

// --- görevler ---

/** Görev kayıtları silinemez; yanlış kayıt iptal işaretlenir. İptal sırayı geri almaz. */
export async function cancelDuty(
  ctx: Ctx,
  input: { id: number; assignedAt: string; reason: string },
) {
  const why = reasonText(input.reason);
  return run(ctx, async (tx, now) => {
    const path = dutyPath(istanbulYear(input.assignedAt));
    const file = await tx.read<DutyFile>(path);
    const duty = file?.duties.find((d) => d.id === input.id);
    if (!file || !duty)
      throw new DomainError("NOT_FOUND", "Görev kaydı bulunamadı.");
    if (duty.status === "CANCELLED")
      throw new DomainError(
        "ALREADY_CANCELLED",
        "Bu görev zaten iptal edilmiş.",
      );
    const before = duty.status;
    Object.assign(duty, {
      status: "CANCELLED",
      cancelledAt: now.toISOString(),
      cancelledBy: ctx.actor,
      cancelledReason: why,
    });
    tx.write(path, file);
    await releaseFromDuty(tx, duty.id);
    await audit(tx, ctx, now, {
      action: "DUTY_CANCEL",
      entity: "Duty",
      entityId: duty.id,
      reason: why,
      before: { status: before, driverName: duty.driverName },
      after: { status: "CANCELLED" },
    });
    tx.setMessage(`Görev iptal: ${duty.driverName}`);
    return duty;
  });
}

/** Görevdeki şoförü listeden çıkarır (sıradaki konumu değişmez). Görev bulunmazsa bir şey yapmaz. */
async function releaseFromDuty(tx: Tx, dutyId: number): Promise<State | null> {
  const state = await loadState(tx);
  const list = state.rotation.onDuty ?? [];
  if (!list.some((x) => x.dutyId === dutyId)) return null;
  state.rotation.onDuty = list.filter((x) => x.dutyId !== dutyId);
  tx.write(STATE_PATH, state);
  return state;
}

/** Görevden dönüş: görev tamamlanır, şoför sıranın sonuna girer. */
export async function completeDuty(
  ctx: Ctx,
  input: { id: number; assignedAt: string },
) {
  return run(ctx, async (tx, now) => {
    const path = dutyPath(istanbulYear(input.assignedAt));
    const file = await tx.read<DutyFile>(path);
    const duty = file?.duties.find((d) => d.id === input.id);
    if (!file || !duty)
      throw new DomainError("NOT_FOUND", "Görev kaydı bulunamadı.");
    if (duty.status !== "ACTIVE") {
      throw new DomainError(
        "NOT_ACTIVE",
        duty.status === "CANCELLED"
          ? "Bu görev iptal edilmiş."
          : "Bu görev zaten tamamlanmış.",
      );
    }
    Object.assign(duty, {
      status: "COMPLETED",
      completedAt: now.toISOString(),
      completedBy: ctx.actor,
    });
    tx.write(path, file);

    const state = (await releaseFromDuty(tx, duty.id)) ?? (await loadState(tx));
    const today = istanbulDate(now);
    const away = unavailableIds(state, today);
    const current = findCurrent(
      state.drivers,
      state.rotation.currentDriverId,
      away,
    );
    const skipped = new Set([
      ...away,
      ...state.drivers.filter((d) => !d.active).map((d) => d.id),
    ]);
    const order = moveToQueueEnd(
      state.drivers,
      duty.driverId,
      current?.id ?? state.rotation.currentDriverId,
      skipped,
    );
    for (const d of state.drivers)
      d.orderIndex = order.get(d.id) ?? d.orderIndex;
    // Sırada başka kimse yoksa (herkes görevde/izinde idi) dönen şoför sıradaki olur.
    if (!current) state.rotation.currentDriverId = duty.driverId;
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "DUTY_COMPLETE",
      entity: "Duty",
      entityId: duty.id,
      after: { driverId: duty.driverId, driverName: duty.driverName },
    });
    tx.setMessage(`Görev tamamlandı: ${duty.driverName}`);
    return duty;
  });
}

// --- izinler ---

export async function createLeave(
  ctx: Ctx,
  input: {
    driverId: number;
    type: LeaveType;
    startDate: string;
    endDate: string;
    note?: string | null;
  },
) {
  if (!isValidDate(input.startDate) || !isValidDate(input.endDate))
    throw new DomainError("VALIDATION", "Geçerli bir tarih girin.");
  if (input.startDate > input.endDate)
    throw new DomainError(
      "VALIDATION",
      "Bitiş tarihi başlangıçtan önce olamaz.",
    );
  if (input.type !== "LEAVE" && input.type !== "SICK")
    throw new DomainError("VALIDATION", "Geçersiz izin türü.");
  const note = text(input.note, { label: "Not", max: 500 });
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const driver = findDriver(state, input.driverId);
    const clash = state.leaves.find(
      (l) =>
        l.driverId === driver.id &&
        l.status === "ACTIVE" &&
        l.startDate <= input.endDate &&
        input.startDate <= l.endDate,
    );
    if (clash) {
      throw new DomainError(
        "LEAVE_OVERLAP",
        `${driver.fullName} için ${formatDate(clash.startDate)} – ${formatDate(clash.endDate)} tarihlerinde zaten "${LEAVE_LABEL[clash.type]}" kaydı var.`,
      );
    }
    const leave: Leave = {
      id: state.nextId.leave++,
      driverId: driver.id,
      type: input.type,
      startDate: input.startDate,
      endDate: input.endDate,
      note,
      status: "ACTIVE",
      createdBy: ctx.actor,
      createdAt: now.toISOString(),
      cancelledBy: null,
      cancelledAt: null,
    };
    state.leaves.push(leave);
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "LEAVE_CREATE",
      entity: "Leave",
      entityId: leave.id,
      after: {
        driverName: driver.fullName,
        type: leave.type,
        startDate: leave.startDate,
        endDate: leave.endDate,
        note,
      },
    });
    tx.setMessage(
      `${LEAVE_LABEL[leave.type]}: ${driver.fullName} ${leave.startDate} / ${leave.endDate}`,
    );
    return leave;
  });
}

export async function cancelLeave(ctx: Ctx, id: number) {
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const leave = state.leaves.find((l) => l.id === id);
    if (!leave) throw new DomainError("NOT_FOUND", "İzin kaydı bulunamadı.");
    if (leave.status === "CANCELLED")
      throw new DomainError(
        "ALREADY_CANCELLED",
        "Bu izin zaten iptal edilmiş.",
      );
    Object.assign(leave, {
      status: "CANCELLED",
      cancelledAt: now.toISOString(),
      cancelledBy: ctx.actor,
    });
    tx.write(STATE_PATH, state);
    const driverName = findDriver(state, leave.driverId).fullName;
    await audit(tx, ctx, now, {
      action: "LEAVE_CANCEL",
      entity: "Leave",
      entityId: id,
      before: {
        driverName,
        type: leave.type,
        startDate: leave.startDate,
        endDate: leave.endDate,
        status: "ACTIVE",
      },
      after: { status: "CANCELLED" },
    });
    tx.setMessage(`İzin iptal: ${driverName}`);
    return leave;
  });
}

/**
 * İstatistikleri sıfırlar: görev geçmişini, işlem kayıtlarını ve bitmiş/iptal izinleri temizler.
 * Şoförler, sıra, kullanıcılar ve ayarlar korunur; süren ve ileri tarihli izinler kalır.
 * Eski veriler özel deponun git geçmişinde durmaya devam eder (gerekirse geri alınabilir).
 */
export async function resetHistory(ctx: Ctx, input: { confirm: string }) {
  if (input.confirm.trim().toLocaleUpperCase("tr-TR") !== "SIFIRLA") {
    throw new DomainError("VALIDATION", "Onaylamak için kutuya SIFIRLA yazın.");
  }
  return run(ctx, async (tx, now) => {
    const state = await loadState(tx);
    const today = istanbulDate(now);
    let duties = 0;
    for (const path of await tx.list("gorevler/")) {
      const file = await tx.read<DutyFile>(path);
      duties += file?.duties.length ?? 0;
      tx.write(path, { duties: [] } satisfies DutyFile);
    }
    for (const path of await tx.list("islemler/"))
      tx.write(path, { entries: [] } satisfies AuditFile);
    const leavesBefore = state.leaves.length;
    state.leaves = state.leaves.filter(
      (l) => l.status === "ACTIVE" && l.endDate >= today,
    );
    tx.write(STATE_PATH, state);
    await audit(tx, ctx, now, {
      action: "HISTORY_RESET",
      entity: "State",
      after: {
        silinenGorev: duties,
        silinenIzin: leavesBefore - state.leaves.length,
      },
    });
    tx.setMessage("Geçmiş sıfırlandı");
    return { duties, leaves: leavesBefore - state.leaves.length };
  });
}

/** Kullanıcı yönetimi gibi veri dalı dışındaki işlemleri de işlem kayıtlarına yazar. */
export async function recordAudit(
  ctx: Ctx,
  entry: {
    action: string;
    entity: string;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  },
) {
  return run(ctx, async (tx, now) => {
    await audit(tx, ctx, now, entry);
    tx.setMessage(entry.action);
  });
}
