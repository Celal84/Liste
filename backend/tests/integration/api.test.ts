import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../src/lib/prisma';
import { addDays, istanbulDate } from '../../src/lib/time';
import * as rotationService from '../../src/services/rotation.service';
import { addDrivers, app, assign, auth, currentDriverName, PASSWORD, resetDb } from '../helpers';

let admin: string;
let viewer: string;
const today = istanbulDate();

beforeEach(async () => {
  ({ admin, viewer } = await resetDb());
});
afterAll(() => prisma.$disconnect());

describe('kimlik ve yetki', () => {
  it('hatalı şifreyle giriş reddedilir', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'yonetici', password: 'yanlis' });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Kullanıcı adı veya şifre hatalı.');
  });

  it('token olmadan erişilemez', async () => {
    expect((await request(app).get('/api/rotation')).status).toBe(401);
    expect((await request(app).get('/api/rotation').set(auth('bozuk'))).status).toBe(401);
  });

  it('izleyici her şeyi görür ama hiçbir şeyi değiştiremez', async () => {
    const [id] = await addDrivers(admin, ['Ali Yılmaz']);
    for (const path of ['/api/rotation', '/api/drivers', '/api/duties', '/api/leaves', '/api/reports/summary']) {
      expect((await request(app).get(path).set(auth(viewer))).status, path).toBe(200);
    }
    const writes: [string, string, object][] = [
      ['post', '/api/rotation/assign', { expectedDriverId: id }],
      ['post', '/api/rotation/set-current', { driverId: id, reason: 'deneme' }],
      ['post', '/api/drivers', { fullName: 'Yeni Şoför' }],
      ['patch', `/api/drivers/${id}`, { active: false }],
      ['put', '/api/drivers/order', { driverIds: [id], reason: 'deneme' }],
      ['post', '/api/leaves', { driverId: id, type: 'LEAVE', startDate: today, endDate: today }],
      ['post', '/api/users', { username: 'yeni', fullName: 'Yeni Kişi', password: PASSWORD, role: 'VIEWER' }],
    ];
    for (const [method, path, body] of writes) {
      const res = await (request(app) as any)[method](path).set(auth(viewer)).send(body);
      expect(res.status, `${method} ${path}`).toBe(403);
    }
    expect((await request(app).get('/api/audit').set(auth(viewer))).status).toBe(403);
    expect((await request(app).get('/api/users').set(auth(viewer))).status).toBe(403);
    expect(await prisma.duty.count()).toBe(0);
  });

  it('izleyici şoför telefonlarını göremez', async () => {
    await request(app).post('/api/drivers').set(auth(admin)).send({ fullName: 'Ali Yılmaz', phone: '0555 111 22 33' });
    const asViewer = await request(app).get('/api/drivers').set(auth(viewer));
    const asAdmin = await request(app).get('/api/drivers').set(auth(admin));
    expect(asViewer.body.items[0].phone).toBeNull();
    expect(asAdmin.body.items[0].phone).toBe('0555 111 22 33');
  });

  it('pasifleştirilen kullanıcının token\'ı anında geçersiz olur', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { username: 'izleyici' } });
    await request(app).patch(`/api/users/${u.id}`).set(auth(admin)).send({ active: false });
    expect((await request(app).get('/api/rotation').set(auth(viewer))).status).toBe(401);
  });

  it('en fazla 3 yönetici ve 7 izleyici olabilir', async () => {
    const create = (username: string, role: string) =>
      request(app).post('/api/users').set(auth(admin)).send({ username, fullName: 'Deneme Kişi', password: PASSWORD, role });
    expect((await create('yon2', 'ADMIN')).status).toBe(201);
    expect((await create('yon3', 'ADMIN')).status).toBe(201);
    const fourth = await create('yon4', 'ADMIN');
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe('USER_LIMIT');
    for (let i = 2; i <= 7; i++) expect((await create(`izl${i}`, 'VIEWER')).status).toBe(201);
    expect((await create('izl8', 'VIEWER')).status).toBe(409);
  });

  it('yönetici kendi yetkisini kaldıramaz; şifre değiştirilebilir', async () => {
    const me = await prisma.user.findUniqueOrThrow({ where: { username: 'yonetici' } });
    expect((await request(app).patch(`/api/users/${me.id}`).set(auth(admin)).send({ role: 'VIEWER' })).status).toBe(400);
    const wrong = await request(app).post('/api/auth/change-password').set(auth(admin)).send({ currentPassword: 'x', newPassword: 'YeniSifre99' });
    expect(wrong.status).toBe(400);
    const ok = await request(app).post('/api/auth/change-password').set(auth(admin)).send({ currentPassword: PASSWORD, newPassword: 'YeniSifre99' });
    expect(ok.status).toBe(204);
    expect((await request(app).post('/api/auth/login').send({ username: 'yonetici', password: 'YeniSifre99' })).status).toBe(200);
  });
});

describe('rotasyon ve görev verme', () => {
  it('sıra halka şeklinde ilerler ve her görev kaydedilir', async () => {
    await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    const given: string[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await assign(admin, `not ${i}`);
      expect(res.status).toBe(201);
      given.push(res.body.driver.fullName);
    }
    expect(given).toEqual(['Ali', 'Burak', 'Cem', 'Ali']);
    expect(await currentDriverName(viewer)).toBe('Burak');
    const duties = await request(app).get('/api/duties').set(auth(viewer));
    expect(duties.body.total).toBe(4);
    expect(duties.body.items[0]).toMatchObject({ note: 'not 3', status: 'COMPLETED', assignedByUser: { fullName: 'Yönetici Bir' } });
  });

  it('yeni şoför sıranın sonuna eklenir', async () => {
    await addDrivers(admin, ['Ali', 'Burak']);
    await assign(admin);
    await addDrivers(admin, ['Cem']);
    const res = await request(app).get('/api/rotation').set(auth(admin));
    expect(res.body.queue.map((q: any) => q.driver.fullName)).toEqual(['Burak', 'Cem', 'Ali']);
    expect(res.body.queue.filter((q: any) => q.isCurrent)).toHaveLength(1);
  });

  it('eşzamanlı "Görev Ver" isteklerinden yalnızca biri başarılı olur', async () => {
    const [ali] = await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app).post('/api/rotation/assign').set(auth(admin)).send({ expectedDriverId: ali }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
    expect(results.find((r) => r.status === 409)?.body.error.code).toBe('ROTATION_CHANGED');
    expect(await prisma.duty.count()).toBe(1);
    expect(await currentDriverName(admin)).toBe('Burak');
  });

  it('ekran eskiyse (sıra değişmişse) görev verilmez', async () => {
    const [ali] = await addDrivers(admin, ['Ali', 'Burak']);
    await assign(admin);
    const res = await request(app).post('/api/rotation/assign').set(auth(admin)).send({ expectedDriverId: ali });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain('Burak');
  });

  it('pasif şoför atlanır, yeniden aktifleşince eski konumuna döner', async () => {
    const [, burak] = await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    await request(app).patch(`/api/drivers/${burak}`).set(auth(admin)).send({ active: false });
    expect((await assign(admin)).body.driver.fullName).toBe('Ali');
    expect((await assign(admin)).body.driver.fullName).toBe('Cem');
    await request(app).patch(`/api/drivers/${burak}`).set(auth(admin)).send({ active: true });
    expect((await assign(admin)).body.driver.fullName).toBe('Ali');
    expect((await assign(admin)).body.driver.fullName).toBe('Burak');
  });

  it('uygun şoför yoksa anlamlı hata döner', async () => {
    const [ali] = await addDrivers(admin, ['Ali']);
    await request(app).patch(`/api/drivers/${ali}`).set(auth(admin)).send({ active: false });
    const res = await request(app).post('/api/rotation/assign').set(auth(admin)).send({ expectedDriverId: ali });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_ELIGIBLE_DRIVER');
  });

  it('manuel sıra değişikliği neden ister ve audit log\'a yazılır', async () => {
    const [, , cem] = await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    const noReason = await request(app).post('/api/rotation/set-current').set(auth(admin)).send({ driverId: cem });
    expect(noReason.status).toBe(400);
    const res = await request(app).post('/api/rotation/set-current').set(auth(admin)).send({ driverId: cem, reason: 'Ali acil görevdeydi' });
    expect(res.status).toBe(200);
    expect(res.body.current.driver.fullName).toBe('Cem');
    const audit = await request(app).get('/api/audit').set(auth(admin));
    expect(audit.body.items[0]).toMatchObject({
      action: 'ROTATION_MANUAL_SET',
      reason: 'Ali acil görevdeydi',
      user: { username: 'yonetici' },
      before: { driverName: 'Ali' },
      after: { driverName: 'Cem' },
    });
    // Cem'den sonra halka kaldığı yerden devam eder.
    expect((await assign(admin)).body.driver.fullName).toBe('Cem');
    expect(await currentDriverName(admin)).toBe('Ali');
  });

  it('sıralama değiştirilebilir ve loglanır', async () => {
    const [ali, burak, cem] = await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    const bad = await request(app).put('/api/drivers/order').set(auth(admin)).send({ driverIds: [ali, burak], reason: 'eksik liste' });
    expect(bad.status).toBe(400);
    const ok = await request(app).put('/api/drivers/order').set(auth(admin)).send({ driverIds: [ali, cem, burak], reason: 'yeni düzen' });
    expect(ok.body.items.map((d: any) => d.fullName)).toEqual(['Ali', 'Cem', 'Burak']);
    expect((await assign(admin)).body.driver.fullName).toBe('Ali');
    expect((await assign(admin)).body.driver.fullName).toBe('Cem');
    expect(await prisma.auditLog.count({ where: { action: 'ROTATION_REORDER' } })).toBe(1);
  });
});

describe('izin / rapor', () => {
  const leave = (driverId: number, startDate: string, endDate: string, type = 'LEAVE') =>
    request(app).post('/api/leaves').set(auth(admin)).send({ driverId, type, startDate, endDate });

  it('izinli şoför rotasyondan çıkar, izin iptal edilince konumuna döner', async () => {
    const [, burak] = await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    const created = await leave(burak!, today, addDays(today, 2), 'SICK');
    expect(created.status).toBe(201);

    const state = await request(app).get('/api/rotation').set(auth(viewer));
    expect(state.body.queue.find((q: any) => q.driver.fullName === 'Burak')).toMatchObject({
      status: 'ON_LEAVE',
      leave: { type: 'SICK', endDate: addDays(today, 2) },
    });
    expect((await assign(admin)).body.driver.fullName).toBe('Ali');
    expect((await assign(admin)).body.driver.fullName).toBe('Cem');
    expect((await assign(admin)).body.driver.fullName).toBe('Ali');

    const cancelled = await request(app).post(`/api/leaves/${created.body.id}/cancel`).set(auth(admin));
    expect(cancelled.body.status).toBe('CANCELLED');
    expect((await assign(admin)).body.driver.fullName).toBe('Burak');
    expect((await request(app).post(`/api/leaves/${created.body.id}/cancel`).set(auth(admin))).status).toBe(409);
  });

  it('izin süresi bitince şoför kendiliğinden rotasyona döner', async () => {
    const [, burak] = await addDrivers(admin, ['Ali', 'Burak', 'Cem']);
    await leave(burak!, today, addDays(today, 2));
    await assign(admin); // Ali aldı, işaretçi Burak'ta
    const during = await rotationService.getRotation(new Date());
    expect(during.current?.driver.fullName).toBe('Cem');
    const after = await rotationService.getRotation(new Date(Date.now() + 3 * 86_400_000));
    expect(after.current?.driver.fullName).toBe('Burak');
    expect(after.queue.every((q) => q.status === 'ELIGIBLE')).toBe(true);
  });

  it('ileri tarihli izin bugünkü sırayı etkilemez', async () => {
    const [ali] = await addDrivers(admin, ['Ali', 'Burak']);
    await leave(ali!, addDays(today, 5), addDays(today, 6));
    expect(await currentDriverName(admin)).toBe('Ali');
  });

  it('çakışan izin reddedilir; iptal edilen izinle çakışma sayılmaz', async () => {
    const [ali, burak] = await addDrivers(admin, ['Ali', 'Burak']);
    const first = await leave(ali!, '2027-03-10', '2027-03-12');
    const clash = await leave(ali!, '2027-03-12', '2027-03-20', 'SICK');
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('LEAVE_OVERLAP');
    expect(clash.body.error.message).toContain('10.03.2027');
    expect((await leave(burak!, '2027-03-10', '2027-03-12')).status).toBe(201); // başka şoför
    expect((await leave(ali!, '2027-03-13', '2027-03-20')).status).toBe(201); // bitişik
    await request(app).post(`/api/leaves/${first.body.id}/cancel`).set(auth(admin));
    expect((await leave(ali!, '2027-03-11', '2027-03-11')).status).toBe(201);
  });

  it('geçersiz tarih aralığı reddedilir', async () => {
    const [ali] = await addDrivers(admin, ['Ali']);
    expect((await leave(ali!, '2027-03-12', '2027-03-10')).status).toBe(400);
    expect((await leave(ali!, '2027-02-30', '2027-03-10')).status).toBe(400);
    expect((await leave(9999, '2027-03-10', '2027-03-10')).status).toBe(404);
  });

  it('izinli şoföre manuel sıra verilemez', async () => {
    const [ali] = await addDrivers(admin, ['Ali', 'Burak']);
    await leave(ali!, today, today);
    const res = await request(app).post('/api/rotation/set-current').set(auth(admin)).send({ driverId: ali, reason: 'deneme amaçlı' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('DRIVER_NOT_ELIGIBLE');
  });
});

describe('geçmiş ve raporlar', () => {
  it('görev silinemez, yalnızca iptal işaretlenir ve raporda ayrı sayılır', async () => {
    await addDrivers(admin, ['Ali', 'Burak']);
    const duty = (await assign(admin)).body;
    await assign(admin);
    expect((await request(app).delete(`/api/duties/${duty.id}`).set(auth(admin))).status).toBe(404);

    const cancel = await request(app).post(`/api/duties/${duty.id}/cancel`).set(auth(admin)).send({ reason: 'Yanlışlıkla basıldı' });
    expect(cancel.body).toMatchObject({ status: 'CANCELLED', cancelledReason: 'Yanlışlıkla basıldı' });
    expect((await request(app).post(`/api/duties/${duty.id}/cancel`).set(auth(admin)).send({ reason: 'tekrar iptal' })).status).toBe(409);
    expect(await prisma.duty.count()).toBe(2);
    // İptal sırayı geri almaz.
    expect(await currentDriverName(admin)).toBe('Ali');

    const report = await request(app).get('/api/reports/summary').query({ from: today, to: today }).set(auth(viewer));
    expect(report.body.totals).toMatchObject({ completed: 1, cancelled: 1 });
    expect(report.body.drivers.find((d: any) => d.fullName === 'Ali')).toMatchObject({ completed: 0, cancelled: 1 });

    const onlyCancelled = await request(app).get('/api/duties').query({ status: 'CANCELLED' }).set(auth(viewer));
    expect(onlyCancelled.body.total).toBe(1);
  });

  it('rapor: tarih, şoför filtresi ve izin günleri', async () => {
    const [ali, burak] = await addDrivers(admin, ['Ali', 'Burak']);
    await assign(admin);
    await assign(admin);
    await assign(admin);
    await request(app).post('/api/leaves').set(auth(admin)).send({ driverId: burak, type: 'SICK', startDate: addDays(today, 1), endDate: addDays(today, 10) });

    const all = await request(app).get('/api/reports/summary').query({ from: addDays(today, -1), to: addDays(today, 3) }).set(auth(admin));
    expect(all.body.rows).toHaveLength(3);
    expect(all.body.drivers.find((d: any) => d.driverId === ali)).toMatchObject({ completed: 2, leaveDays: 0 });
    expect(all.body.drivers.find((d: any) => d.driverId === burak)).toMatchObject({ completed: 1, sickDays: 3 });
    expect(all.body.totals).toMatchObject({ completed: 3, sickDays: 3 });

    const onlyAli = await request(app).get('/api/reports/summary').query({ from: today, to: today, driverId: ali }).set(auth(admin));
    expect(onlyAli.body.rows).toHaveLength(2);
    expect(onlyAli.body.drivers).toHaveLength(1);

    const empty = await request(app).get('/api/reports/summary').query({ from: addDays(today, -10), to: addDays(today, -5) }).set(auth(admin));
    expect(empty.body.rows).toHaveLength(0);

    const bad = await request(app).get('/api/reports/summary').query({ from: today, to: addDays(today, -1) }).set(auth(admin));
    expect(bad.status).toBe(400);
  });

  it('CSV ve PDF çıktısı indirilebilir, Türkçe karakterler korunur', async () => {
    await request(app).post('/api/drivers').set(auth(admin)).send({ fullName: 'Şükrü Çağığöz', code: 'S-01' });
    await assign(admin, 'Öğle; "acil" iş');

    const csv = await request(app).get('/api/reports/export.csv').query({ from: today, to: today }).set(auth(viewer));
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain(`gorev-raporu_${today}_${today}.csv`);
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain('Şükrü Çağığöz;S-01;1;0;0;0');
    expect(csv.text).toContain('"Öğle; ""acil"" iş"');

    const pdf = await request(app)
      .get('/api/reports/export.pdf')
      .query({ from: today, to: today })
      .set(auth(viewer))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const body = pdf.body as Buffer;
    expect(body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(body.includes('DejaVuSans')).toBe(true); // font gömülü
    // Kısa rapor tek sayfadır (sayfa numarası fazladan boş sayfa açmamalı).
    expect(body.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  });

  it('audit log kim, ne zaman, ne yaptı bilgisini tutar', async () => {
    const [ali] = await addDrivers(admin, ['Ali']);
    await request(app).post('/api/leaves').set(auth(admin)).send({ driverId: ali, type: 'LEAVE', startDate: '2027-01-01', endDate: '2027-01-02' });
    const audit = await request(app).get('/api/audit').set(auth(admin));
    const actions = audit.body.items.map((i: any) => i.action);
    expect(actions).toEqual(['LEAVE_CREATE', 'DRIVER_CREATE']);
    expect(audit.body.items[0]).toMatchObject({ user: { fullName: 'Yönetici Bir' }, after: { driverName: 'Ali', type: 'LEAVE' } });
    expect(audit.body.items[0].createdAt).toBeTruthy();
  });
});
