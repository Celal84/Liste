import type { ReactNode } from "react";
import { DUTY_STATUS_LABEL } from "../domain/labels";
import type { Driver, Duty } from "../domain/model";
import { assignedByLabel } from "../domain/views";
import { formatDateTime } from "../lib/time";
import { Badge, Table } from "./ui";

export function DutyTable({
  duties,
  drivers,
  action,
}: {
  duties: Duty[];
  drivers: Map<number, Driver>;
  action?: (d: Duty) => ReactNode;
}) {
  return (
    <Table>
      <thead className="bg-slate-50">
        <tr>
          <th className="th">Tarih-Saat</th>
          <th className="th">Şoför</th>
          <th className="th">Durum</th>
          <th className="th">Görevi Veren</th>
          <th className="th">İptal</th>
          {action && <th className="th" />}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {duties.map((d) => {
          const driver = drivers.get(d.driverId);
          return (
            <tr
              key={d.id}
              className={d.status === "CANCELLED" ? "bg-red-50/40" : ""}
            >
              <td className="td whitespace-nowrap">
                {formatDateTime(d.assignedAt)}
              </td>
              <td className="td whitespace-nowrap font-medium text-slate-900">
                {driver?.fullName ?? d.driverName}
              </td>
              <td className="td">
                <Badge
                  tone={
                    d.status === "CANCELLED"
                      ? "red"
                      : d.status === "ACTIVE"
                        ? "blue"
                        : "green"
                  }
                >
                  {DUTY_STATUS_LABEL[d.status]}
                </Badge>
              </td>
              <td className="td whitespace-nowrap">{assignedByLabel(d)}</td>
              <td className="td max-w-64">
                {d.status !== "CANCELLED" && "—"}
                {d.status === "CANCELLED" && (
                  <div className="text-xs text-red-700">
                    İptal: {d.cancelledReason}
                    {d.cancelledBy && ` — ${d.cancelledBy.fullName}`}
                    {d.cancelledAt && `, ${formatDateTime(d.cancelledAt)}`}
                  </div>
                )}
              </td>
              {action && <td className="td text-right">{action(d)}</td>}
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
