import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader } from '../components/ui';
import { useCreateDriver, useDrivers, useReorderDrivers, useUpdateDriver, type DriverInput } from '../hooks/queries';
import type { Driver } from '../lib/types';
import { useIsAdmin } from '../store/auth';

export function DriversPage() {
  const isAdmin = useIsAdmin();
  const drivers = useDrivers();
  const update = useUpdateDriver();
  const [editing, setEditing] = useState<Driver | 'new' | null>(null);
  const [toggling, setToggling] = useState<Driver | null>(null);
  // Kaydedilmemiş sıralama taslağı (şoför id'leri). null: değişiklik yok.
  const [draft, setDraft] = useState<number[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  if (drivers.isLoading) return <Loading />;
  if (drivers.error || !drivers.data) return <ErrorBox error={drivers.error} />;

  const byId = new Map(drivers.data.map((d) => [d.id, d]));
  const list = draft ? draft.map((id) => byId.get(id)).filter((d): d is Driver => !!d) : drivers.data;

  const move = (index: number, delta: number) => {
    const ids = list.map((d) => d.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setDraft(ids);
  };

  return (
    <div>
      <PageHeader
        title="Şoförler"
        description="Şoförler silinmez; pasifleştirilen şoför sıradan çıkar, kayıtları korunur."
        actions={isAdmin && <Button onClick={() => setEditing('new')}>Şoför Ekle</Button>}
      />

      {draft && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <span>Sıralama değişti ama henüz kaydedilmedi.</span>
          <span className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setDraft(null)}>
              Geri Al
            </Button>
            <Button size="sm" onClick={() => setSavingOrder(true)}>
              Sıralamayı Kaydet
            </Button>
          </span>
        </div>
      )}

      <Card>
        {list.length === 0 ? (
          <Empty>Henüz şoför eklenmemiş.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((d, i) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className={`truncate font-medium ${d.active ? 'text-slate-900' : 'text-slate-400'}`}>{d.fullName}</div>
                  <div className="text-xs text-slate-500">
                    {[d.code && `Sicil: ${d.code}`, d.phone && `Tel: ${d.phone}`].filter(Boolean).join(' · ') || '—'}
                  </div>
                </div>
                <Badge tone={d.active ? 'green' : 'slate'}>{d.active ? 'Aktif' : 'Pasif'}</Badge>
                {isAdmin && (
                  <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                    <Button variant="secondary" size="sm" aria-label={`${d.fullName} yukarı`} disabled={i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </Button>
                    <Button variant="secondary" size="sm" aria-label={`${d.fullName} aşağı`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                      ↓
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setEditing(d)}>
                      Düzenle
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setToggling(d)}>
                      {d.active ? 'Pasifleştir' : 'Aktifleştir'}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && <DriverModal driver={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}

      {toggling && (
        <Modal
          title={toggling.active ? 'Şoförü Pasifleştir' : 'Şoförü Aktifleştir'}
          onClose={() => setToggling(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setToggling(null)}>
                Vazgeç
              </Button>
              <Button
                variant={toggling.active ? 'danger' : 'primary'}
                disabled={update.isPending}
                onClick={() => update.mutate({ id: toggling.id, active: !toggling.active }, { onSuccess: () => setToggling(null) })}
              >
                {toggling.active ? 'Pasifleştir' : 'Aktifleştir'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            {toggling.active ? (
              <>
                <strong className="text-slate-900">{toggling.fullName}</strong> sıradan çıkarılacak. Geçmiş kayıtları silinmez; dilediğiniz zaman yeniden
                aktifleştirebilirsiniz.
              </>
            ) : (
              <>
                <strong className="text-slate-900">{toggling.fullName}</strong> sıradaki eski konumuna geri dönecek.
              </>
            )}
          </p>
          <ErrorBox error={update.error} />
        </Modal>
      )}

      {savingOrder && draft && (
        <ReorderModal
          driverIds={draft}
          onClose={() => setSavingOrder(false)}
          onDone={() => {
            setSavingOrder(false);
            setDraft(null);
          }}
        />
      )}
    </div>
  );
}

function DriverModal({ driver, onClose }: { driver: Driver | null; onClose: () => void }) {
  const create = useCreateDriver();
  const update = useUpdateDriver();
  const [form, setForm] = useState<DriverInput>({ fullName: driver?.fullName ?? '', phone: driver?.phone ?? '', code: driver?.code ?? '' });
  const mutation = driver ? update : create;
  const set = (k: keyof DriverInput) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = () => {
    if (driver) update.mutate({ id: driver.id, ...form }, { onSuccess: onClose });
    else create.mutate(form, { onSuccess: onClose });
  };

  return (
    <Modal
      title={driver ? 'Şoförü Düzenle' : 'Şoför Ekle'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={mutation.isPending || form.fullName.trim().length < 2}>
            Kaydet
          </Button>
        </>
      }
    >
      {!driver && <p className="text-sm text-slate-600">Yeni şoför sıranın sonuna eklenir.</p>}
      <Field label="Ad soyad">
        <input className="input" value={form.fullName} onChange={set('fullName')} maxLength={100} autoFocus />
      </Field>
      <Field label="Sicil / no (isteğe bağlı)">
        <input className="input" value={form.code} onChange={set('code')} maxLength={30} />
      </Field>
      <Field label="Telefon (isteğe bağlı)" hint="Telefonları yalnızca yöneticiler görür.">
        <input className="input" value={form.phone} onChange={set('phone')} maxLength={30} inputMode="tel" />
      </Field>
      <ErrorBox error={mutation.error} />
    </Modal>
  );
}

function ReorderModal({ driverIds, onClose, onDone }: { driverIds: number[]; onClose: () => void; onDone: () => void }) {
  const reorder = useReorderDrivers();
  const [reason, setReason] = useState('');
  return (
    <Modal
      title="Sıralamayı Kaydet"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button disabled={reason.trim().length < 3 || reorder.isPending} onClick={() => reorder.mutate({ driverIds, reason: reason.trim() }, { onSuccess: onDone })}>
            Kaydet
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">Sıralama değişikliği manuel müdahaledir ve işlem kayıtlarına yazılır.</p>
      <Field label="Neden (zorunlu)">
        <textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
      <ErrorBox error={reorder.error} />
    </Modal>
  );
}
