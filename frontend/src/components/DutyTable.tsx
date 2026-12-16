import type { ReactNode } from 'react';
import { DUTY_STATUS_LABEL, formatDateTime } from '../lib/format';
import type { Duty } from '../lib/types';
import { Badge, Table } from './ui';

export function DutyTable({ duties, action }: { duties: Duty[]; action?: (d: Duty) => ReactNode }) {
  return (
    <Table>
      <thead className="bg-slate-50">
        <tr>
          <th className="th">Tarih-Saat</th>
          <th className="th">Şoför</th>
          <th className="th">Durum</th>
          <th className="th">Görevi Veren</th>
          <th className="th">Not</th>
          {action && <th className="th" />}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {duties.map((d) => (
          <tr key={d.id} className={d.status === 'CANCELLED' ? 'bg-red-50/40' : ''}>
            <td className="td whitespace-nowrap">{formatDateTime(d.assignedAt)}</td>
            <td className="td whitespace-nowrap font-medium text-slate-900">
              {d.driver.fullName}
              {d.driver.code && <span className="ml-1 font-normal text-slate-400">({d.driver.code})</span>}
            </td>
            <td className="td">
              <Badge tone={d.status === 'CANCELLED' ? 'red' : 'green'}>{DUTY_STATUS_LABEL[d.status]}</Badge>
            </td>
            <td className="td whitespace-nowrap">{d.assignedByName ?? d.assignedByUser.fullName}</td>
            <td className="td max-w-64">
              {d.note ?? (d.status === 'CANCELLED' ? '' : '—')}
              {d.status === 'CANCELLED' && (
                <div className="text-xs text-red-700">
                  İptal: {d.cancelledReason}
                  {d.cancelledByUser && ` — ${d.cancelledByUser.fullName}`}
                  {d.cancelledAt && `, ${formatDateTime(d.cancelledAt)}`}
                </div>
              )}
            </td>
            {action && <td className="td text-right">{action(d)}</td>}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
