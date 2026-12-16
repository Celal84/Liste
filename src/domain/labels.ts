export const LEAVE_LABEL = { LEAVE: 'İzinli', SICK: 'Raporlu' } as const;
export const DUTY_STATUS_LABEL = {
  ACTIVE: 'Görevde',
  COMPLETED: 'Tamamlandı',
  CANCELLED: 'İptal',
} as const;
export const ROLE_LABEL = { ADMIN: 'Yönetici', VIEWER: 'İzleyici' } as const;

export const AUDIT_LABEL: Record<string, string> = {
  DUTY_ASSIGN: 'Görev verildi',
  HISTORY_RESET: 'Geçmiş sıfırlandı',
  DUTY_COMPLETE: 'Görev tamamlandı',
  DUTY_CANCEL: 'Görev iptal edildi',
  ROTATION_MANUAL_SET: 'Sıra elle değiştirildi',
  ROTATION_REORDER: 'Sıralama yeniden düzenlendi',
  LEAVE_CREATE: 'İzin/rapor girildi',
  LEAVE_CANCEL: 'İzin/rapor iptal edildi',
  DRIVER_CREATE: 'Şoför eklendi',
  DRIVER_UPDATE: 'Şoför güncellendi',
  DRIVER_ACTIVATE: 'Şoför aktifleştirildi',
  DRIVER_DEACTIVATE: 'Şoför pasifleştirildi',
  USER_CREATE: 'Kullanıcı eklendi',
  USER_UPDATE: 'Kullanıcı güncellendi',
  USER_REMOVE: 'Kullanıcı kaldırıldı',
  USER_PASSWORD_CHANGE: 'Şifre değiştirildi',
  TOKENS_ROTATE: 'Erişim anahtarları yenilendi',
  SETUP: 'İlk kurulum yapıldı',
};
