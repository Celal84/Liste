import { useState } from 'react';
import { DutyTable } from '../components/DutyTable';
import { Filters, type FilterValue } from '../components/Filters';
import { Button, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, Pager, Table } from '../components/ui';
import { useAudit, useCancelDuty, useDuties } from '../hooks/queries';
import { AUDIT_LABEL, formatDateTime } from '../lib/format';
import type { AuditItem, Duty } from '../lib/types';
import { useIsAdmin } from '../store/auth';

export function HistoryPage() {
  const isAdmin = useIsAdmin();
  const [tab, setTab] = useState<'duties' | 'audit'>('duties');

  return (
    <div>
      <PageHeader title="Geçmiş" description="Görev kayıtları silinemez; yanlış kayıt yalnızca iptal olarak işaretlenir." />
      {isAdmin && (
        <div className="mb-3 inline-flex rounded-lg border border-slate-200 bg-white p-1 text-sm">
          {(
            [
              ['duties', 'Görevler'],
              ['audit', 'İşlem Kayıtları'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3 py-1.5 font-medium ${tab === key ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === 'duties' || !isAdmin ? <DutiesTab isAdmin={isAdmin} /> : <AuditTab />}
    </div>
  );
}

function DutiesTab({ isAdmin }: { isAdmin: boolean }) {
  const [filter, setFilter] = useState<FilterValue>({ from: '', to: '' });
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<Duty | null>(null);
  const duties = useDuties({ ...filter, from: filter.from || undefined, to: filter.to || undefined, page, pageSize: 25 });

  return (
    <Card>
      <Filters
        value={filter}
        onChange={(v) => {
          setFilter(v);
          setPage(1);
        }}
      />
      <div className="border-t border-slate-200">
        {duties.isLoading ? (
          <Loading />
        ) : duties.error ? (
          <div className="p-4">
            <ErrorBox error={duties.error} />
          </div>
        ) : duties.data!.items.length === 0 ? (
          <Empty>Bu ölçütlere uyan görev kaydı yok.</Empty>
        ) : (
          <>
            <DutyTable
              duties={duties.data!.items}
              action={
                isAdmin
                  ? (d) =>
                      d.status === 'COMPLETED' && (
                        <Button variant="ghost" size="sm" onClick={() => setCancelling(d)}>
                          İptal Et
                        </Button>
                      )
                  : undefined
              }
            />
            <Pager page={page} pageSize={25} total={duties.data!.total} onPage={setPage} />
          </>
        )}
      </div>
      {cancelling && <CancelDutyModal duty={cancelling} onClose={() => setCancelling(null)} />}
    </Card>
  );
}

function CancelDutyModal({ duty, onClose }: { duty: Duty; onClose: () => void }) {
  const cancel = useCancelDuty();
  const [reason, setReason] = useState('');
  return (
    <Modal
      title="Görevi İptal Et"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="danger" disabled={reason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate({ id: duty.id, reason: reason.trim() }, { onSuccess: onClose })}>
            Görevi İptal Et
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        <strong className="text-slate-900">{duty.driver.fullName}</strong> — {formatDateTime(duty.assignedAt)} tarihli görev iptal olarak işaretlenecek. Kayıt
        silinmez ve raporlarda ayrı gösterilir.
      </p>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        İptal, sırayı geri almaz. Gerekiyorsa Ana Ekran’daki “Sırayı Değiştir” ile sırayı düzeltin.
      </p>
      <Field label="İptal nedeni (zorunlu)">
        <textarea className="input" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
      <ErrorBox error={cancel.error} />
    </Modal>
  );
}

const LEAVE_TR: Record<string, string> = { LEAVE: 'izin', SICK: 'rapor' };
const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');

/** İşlem kaydının insan tarafından okunur özeti. */
function auditDetail(a: AuditItem): string {
  const b = a.before ?? {};
  const f = a.after ?? {};
  const order = (o: unknown) => (Array.isArray(o) ? o.map((x: { fullName?: string }) => x.fullName).join(' → ') : '');
  switch (a.action) {
    case 'DUTY_ASSIGN':
      return str(f.driverName);
    case 'DUTY_CANCEL':
      return str(b.driverName);
    case 'ROTATION_MANUAL_SET':
      return `${str(b.driverName) || '—'} → ${str(f.driverName)}`;
    case 'ROTATION_REORDER':
      return `${order(b.order)}  ⇒  ${order(f.order)}`;
    case 'LEAVE_CREATE':
      return `${str(f.driverName)} — ${LEAVE_TR[str(f.type)] ?? ''} ${str(f.startDate)} / ${str(f.endDate)}`;
    case 'LEAVE_CANCEL':
      return `${str(b.driverName)} — ${LEAVE_TR[str(b.type)] ?? ''} ${str(b.startDate)} / ${str(b.endDate)}`;
    case 'DRIVER_CREATE':
    case 'DRIVER_UPDATE':
    case 'DRIVER_ACTIVATE':
    case 'DRIVER_DEACTIVATE':
    case 'USER_UPDATE':
    case 'USER_PASSWORD_RESET':
      return b.fullName && b.fullName !== f.fullName ? `${str(b.fullName)} → ${str(f.fullName)}` : str(f.fullName);
    case 'USER_CREATE':
      return `${str(f.fullName)} (${str(f.username)})`;
    default:
      return '';
  }
}

function AuditTab() {
  const [page, setPage] = useState(1);
  const audit = useAudit(page, true);
  return (
    <Card>
      {audit.isLoading ? (
        <Loading />
      ) : audit.error ? (
        <div className="p-4">
          <ErrorBox error={audit.error} />
        </div>
      ) : audit.data!.items.length === 0 ? (
        <Empty>Henüz işlem kaydı yok.</Empty>
      ) : (
        <>
          <Table>
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Ne zaman</th>
                <th className="th">Kim</th>
                <th className="th">Ne yaptı</th>
                <th className="th">Ayrıntı</th>
                <th className="th">Neden</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audit.data!.items.map((a) => (
                <tr key={a.id}>
                  <td className="td whitespace-nowrap">{formatDateTime(a.createdAt)}</td>
                  <td className="td whitespace-nowrap">{a.user?.fullName ?? '—'}</td>
                  <td className="td whitespace-nowrap font-medium text-slate-900">{AUDIT_LABEL[a.action] ?? a.action}</td>
                  <td className="td">{auditDetail(a)}</td>
                  <td className="td max-w-56">{a.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager page={page} pageSize={30} total={audit.data!.total} onPage={setPage} />
        </>
      )}
    </Card>
  );
}
