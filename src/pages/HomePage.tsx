import { useState } from 'react';
import { Badge, Button, Card, Empty, ErrorBox, Field, Loading, Modal, StatusBadge } from '../components/ui';
import { useIsAdmin, useSession } from '../data/session';
import { DUTY_STATUS_LABEL } from '../domain/labels';
import type { QueueItem, RotationView } from '../domain/views';
import { useAssignDuty, useDriverMap, useDuties, useRotation, useSetCurrent } from '../hooks/queries';
import { formatDate, formatDateTime } from '../lib/time';

export function HomePage() {
  const isAdmin = useIsAdmin();
  const rotation = useRotation();
  const duties = useDuties();
  const drivers = useDriverMap();
  const recent = (duties.data ?? []).slice(0, 5);
  const [modal, setModal] = useState<'assign' | 'change' | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  if (rotation.error) return <ErrorBox error={rotation.error} />;
  if (!rotation.data) return <Loading />;
  const { current, queue } = rotation.data;
  const waiting = queue.filter((q) => q.status === 'ELIGIBLE' && !q.isCurrent);

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-br from-brand-700 to-brand-900 px-5 py-8 text-center text-white sm:py-10">
          <div className="text-sm font-medium uppercase tracking-widest text-brand-200">Sıradaki Şoför</div>
          {current ? (
            <>
              <div className="mt-2 break-words text-4xl font-bold leading-tight sm:text-6xl" data-testid="current-driver">
                {current.driver.fullName}
              </div>
              {current.driver.code && <div className="mt-2 text-sm text-brand-100">Sicil No: {current.driver.code}</div>}
              {waiting[0] && <div className="mt-4 text-sm text-brand-100">Ondan sonra: {waiting[0].driver.fullName}</div>}
            </>
          ) : (
            <div className="mt-3 text-2xl font-semibold">Uygun şoför yok</div>
          )}
        </div>
        {isAdmin && (
          <div className="flex flex-col items-stretch gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-center">
            <Button size="lg" disabled={!current} onClick={() => setModal('assign')} className="sm:min-w-64">
              Görev Ver
            </Button>
            <Button variant="secondary" disabled={queue.length === 0} onClick={() => setModal('change')}>
              Sırayı Değiştir
            </Button>
          </div>
        )}
        {flash && <div className="border-t border-emerald-200 bg-emerald-50 px-5 py-2.5 text-center text-sm text-emerald-800">{flash}</div>}
        {!current && (
          <div className="border-t border-slate-200 px-5 py-3 text-center text-sm text-slate-500">
            {queue.length === 0 ? 'Henüz aktif şoför yok. Şoförler sekmesinden ekleyin.' : 'Tüm aktif şoförler bugün izinli veya raporlu.'}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Sıra Listesi</h2>
        {queue.length === 0 ? (
          <Empty>Listede şoför yok.</Empty>
        ) : (
          <ol className="divide-y divide-slate-100">
            {queue.map((q, i) => (
              <QueueRow key={q.driver.id} item={q} position={i + 1} />
            ))}
          </ol>
        )}
      </Card>

      <Card>
        <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Son Görevler</h2>
        {recent.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {recent.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <span className={`font-medium ${d.status === 'CANCELLED' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{drivers.get(d.driverId)?.fullName ?? d.driverName}</span>
                <span className="flex items-center gap-2 text-slate-500">
                  {d.status === 'CANCELLED' && <Badge tone="red">{DUTY_STATUS_LABEL.CANCELLED}</Badge>}
                  {formatDateTime(d.assignedAt)}
                </span>
                {d.note && <span className="w-full text-xs text-slate-500">{d.note}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Henüz görev kaydı yok.</Empty>
        )}
      </Card>

      {modal === 'assign' && current && (
        <AssignModal
          current={current}
          onClose={() => setModal(null)}
          onDone={(name) => {
            setModal(null);
            setFlash(`${name} için görev kaydedildi.`);
            setTimeout(() => setFlash(null), 6000);
          }}
        />
      )}
      {modal === 'change' && <ChangeModal rotation={rotation.data} onClose={() => setModal(null)} />}
    </div>
  );
}

function QueueRow({ item, position }: { item: QueueItem; position: number }) {
  return (
    <li className={`flex items-center gap-3 px-4 py-3 ${item.isCurrent ? 'bg-brand-50' : ''}`}>
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
          item.isCurrent ? 'bg-brand-700 text-white' : 'bg-slate-100 text-slate-600'
        }`}
      >
        {position}
      </span>
      <div className="min-w-0 flex-1">
        <div className={`truncate font-medium ${item.status === 'ELIGIBLE' ? 'text-slate-900' : 'text-slate-400'}`}>{item.driver.fullName}</div>
        {item.leave && (
          <div className="text-xs text-slate-500">
            {formatDate(item.leave.startDate)} – {formatDate(item.leave.endDate)} (dahil)
          </div>
        )}
      </div>
      {item.isCurrent ? <Badge tone="blue">Sıradaki</Badge> : <StatusBadge status={item.status} leaveType={item.leave?.type} />}
    </li>
  );
}

function AssignModal({ current, onClose, onDone }: { current: QueueItem; onClose: () => void; onDone: (name: string) => void }) {
  const me = useSession((s) => s.session);
  const assign = useAssignDuty();
  const [note, setNote] = useState('');
  const [by, setBy] = useState('');
  const [showBy, setShowBy] = useState(false);

  const submit = () =>
    assign.mutate(
      { expectedDriverId: current.driver.id, note, assignedByName: by },
      { onSuccess: (duty) => onDone(duty.driverName) },
    );

  return (
    <Modal
      title="Görev Ver"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={assign.isPending}>
            {assign.isPending ? 'Kaydediliyor…' : 'Görevi Kaydet'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        Görev <strong className="text-slate-900">{current.driver.fullName}</strong> adına kaydedilecek ve sıra bir sonraki şoföre geçecek.
      </p>
      <Field label="Not (isteğe bağlı)">
        <textarea className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Örn. Havalimanı transferi" />
      </Field>
      {showBy ? (
        <Field label="Görevi veren" hint={`Boş bırakılırsa kaydı giren kişi görünür: ${me?.fullName ?? ''}`}>
          <input className="input" maxLength={100} value={by} onChange={(e) => setBy(e.target.value)} autoFocus />
        </Field>
      ) : (
        <button type="button" className="text-sm text-slate-500 underline-offset-2 hover:underline" onClick={() => setShowBy(true)}>
          Görevi başkası verdiyse adını ekle
        </button>
      )}
      <ErrorBox error={assign.error} />
    </Modal>
  );
}

function ChangeModal({ rotation, onClose }: { rotation: RotationView; onClose: () => void }) {
  const setCurrent = useSetCurrent();
  const options = rotation.queue.filter((q) => q.status === 'ELIGIBLE' && !q.isCurrent);
  const [driverId, setDriverId] = useState<number | ''>(options[0]?.driver.id ?? '');
  const [reason, setReason] = useState('');
  const valid = driverId !== '' && reason.trim().length >= 3;

  return (
    <Modal
      title="Sırayı Değiştir"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button disabled={!valid || setCurrent.isPending} onClick={() => valid && setCurrent.mutate({ driverId, reason: reason.trim() }, { onSuccess: onClose })}>
            Sırayı Değiştir
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        Bu bir manuel müdahaledir. Kim, ne zaman ve neden yaptığı işlem kayıtlarına yazılır.
      </p>
      {options.length === 0 ? (
        <p className="text-sm text-slate-500">Sıra verilebilecek başka uygun şoför yok.</p>
      ) : (
        <>
          <Field label="Sıra bu şoföre geçsin">
            <select className="input" value={driverId} onChange={(e) => setDriverId(Number(e.target.value))}>
              {options.map((q) => (
                <option key={q.driver.id} value={q.driver.id}>
                  {q.driver.fullName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Neden (zorunlu)">
            <textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </>
      )}
      <ErrorBox error={setCurrent.error} />
    </Modal>
  );
}
