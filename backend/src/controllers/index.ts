import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth';
import { addClient } from '../lib/events';
import { addDays, istanbulDate } from '../lib/time';
import * as s from '../schemas';
import * as authService from '../services/auth.service';
import * as userService from '../services/user.service';
import * as driverService from '../services/driver.service';
import * as rotationService from '../services/rotation.service';
import * as dutyService from '../services/duty.service';
import * as leaveService from '../services/leave.service';
import * as reportService from '../services/report.service';
import * as auditService from '../services/audit.service';
import { reportToCsv } from '../reports/csv';
import { reportToPdf } from '../reports/pdf';

const idOf = (req: Request) => s.idParam.parse(req.params).id;

// --- Kimlik ---
export async function login(req: Request, res: Response) {
  const { username, password } = s.loginSchema.parse(req.body);
  res.json(await authService.login(username, password));
}
export function me(req: Request, res: Response) {
  res.json({ user: currentUser(req) });
}
export async function changePassword(req: Request, res: Response) {
  const body = s.changePasswordSchema.parse(req.body);
  await authService.changePassword(currentUser(req).id, body.currentPassword, body.newPassword);
  res.status(204).end();
}

// --- Kullanıcılar ---
export async function listUsers(_req: Request, res: Response) {
  res.json({ items: await userService.listUsers(), limits: userService.limits() });
}
export async function createUser(req: Request, res: Response) {
  res.status(201).json(await userService.createUser(s.createUserSchema.parse(req.body), currentUser(req)));
}
export async function updateUser(req: Request, res: Response) {
  res.json(await userService.updateUser(idOf(req), s.updateUserSchema.parse(req.body), currentUser(req)));
}

// --- Şoförler ---
export async function listDrivers(req: Request, res: Response) {
  const drivers = await driverService.listDrivers();
  // Telefon numaraları yalnızca yöneticilere gösterilir.
  const isAdmin = currentUser(req).role === 'ADMIN';
  res.json({ items: isAdmin ? drivers : drivers.map((d) => ({ ...d, phone: null })) });
}
export async function createDriver(req: Request, res: Response) {
  res.status(201).json(await driverService.createDriver(s.createDriverSchema.parse(req.body), currentUser(req)));
}
export async function updateDriver(req: Request, res: Response) {
  res.json(await driverService.updateDriver(idOf(req), s.updateDriverSchema.parse(req.body), currentUser(req)));
}
export async function reorderDrivers(req: Request, res: Response) {
  const { driverIds, reason } = s.reorderSchema.parse(req.body);
  res.json({ items: await driverService.reorderDrivers(driverIds, reason, currentUser(req)) });
}

// --- Rotasyon ---
export async function getRotation(_req: Request, res: Response) {
  res.json(await rotationService.getRotation());
}
export async function assignDuty(req: Request, res: Response) {
  res.status(201).json(await rotationService.assignDuty(s.assignSchema.parse(req.body), currentUser(req)));
}
export async function setCurrentDriver(req: Request, res: Response) {
  res.json(await rotationService.setCurrentDriver(s.setCurrentSchema.parse(req.body), currentUser(req)));
}

// --- Görevler ---
export async function listDuties(req: Request, res: Response) {
  res.json(await dutyService.listDuties(s.dutyQuerySchema.parse(req.query)));
}
export async function cancelDuty(req: Request, res: Response) {
  const { reason } = s.cancelDutySchema.parse(req.body);
  res.json(await dutyService.cancelDuty(idOf(req), reason, currentUser(req)));
}

// --- İzinler ---
export async function listLeaves(req: Request, res: Response) {
  res.json({ items: await leaveService.listLeaves(s.leaveQuerySchema.parse(req.query)) });
}
export async function createLeave(req: Request, res: Response) {
  res.status(201).json(await leaveService.createLeave(s.createLeaveSchema.parse(req.body), currentUser(req)));
}
export async function cancelLeave(req: Request, res: Response) {
  res.json(await leaveService.cancelLeave(idOf(req), currentUser(req)));
}

// --- Raporlar ---
function reportQuery(req: Request) {
  const today = istanbulDate();
  return s.reportQuerySchema.parse({ from: addDays(today, -29), to: today, ...req.query });
}
export async function getReport(req: Request, res: Response) {
  res.json(await reportService.buildReport(reportQuery(req)));
}
export async function exportCsv(req: Request, res: Response) {
  const q = reportQuery(req);
  const csv = reportToCsv(await reportService.buildReport(q));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="gorev-raporu_${q.from}_${q.to}.csv"`);
  res.send(csv);
}
export async function exportPdf(req: Request, res: Response) {
  const q = reportQuery(req);
  const pdf = await reportToPdf(await reportService.buildReport(q));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="gorev-raporu_${q.from}_${q.to}.pdf"`);
  res.send(pdf);
}

// --- Audit log ---
export async function listAudit(req: Request, res: Response) {
  const { page, pageSize } = s.auditQuerySchema.parse(req.query);
  res.json(await auditService.listAudit(page, pageSize));
}

// --- Canlı eşitleme (SSE) ---
export function events(_req: Request, res: Response) {
  res.status(200).set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // nginx arabelleğe almasın
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  addClient(res);
}
