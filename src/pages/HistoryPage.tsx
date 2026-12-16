import { useMemo, useState } from "react";
import { DutyTable } from "../components/DutyTable";
import { Filters, type FilterValue } from "../components/Filters";
import { ReportsPage } from "./ReportsPage";
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageHeader,
  Pager,
  Table,
} from "../components/ui";
import { useIsAdmin } from "../data/session";
import { AUDIT_LABEL } from "../domain/labels";
import type { AuditEntry, Duty } from "../domain/model";
import { filterDuties } from "../domain/views";
import {
  useAudit,
  useCancelDuty,
  useDriverMap,
  useDuties,
  useCompleteDuty,
} from "../hooks/queries";
import { formatDateTime } from "../lib/time";

const PAGE = 25;

export function HistoryPage() {
  const isAdmin = useIsAdmin();
  const [tab, setTab] = useState<"duties" | "report" | "audit">(() =>
    location.hash.includes("rapor") ? "report" : "duties",
  );

  return (
    <div>
      <PageHeader
        title="Geçmiş"
        description="Görev kayıtları silinemez; yanlış kayıt yalnızca iptal olarak işaretlenir."
      />
      {
        <div className="mb-3 inline-flex rounded-lg border border-slate-200 bg-white p-1 text-sm">
          {(
            [
              ["duties", "Görevler"],
              ["report", "Rapor"],
              ...(isAdmin ? ([["audit", "İşlem Kayıtları"]] as const) : []),
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-md px-3 py-1.5 font-medium ${tab === key ? "bg-brand-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      }
      {tab === "report" ? (
        <ReportsPage embedded />
      ) : tab === "audit" && isAdmin ? (
        <AuditTab />
      ) : (
        <DutiesTab isAdmin={isAdmin} />
      )}
    </div>
  );
}

function DutiesTab({ isAdmin }: { isAdmin: boolean }) {
  const [filter, setFilter] = useState<FilterValue>({ from: "", to: "" });
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<Duty | null>(null);
  const duties = useDuties();
  const drivers = useDriverMap();
  const filtered = useMemo(
    () =>
      filterDuties(duties.data ?? [], {
        ...filter,
        from: filter.from || undefined,
        to: filter.to || undefined,
      }),
    [duties.data, filter],
  );
  const pageItems = filtered.slice((page - 1) * PAGE, page * PAGE);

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
        {duties.error ? (
          <div className="p-4">
            <ErrorBox error={duties.error} />
          </div>
        ) : !duties.data ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty>Bu ölçütlere uyan görev kaydı yok.</Empty>
        ) : (
          <>
            <DutyTable
              duties={pageItems}
              drivers={drivers}
              action={
                isAdmin
                  ? (d) =>
                      d.status !== "CANCELLED" && (
                        <span className="inline-flex gap-1">
                          {d.status === "ACTIVE" && (
                            <CompleteDutyButton duty={d} />
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCancelling(d)}
                          >
                            İptal Et
                          </Button>
                        </span>
                      )
                  : undefined
              }
            />
            <Pager
              page={page}
              pageSize={PAGE}
              total={filtered.length}
              onPage={setPage}
            />
          </>
        )}
      </div>
      {cancelling && (
        <CancelDutyModal
          duty={cancelling}
          onClose={() => setCancelling(null)}
        />
      )}
    </Card>
  );
}

function CompleteDutyButton({ duty }: { duty: Duty }) {
  const complete = useCompleteDuty();
  return (
    <Button
      size="sm"
      disabled={complete.isPending}
      onClick={() =>
        complete.mutate({ id: duty.id, assignedAt: duty.assignedAt })
      }
    >
      {complete.isPending ? "Kaydediliyor…" : "Döndü ✓"}
    </Button>
  );
}

function CancelDutyModal({
  duty,
  onClose,
}: {
  duty: Duty;
  onClose: () => void;
}) {
  const cancel = useCancelDuty();
  const [reason, setReason] = useState("");
  return (
    <Modal
      title="Görevi İptal Et"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            variant="danger"
            disabled={reason.trim().length < 3 || cancel.isPending}
            onClick={() =>
              cancel.mutate(
                {
                  id: duty.id,
                  assignedAt: duty.assignedAt,
                  reason: reason.trim(),
                },
                { onSuccess: onClose },
              )
            }
          >
            {cancel.isPending ? "Kaydediliyor…" : "Görevi İptal Et"}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        <strong className="text-slate-900">{duty.driverName}</strong> —{" "}
        {formatDateTime(duty.assignedAt)} tarihli görev iptal olarak
        işaretlenecek. Kayıt silinmez ve raporlarda ayrı gösterilir.
      </p>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        İptal, sırayı geri almaz. Gerekiyorsa Ana Ekran’daki “Sırayı Değiştir”
        ile sırayı düzeltin.
      </p>
      <Field label="İptal nedeni (zorunlu)">
        <textarea
          className="input"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
      </Field>
      <ErrorBox error={cancel.error} />
    </Modal>
  );
}

const LEAVE_TR: Record<string, string> = { LEAVE: "izin", SICK: "rapor" };
const ROLE_TR: Record<string, string> = {
  ADMIN: "yönetici",
  VIEWER: "izleyici",
};
const str = (v: unknown) =>
  typeof v === "string" || typeof v === "number" ? String(v) : "";

/** İşlem kaydının okunur özeti. */
function auditDetail(a: AuditEntry): string {
  const b = a.before ?? {};
  const f = a.after ?? {};
  const order = (o: unknown) =>
    Array.isArray(o)
      ? o.map((x: { fullName?: string }) => x.fullName).join(" → ")
      : "";
  switch (a.action) {
    case "DUTY_ASSIGN":
      return str(f.driverName);
    case "DUTY_CANCEL":
      return str(b.driverName);
    case "ROTATION_MANUAL_SET":
      return `${str(b.driverName) || "—"} → ${str(f.driverName)}`;
    case "ROTATION_REORDER":
      return `${order(b.order)}  ⇒  ${order(f.order)}`;
    case "LEAVE_CREATE":
      return `${str(f.driverName)} — ${LEAVE_TR[str(f.type)] ?? ""} ${str(f.startDate)} / ${str(f.endDate)}`;
    case "LEAVE_CANCEL":
      return `${str(b.driverName)} — ${LEAVE_TR[str(b.type)] ?? ""} ${str(b.startDate)} / ${str(b.endDate)}`;
    case "DRIVER_CREATE":
    case "DRIVER_UPDATE":
    case "DRIVER_ACTIVATE":
    case "DRIVER_DEACTIVATE":
      return b.fullName && b.fullName !== f.fullName
        ? `${str(b.fullName)} → ${str(f.fullName)}`
        : str(f.fullName);
    case "USER_CREATE":
    case "USER_UPDATE":
    case "USER_REMOVE":
      return `${str(f.fullName)} (${str(f.username)}, ${ROLE_TR[str(f.role)] ?? ""})`;
    case "SETUP":
      return Array.isArray(f.drivers) && f.drivers.length
        ? `Şoförler: ${f.drivers.join(", ")}`
        : "";
    default:
      return "";
  }
}

function AuditTab() {
  const [page, setPage] = useState(1);
  const audit = useAudit(true);
  const items = (audit.data ?? []).slice((page - 1) * PAGE, page * PAGE);
  return (
    <Card>
      {audit.error ? (
        <div className="p-4">
          <ErrorBox error={audit.error} />
        </div>
      ) : !audit.data ? (
        <Loading />
      ) : audit.data.length === 0 ? (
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
              {items.map((a) => (
                <tr key={a.id}>
                  <td className="td whitespace-nowrap">
                    {formatDateTime(a.at)}
                  </td>
                  <td className="td whitespace-nowrap">
                    {a.user?.fullName ?? "—"}
                  </td>
                  <td className="td whitespace-nowrap font-medium text-slate-900">
                    {AUDIT_LABEL[a.action] ?? a.action}
                  </td>
                  <td className="td">{auditDetail(a)}</td>
                  <td className="td max-w-56">{a.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager
            page={page}
            pageSize={PAGE}
            total={audit.data.length}
            onPage={setPage}
          />
        </>
      )}
    </Card>
  );
}
