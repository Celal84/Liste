import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { auditPath, STATE_PATH, type AuditFile, type Duty, type DutyFile, type State } from '../domain/model';
import { buildReport, rotationView } from '../domain/views';
import { addDays, istanbulDate, istanbulMonth, istanbulYear } from '../lib/time';
import { ADMIN, fakeRepo, setupData } from '../test/helpers';
import * as svc from './service';
import type { GitStore } from '../github/store';

const today = istanbulDate();

async function state(store: GitStore): Promise<State> {
  return (await store.readJson<State>((await store.getHead(config.dataBranch))!, STATE_PATH))!;
}
async function duties(store: GitStore): Promise<Duty[]> {
  const head = (await store.getHead(config.dataBranch))!;
  return (await store.listJson<DutyFile>(head, 'gorevler/')).flatMap((f) => f.data.duties);
}
async function current(store: GitStore, at = today) {
  return rotationView(await state(store), at).current?.driver.fullName ?? null;
}
/** Ekrandaki sıradaki şoföre görev verir (ekranı yeni okumuş bir kullanıcı gibi). */
async function assign(ctx: svc.Ctx, note?: string) {
  const view = rotationView(await state(ctx.store), istanbulDate(ctx.now));
  const duty = (
    await svc.assignDuty(ctx, {
      expectedDriverId: view.current!.driver.id,
      note,
    })
  ).result;
  await svc.completeDuty(ctx, { id: duty.id, assignedAt: duty.assignedAt });
  return duty;
}
const ids = async (store: GitStore) => (await state(store)).drivers.map((d) => d.id);

describe('kurulum ve yetki', () => {
  it('veri dalı kurulur, şoförler verilen sırayla eklenir', async () => {
    const { read } = await setupData(['Ali', 'Burak', 'Cem']);
    const s = await state(read);
    expect(s.drivers.map((d) => [d.fullName, d.orderIndex])).toEqual([['Ali', 1], ['Burak', 2], ['Cem', 3]]);
    expect(await current(read)).toBe('Ali');
  });

  it('okuma anahtarıyla yazılamaz', async () => {
    const { read } = await setupData(['Ali']);
    await expect(svc.createDriver({ store: read, actor: ADMIN }, { fullName: 'Burak' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('geçersiz anahtar anlamlı hata verir', async () => {
    const { storeFor } = await setupData(['Ali']);
    await expect(storeFor('yanlis').getHead('veri')).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });
});

describe('rotasyon ve görev verme', () => {
  it('sıra halka şeklinde ilerler ve her görev kaydedilir', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const given: string[] = [];
    for (let i = 0; i < 4; i++) given.push((await assign(ctx, `not ${i}`)).driverName);
    expect(given).toEqual(['Ali', 'Burak', 'Cem', 'Ali']);
    expect(await current(read)).toBe('Burak');
    const all = await duties(read);
    expect(all).toHaveLength(4);
    expect(all[3]).toMatchObject({
      note: 'not 3',
      status: 'COMPLETED',
      assignedBy: ADMIN,
    });
  });

  it('her işlem tek commit olarak yazılır ve commit mesajı açıklayıcıdır', async () => {
    const { ctx, gh } = await setupData(['Ali', 'Burak']);
    const before = gh.commits.size;
    const id = rotationView(await state(ctx.store), today).current!.driver.id;
    await svc.assignDuty(ctx, { expectedDriverId: id });
    expect(gh.commits.size).toBe(before + 1);
    const head = gh.refs.get('veri')!;
    expect(gh.commits.get(head)!.message).toBe('Görev: Ali');
  });

  it('yeni şoför sıranın sonuna eklenir', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    await assign(ctx);
    await svc.createDriver(ctx, { fullName: 'Cem' });
    const view = rotationView(await state(read), today);
    expect(view.queue.map((q) => q.driver.fullName)).toEqual(['Burak', 'Cem', 'Ali']);
    expect(view.queue.filter((q) => q.isCurrent)).toHaveLength(1);
  });

  it('eşzamanlı "Görev Ver" isteklerinden yalnızca biri başarılı olur', async () => {
    const { ctx, storeFor, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const [ali] = await ids(read);
    // Altı ayrı yönetici ekranı, hepsi "sıradaki: Ali" görürken aynı anda basıyor.
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => svc.assignDuty({ ...ctx, store: storeFor('yaz-anahtari') }, { expectedDriverId: ali! })),
    );
    const ok = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(5);
    expect(failed.every((r) => r.reason.code === 'ROTATION_CHANGED')).toBe(true);
    expect(await duties(read)).toHaveLength(1);
    expect(await current(read)).toBe('Burak');
  });

  it('çakışmada farklı işlemler kaybolmaz: biri yeniden denenir', async () => {
    const { ctx, storeFor, read } = await setupData(['Ali', 'Burak']);
    const [ali] = await ids(read);
    await Promise.all([
      svc.assignDuty({ ...ctx, store: storeFor('yaz-anahtari') }, { expectedDriverId: ali! }),
      svc.createLeave(
        { ...ctx, store: storeFor('yaz-anahtari') },
        {
          driverId: ali!,
          type: 'LEAVE',
          startDate: '2030-01-01',
          endDate: '2030-01-02',
        },
      ),
      svc.createDriver({ ...ctx, store: storeFor('yaz-anahtari') }, { fullName: 'Cem' }),
    ]);
    const s = await state(read);
    expect(s.leaves).toHaveLength(1);
    expect(s.drivers).toHaveLength(3);
    expect(await duties(read)).toHaveLength(1);
  });

  it('ekran eskiyse (sıra değişmişse) görev verilmez', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    const [ali] = await ids(read);
    await assign(ctx);
    await expect(svc.assignDuty(ctx, { expectedDriverId: ali! })).rejects.toMatchObject({ code: 'ROTATION_CHANGED', message: expect.stringContaining('Burak') });
  });

  it('pasif şoför atlanır, yeniden aktifleşince eski konumuna döner', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const [, burak] = await ids(read);
    await svc.updateDriver(ctx, burak!, { active: false });
    expect((await assign(ctx)).driverName).toBe('Ali');
    expect((await assign(ctx)).driverName).toBe('Cem');
    await svc.updateDriver(ctx, burak!, { active: true });
    expect((await assign(ctx)).driverName).toBe('Ali');
    expect((await assign(ctx)).driverName).toBe('Burak');
  });

  it('uygun şoför yoksa anlamlı hata döner', async () => {
    const { ctx, read } = await setupData(['Ali']);
    const [ali] = await ids(read);
    await svc.updateDriver(ctx, ali!, { active: false });
    await expect(svc.assignDuty(ctx, { expectedDriverId: ali! })).rejects.toMatchObject({ code: 'NO_ELIGIBLE_DRIVER' });
  });

  it('manuel sıra değişikliği neden ister ve işlem kaydına yazılır', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const [, , cem] = await ids(read);
    await expect(svc.setCurrentDriver(ctx, { driverId: cem!, reason: '' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await svc.setCurrentDriver(ctx, {
      driverId: cem!,
      reason: 'Ali acil görevdeydi',
    });
    expect(await current(read)).toBe('Cem');
    const head = (await read.getHead('veri'))!;
    const log = (await read.readJson<AuditFile>(head, auditPath(istanbulMonth(new Date()))))!.entries.at(-1);
    expect(log).toMatchObject({
      action: 'ROTATION_MANUAL_SET',
      reason: 'Ali acil görevdeydi',
      user: ADMIN,
      before: { driverName: 'Ali' },
      after: { driverName: 'Cem' },
    });
    expect((await assign(ctx)).driverName).toBe('Cem');
    expect(await current(read)).toBe('Ali');
  });

  it('sıralama değiştirilebilir ve kaydedilir', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const [ali, burak, cem] = await ids(read);
    await expect(svc.reorderDrivers(ctx, [ali!, burak!], 'eksik liste')).rejects.toMatchObject({ code: 'INVALID_ORDER' });
    const { result } = await svc.reorderDrivers(ctx, [ali!, cem!, burak!], 'yeni düzen');
    expect(result.map((d) => d.fullName)).toEqual(['Ali', 'Cem', 'Burak']);
    expect((await assign(ctx)).driverName).toBe('Ali');
    expect((await assign(ctx)).driverName).toBe('Cem');
  });
});

describe('izin / rapor', () => {
  it('izinli şoför rotasyondan çıkar, izin iptal edilince konumuna döner', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const [, burak] = await ids(read);
    const { result: leave } = await svc.createLeave(ctx, {
      driverId: burak!,
      type: 'SICK',
      startDate: today,
      endDate: addDays(today, 2),
    });
    const view = rotationView(await state(read), today);
    expect(view.queue.find((q) => q.driver.fullName === 'Burak')).toMatchObject({
      status: 'ON_LEAVE',
      leave: { type: 'SICK', endDate: addDays(today, 2) },
    });
    expect((await assign(ctx)).driverName).toBe('Ali');
    expect((await assign(ctx)).driverName).toBe('Cem');
    expect((await assign(ctx)).driverName).toBe('Ali');
    await svc.cancelLeave(ctx, leave.id);
    expect((await assign(ctx)).driverName).toBe('Burak');
    await expect(svc.cancelLeave(ctx, leave.id)).rejects.toMatchObject({
      code: 'ALREADY_CANCELLED',
    });
  });

  it('izin süresi bitince şoför kendiliğinden rotasyona döner', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    const [, burak] = await ids(read);
    await svc.createLeave(ctx, {
      driverId: burak!,
      type: 'LEAVE',
      startDate: today,
      endDate: addDays(today, 2),
    });
    await assign(ctx); // Ali aldı, işaretçi Burak'ta
    expect(await current(read, today)).toBe('Cem');
    expect(await current(read, addDays(today, 3))).toBe('Burak');
  });

  it('ileri tarihli izin bugünkü sırayı etkilemez', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    const [ali] = await ids(read);
    await svc.createLeave(ctx, {
      driverId: ali!,
      type: 'LEAVE',
      startDate: addDays(today, 5),
      endDate: addDays(today, 6),
    });
    expect(await current(read)).toBe('Ali');
  });

  it('çakışan izin reddedilir; iptal edilen izinle çakışma sayılmaz', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    const [ali, burak] = await ids(read);
    const leave = (d: number, s: string, e: string, type: 'LEAVE' | 'SICK' = 'LEAVE') => svc.createLeave(ctx, { driverId: d, type, startDate: s, endDate: e });
    const { result: first } = await leave(ali!, '2027-03-10', '2027-03-12');
    await expect(leave(ali!, '2027-03-12', '2027-03-20', 'SICK')).rejects.toMatchObject({ code: 'LEAVE_OVERLAP', message: expect.stringContaining('10.03.2027') });
    await leave(burak!, '2027-03-10', '2027-03-12');
    await leave(ali!, '2027-03-13', '2027-03-20');
    await svc.cancelLeave(ctx, first.id);
    await leave(ali!, '2027-03-11', '2027-03-11');
    expect((await state(read)).leaves).toHaveLength(4);
  });

  it('geçersiz tarih aralığı reddedilir', async () => {
    const { ctx, read } = await setupData(['Ali']);
    const [ali] = await ids(read);
    await expect(svc.createLeave(ctx, { driverId: ali!, type: 'LEAVE', startDate: '2027-03-12', endDate: '2027-03-10' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(svc.createLeave(ctx, { driverId: ali!, type: 'LEAVE', startDate: '2027-02-30', endDate: '2027-03-10' })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(svc.createLeave(ctx, { driverId: 999, type: 'LEAVE', startDate: '2027-03-10', endDate: '2027-03-10' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('izinli şoföre manuel sıra verilemez', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    const [ali] = await ids(read);
    await svc.createLeave(ctx, { driverId: ali!, type: 'LEAVE', startDate: today, endDate: today });
    await expect(svc.setCurrentDriver(ctx, { driverId: ali!, reason: 'deneme amaçlı' })).rejects.toMatchObject({ code: 'DRIVER_NOT_ELIGIBLE' });
  });
});

describe('geçmiş ve raporlar', () => {
  it('görev silinemez, yalnızca iptal işaretlenir ve raporda ayrı sayılır', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    const duty = await assign(ctx);
    await assign(ctx);
    const { result } = await svc.cancelDuty(ctx, { id: duty.id, assignedAt: duty.assignedAt, reason: 'Yanlışlıkla basıldı' });
    expect(result).toMatchObject({ status: 'CANCELLED', cancelledReason: 'Yanlışlıkla basıldı', cancelledBy: ADMIN });
    await expect(svc.cancelDuty(ctx, { id: duty.id, assignedAt: duty.assignedAt, reason: 'tekrar iptal' })).rejects.toMatchObject({ code: 'ALREADY_CANCELLED' });
    expect(await duties(read)).toHaveLength(2);
    // İptal sırayı geri almaz.
    expect(await current(read)).toBe('Ali');

    const s = await state(read);
    const report = buildReport(s.drivers, await duties(read), s.leaves, { from: today, to: today });
    expect(report.totals).toMatchObject({ completed: 1, cancelled: 1 });
    expect(report.drivers.find((d) => d.fullName === 'Ali')).toMatchObject({ completed: 0, cancelled: 1 });
  });

  it('görevler yıl dosyalarına ayrılır (İstanbul saatine göre)', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    // 31 Aralık 2026 21:30 UTC = 1 Ocak 2027 00:30 İstanbul
    await assign({ ...ctx, now: new Date('2026-12-31T21:30:00Z') });
    const head = (await read.getHead('veri'))!;
    expect(istanbulYear('2026-12-31T21:30:00Z')).toBe('2027');
    expect((await read.readJson<DutyFile>(head, 'gorevler/2027.json'))!.duties).toHaveLength(1);
  });

  it('rapor: tarih, şoför filtresi ve izin günleri', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak']);
    const [ali, burak] = await ids(read);
    await assign(ctx);
    await assign(ctx);
    await assign(ctx);
    await svc.createLeave(ctx, {
      driverId: burak!,
      type: 'SICK',
      startDate: addDays(today, 1),
      endDate: addDays(today, 10),
    });
    const s = await state(read);
    const all = await duties(read);

    const r = buildReport(s.drivers, all, s.leaves, {
      from: addDays(today, -1),
      to: addDays(today, 3),
    });
    expect(r.rows).toHaveLength(3);
    expect(r.drivers.find((d) => d.driverId === ali)).toMatchObject({
      completed: 2,
      leaveDays: 0,
    });
    expect(r.drivers.find((d) => d.driverId === burak)).toMatchObject({
      completed: 1,
      sickDays: 3,
    });
    expect(r.totals).toMatchObject({ completed: 3, sickDays: 3 });

    const onlyAli = buildReport(s.drivers, all, s.leaves, {
      from: today,
      to: today,
      driverId: ali,
    });
    expect(onlyAli.rows).toHaveLength(2);
    expect(onlyAli.drivers).toHaveLength(1);
    expect(
      buildReport(s.drivers, all, s.leaves, {
        from: addDays(today, -10),
        to: addDays(today, -5),
      }).rows,
    ).toHaveLength(0);
  });

  it('işlem kayıtları kim, ne zaman, ne yaptı bilgisini tutar', async () => {
    const { ctx, read } = await setupData(['Ali']);
    const [ali] = await ids(read);
    await svc.createLeave(ctx, {
      driverId: ali!,
      type: 'LEAVE',
      startDate: '2027-01-01',
      endDate: '2027-01-02',
    });
    const head = (await read.getHead('veri'))!;
    const entries = (await read.listJson<AuditFile>(head, 'islemler/')).flatMap((f) => f.data.entries);
    expect(entries.map((e) => e.action)).toEqual(['SETUP', 'LEAVE_CREATE']);
    expect(entries[1]).toMatchObject({
      user: ADMIN,
      after: { driverName: 'Ali', type: 'LEAVE' },
    });
    expect(Date.parse(entries[1]!.at)).not.toBeNaN();
  });
});

describe('erişim denetimi', () => {
  it('depoyu göremeyen anahtar için yol gösteren bir hata verir', async () => {
    const { storeFor, read } = fakeRepo();
    await expect(read.checkAccess()).resolves.toBeUndefined();
    await expect(storeFor('baska-depo-anahtari').checkAccess()).rejects.toMatchObject({
      code: 'NO_REPO_ACCESS',
      message: expect.stringContaining('Only select repositories'),
    });
    await expect(storeFor('gecersiz').checkAccess()).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('anahtar başka bir GitHub hesabına aitse bunu söyler', async () => {
    const { storeFor } = fakeRepo();
    await expect(storeFor('baska-hesap-anahtari').checkAccess()).rejects.toMatchObject({
      code: 'NO_REPO_ACCESS',
      message: expect.stringContaining('"baska-biri" hesabına ait'),
    });
  });
});

describe('istatistikleri sıfırlama', () => {
  it('görev geçmişini ve bitmiş izinleri temizler; şoförler, sıra ve süren izinler korunur', async () => {
    const { ctx, read } = await setupData(['Ali', 'Burak', 'Cem']);
    await assign(ctx);
    await assign(ctx);
    const s0 = await state(read);
    await svc.createLeave(ctx, {
      driverId: s0.drivers[2]!.id,
      type: 'LEAVE',
      startDate: today,
      endDate: addDays(today, 3),
    });
    const pastCtx = { ...ctx, now: new Date(Date.now() - 20 * 86_400_000) };
    await svc.createLeave(pastCtx, {
      driverId: s0.drivers[0]!.id,
      type: 'SICK',
      startDate: addDays(today, -20),
      endDate: addDays(today, -18),
    });

    await expect(svc.resetHistory(ctx, { confirm: 'evet' })).rejects.toMatchObject({ code: 'VALIDATION' });
    const { result } = await svc.resetHistory(ctx, { confirm: 'sıfırla' });
    expect(result).toEqual({ duties: 2, leaves: 1 });

    const s = await state(read);
    expect(await duties(read)).toHaveLength(0);
    expect(s.drivers.map((d) => d.fullName)).toEqual(['Ali', 'Burak', 'Cem']);
    expect(s.rotation.currentDriverId).toBe(s0.rotation.currentDriverId);
    expect(s.leaves.map((l) => l.driverId)).toEqual([s0.drivers[2]!.id]);
    const head = (await read.getHead(config.dataBranch))!;
    const audit = (await read.listJson<AuditFile>(head, 'islemler/')).flatMap((f) => f.data.entries);
    expect(audit.map((e) => e.action)).toEqual(['HISTORY_RESET']);
    // Sıfırlamadan sonra görev vermeye devam edilebilir
    expect((await assign(ctx)).driverName).toBe('Ali'); // Cem izinde, atlanır
  });
});

describe('görevden dönüş', () => {
  it('görevdeki şoför atlanır; dönüşte sıranın sonuna girer', async () => {
    const { ctx } = await setupData(['Ali', 'Burak', 'Cem', 'Deniz']);
    const v = rotationView(await state(ctx.store), today);
    const ali = (await svc.assignDuty(ctx, { expectedDriverId: v.current!.driver.id })).result;
    expect(ali.status).toBe('ACTIVE');
    expect(await current(ctx.store)).toBe('Burak');
    const v2 = rotationView(await state(ctx.store), today);
    expect(v2.queue.find((q) => q.driver.fullName === 'Ali')?.status).toBe('ON_DUTY');
    const burak = (await svc.assignDuty(ctx, { expectedDriverId: v2.current!.driver.id })).result;
    // Burak önce döner: sıranın sonuna (Ali'nin arkasına değil, Deniz'in arkasına) girer
    await svc.completeDuty(ctx, { id: burak.id, assignedAt: burak.assignedAt });
    await svc.completeDuty(ctx, { id: ali.id, assignedAt: ali.assignedAt });
    const order = rotationView(await state(ctx.store), today).queue.map((q) => q.driver.fullName);
    expect(order).toEqual(['Cem', 'Deniz', 'Burak', 'Ali']);
    expect((await duties(ctx.store)).every((d) => d.status === 'COMPLETED')).toBe(true);
    await expect(svc.completeDuty(ctx, { id: ali.id, assignedAt: ali.assignedAt })).rejects.toMatchObject({ code: 'NOT_ACTIVE' });
  });

  it('görev iptal edilince şoför görevden çıkar', async () => {
    const { ctx } = await setupData(['Ali', 'Burak']);
    const v = rotationView(await state(ctx.store), today);
    const ali = (await svc.assignDuty(ctx, { expectedDriverId: v.current!.driver.id })).result;
    await svc.cancelDuty(ctx, {
      id: ali.id,
      assignedAt: ali.assignedAt,
      reason: 'yanlış',
    });
    expect((await state(ctx.store)).rotation.onDuty ?? []).toEqual([]);
  });
});

describe('sıfırlama ve görevdeki şoför', () => {
  it('sıfırlama görevdekileri sıraya döndürür; kaydı silinmiş görev yine tamamlanabilir', async () => {
    const { ctx } = await setupData(['Ali', 'Burak']);
    const v = rotationView(await state(ctx.store), today);
    const ali = (await svc.assignDuty(ctx, { expectedDriverId: v.current!.driver.id })).result;
    // eski sürümün bıraktığı durum: görev dosyası boş, şoför hâlâ görevde
    const yearPath = `gorevler/${istanbulYear(ali.assignedAt)}.json`;
    await ctx.store.transact('veri', async (tx) => { tx.write(yearPath, { duties: [] }); tx.setMessage('x'); });
    await svc.completeDuty(ctx, { id: ali.id, assignedAt: ali.assignedAt });
    expect((await state(ctx.store)).rotation.onDuty ?? []).toEqual([]);
    const b = rotationView(await state(ctx.store), today).current!;
    await svc.assignDuty(ctx, { expectedDriverId: b.driver.id });
    await svc.resetHistory(ctx, { confirm: 'SIFIRLA' });
    expect((await state(ctx.store)).rotation.onDuty ?? []).toEqual([]);
  });
});
