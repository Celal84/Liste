import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageHeader,
  Table,
} from "../components/ui";
import { useIsAdmin } from "../data/session";
import { LEAVE_LABEL } from "../domain/labels";
import type { Leave, LeaveType } from "../domain/model";
import {
  useCancelLeave,
  useCreateLeave,
  useDriverMap,
  useDrivers,
  useLeaves,
  useToday,
} from "../hooks/queries";
import { formatDate } from "../lib/time";

function phase(
  l: Leave,
  today: string,
): { label: string; tone: "green" | "amber" | "red" | "slate" | "blue" } {
  if (l.status === "CANCELLED") return { label: "İptal edildi", tone: "red" };
  if (l.endDate < today) return { label: "Bitti", tone: "slate" };
  if (l.startDate > today) return { label: "Planlandı", tone: "blue" };
  return { label: "Devam ediyor", tone: "amber" };
}

export function LeavesPage() {
  const isAdmin = useIsAdmin();
  const leaves = useLeaves();
  const cancel = useCancelLeave();
  const [adding, setAdding] = useState(false);
  const [cancelling, setCancelling] = useState<Leave | null>(null);
  const today = useToday();
  const drivers = useDriverMap();
  const nameOf = (l: Leave) => drivers.get(l.driverId)?.fullName ?? "—";

  return (
    <div>
      <PageHeader
        title="İzinler"
        description="İzinli veya raporlu şoför bu tarihlerde sıradan çıkar; süre bitince kendi yerine döner."
        actions={
          isAdmin && (
            <Button onClick={() => setAdding(true)}>İzin / Rapor Ekle</Button>
          )
        }
      />
      <Card>
        {leaves.error ? (
          <div className="p-4">
            <ErrorBox error={leaves.error} />
          </div>
        ) : !leaves.data ? (
          <Loading />
        ) : leaves.data.length === 0 ? (
          <Empty>Kayıtlı izin veya rapor yok.</Empty>
        ) : (
          <Table>
            <thead className="bg-slate-50">
              <tr>
                <th className="th">Şoför</th>
                <th className="th">Tür</th>
                <th className="th">Tarihler (dahil)</th>
                <th className="th">Durum</th>
                <th className="th">Giren</th>
                {isAdmin && <th className="th" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leaves.data!.map((l) => {
                const p = phase(l, today);
                return (
                  <tr
                    key={l.id}
                    className={l.status === "CANCELLED" ? "text-slate-400" : ""}
                  >
                    <td className="td whitespace-nowrap font-medium text-slate-900">
                      {nameOf(l)}
                    </td>
                    <td className="td">{LEAVE_LABEL[l.type]}</td>
                    <td className="td whitespace-nowrap">
                      {formatDate(l.startDate)} – {formatDate(l.endDate)}
                    </td>
                    <td className="td">
                      <Badge tone={p.tone}>{p.label}</Badge>
                    </td>
                    <td className="td whitespace-nowrap">
                      {l.createdBy.fullName}
                    </td>
                    {isAdmin && (
                      <td className="td text-right">
                        {l.status === "ACTIVE" && l.endDate >= today && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCancelling(l)}
                          >
                            İptal Et
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {adding && <LeaveModal today={today} onClose={() => setAdding(false)} />}
      {cancelling && (
        <Modal
          title="İzni İptal Et"
          onClose={() => setCancelling(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCancelling(null)}>
                Vazgeç
              </Button>
              <Button
                variant="danger"
                disabled={cancel.isPending}
                onClick={() =>
                  cancel.mutate(cancelling.id, {
                    onSuccess: () => setCancelling(null),
                  })
                }
              >
                İzni İptal Et
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600">
            <strong className="text-slate-900">{nameOf(cancelling)}</strong>{" "}
            için {formatDate(cancelling.startDate)} –{" "}
            {formatDate(cancelling.endDate)} tarihli{" "}
            {LEAVE_LABEL[cancelling.type].toLocaleLowerCase("tr")} kaydı iptal
            edilecek ve şoför sıradaki yerine dönecek.
          </p>
          <ErrorBox error={cancel.error} />
        </Modal>
      )}
    </div>
  );
}

function LeaveModal({
  today,
  onClose,
}: {
  today: string;
  onClose: () => void;
}) {
  const drivers = useDrivers();
  const create = useCreateLeave();
  const active = (drivers.data ?? []).filter((d) => d.active);
  const [driverId, setDriverId] = useState<number | "">("");
  const [type, setType] = useState<LeaveType>("LEAVE");
  const [startDate, setStart] = useState(today);
  const [endDate, setEnd] = useState(today);
  const rangeOk = startDate !== "" && endDate !== "" && startDate <= endDate;
  const valid = driverId !== "" && rangeOk;

  return (
    <Modal
      title="İzin / Rapor Ekle"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            disabled={!valid || create.isPending}
            onClick={() =>
              valid &&
              create.mutate(
                { driverId, type, startDate, endDate },
                { onSuccess: onClose },
              )
            }
          >
            Kaydet
          </Button>
        </>
      }
    >
      <Field label="Şoför">
        <select
          className="input"
          value={driverId}
          onChange={(e) =>
            setDriverId(e.target.value ? Number(e.target.value) : "")
          }
        >
          <option value="">Seçin…</option>
          {active.map((d) => (
            <option key={d.id} value={d.id}>
              {d.fullName}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tür">
        <select
          className="input"
          value={type}
          onChange={(e) => setType(e.target.value as LeaveType)}
        >
          <option value="LEAVE">İzinli</option>
          <option value="SICK">Raporlu</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Başlangıç">
          <input
            className="input"
            type="date"
            value={startDate}
            onChange={(e) => {
              setStart(e.target.value);
              if (e.target.value > endDate) setEnd(e.target.value);
            }}
          />
        </Field>
        <Field label="Bitiş (dahil)">
          <input
            className="input"
            type="date"
            value={endDate}
            min={startDate}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>
      {!rangeOk && (
        <p className="text-sm text-red-600">
          Bitiş tarihi başlangıçtan önce olamaz.
        </p>
      )}
      <ErrorBox error={create.error} />
    </Modal>
  );
}
