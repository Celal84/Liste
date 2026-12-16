import { Router, type NextFunction, type Request, type Response } from 'express';
import * as c from '../controllers';
import { authenticate, requireAdmin } from '../middleware/auth';
import { broadcastChange } from '../lib/events';

// Basit giriş denemesi sınırı (IP başına 15 dakikada 20 deneme).
const attempts = new Map<string, { count: number; resetAt: number }>();
function loginLimiter(req: Request, res: Response, next: NextFunction) {
  if (process.env.NODE_ENV === 'test') return next();
  const key = req.ip ?? 'unknown';
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
  else if (++entry.count > 20) {
    res.status(429).json({
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Çok fazla giriş denemesi. 15 dakika sonra tekrar deneyin.' },
    });
    return;
  }
  next();
}

/** Başarılı her yazma işleminden sonra bağlı tüm ekranlara "veri değişti" bildirimi gönderir. */
function notifyOnChange(req: Request, res: Response, next: NextFunction) {
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode < 400) broadcastChange();
    });
  }
  next();
}

export const api = Router();

api.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});
api.post('/auth/login', loginLimiter, c.login);
api.get('/events', authenticate({ allowQueryToken: true }), c.events);

// Buradan sonrası oturum gerektirir. Okuma herkese, yazma yalnızca yöneticiye açıktır.
api.use(authenticate(), notifyOnChange);

api.get('/auth/me', c.me);
api.post('/auth/change-password', c.changePassword);

api.get('/rotation', c.getRotation);
api.post('/rotation/assign', requireAdmin, c.assignDuty);
api.post('/rotation/set-current', requireAdmin, c.setCurrentDriver);

api.get('/drivers', c.listDrivers);
api.post('/drivers', requireAdmin, c.createDriver);
api.put('/drivers/order', requireAdmin, c.reorderDrivers);
api.patch('/drivers/:id', requireAdmin, c.updateDriver);

api.get('/duties', c.listDuties);
api.post('/duties/:id/cancel', requireAdmin, c.cancelDuty);

api.get('/leaves', c.listLeaves);
api.post('/leaves', requireAdmin, c.createLeave);
api.post('/leaves/:id/cancel', requireAdmin, c.cancelLeave);

api.get('/reports/summary', c.getReport);
api.get('/reports/export.csv', c.exportCsv);
api.get('/reports/export.pdf', c.exportPdf);

api.get('/audit', requireAdmin, c.listAudit);

api.get('/users', requireAdmin, c.listUsers);
api.post('/users', requireAdmin, c.createUser);
api.patch('/users/:id', requireAdmin, c.updateUser);
