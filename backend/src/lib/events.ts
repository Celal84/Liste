import type { Response } from 'express';

// Sunucudan istemciye tek yönlü bildirim (SSE). Bir yönetici veri değiştirdiğinde
// bağlı tüm ekranlara "changed" olayı gider; istemci verisini yeniden çeker.
const clients = new Set<Response>();

export function addClient(res: Response): void {
  clients.add(res);
  res.on('close', () => clients.delete(res));
}

export function broadcastChange(): void {
  const payload = `event: changed\ndata: ${Date.now()}\n\n`;
  for (const res of clients) res.write(payload);
}

export function pingClients(): void {
  for (const res of clients) res.write(': ping\n\n');
}

export function clientCount(): number {
  return clients.size;
}
