import { useState } from 'react';
import { DutyTable } from '../components/DutyTable';
import { Filters, type FilterValue } from '../components/Filters';
import { Button, Card, Empty, ErrorBox, Loading, PageHeader, Table } from '../components/ui';
import { useReport } from '../hooks/queries';
import { api } from '../lib/api';
import { addDays, formatDateTime, todayIstanbul } from '../lib/format';

export function ReportsPage() {
  const today = todayIstanbul();
  const [filter, setFilter] = useState<FilterValue>({ from: addDays(today, -29), to: today });
  const valid = filter.from !== '' && filter.to !== '' && filter.from <= filter.to;
  const report = useReport(valid ? filter : { from: addDays(today, -29), to: today });
  const [downloading, setDownloading] = useState<'csv' | 'pdf' | null>(null);
  const [downloadError, setDownloadError] = useState<unknown>(null);

  async function download(kind: 'csv' | 'pdf') {
    setDownloading(kind);
    setDownloadError(null);
    try {
      await api.download(`/reports/export.${kind}`, { ...filter }, `gorev-raporu.${kind}`);
    } catch (e) {
      setDownloadError(e);
    } finally {
      setDownloading(null);
    }
  }

  const data = report.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Raporlar"
        actions={
          <>
            <Button variant="secondary" disabled={!valid || downloading !== null} onClick={() => download('csv')}>
              {downloading === 'csv' ? 'Hazırlanıyor…' : 'CSV İndir'}
            </Button>
            <Button disabled={!valid || downloading !== null} onClick={() => download('pdf')}>
              {downloading === 'pdf' ? 'Hazırlanıyor…' : 'PDF İndir'}
            </Button>
          </>
        }
      />
      <Card>
        <Filters value={filter} onChange={setFilter} />
        {!valid && <p className="px-4 pb-3 text-sm text-red-600">Geçerli bir tarih aralığı seçin.</p>}
      </Card>
      <ErrorBox error={downloadError ?? report.error} />

      {report.isLoading || !data ? (
        !report.error && <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Toplam görev" value={data.totals.completed} />
            <Stat label="İptal edilen" value={data.totals.cancelled} />
            <Stat label="İzinli gün" value={data.totals.leaveDays} />
            <Stat label="Raporlu gün" value={data.totals.sickDays} />
          </div>

          <Card>
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Şoför Bazında Özet</h2>
            {data.drivers.length === 0 ? (
              <Empty>Şoför yok.</Empty>
            ) : (
              <Table>
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Şoför</th>
                    <th className="th text-right">Görev</th>
                    <th className="th text-right">İptal</th>
                    <th className="th text-right">İzinli gün</th>
                    <th className="th text-right">Raporlu gün</th>
                    <th className="th">Son görev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.drivers.map((d) => (
                    <tr key={d.driverId}>
                      <td className="td whitespace-nowrap font-medium text-slate-900">
                        {d.fullName}
                        {!d.active && <span className="ml-1 font-normal text-slate-400">(pasif)</span>}
                      </td>
                      <td className="td text-right tabular-nums">{d.completed}</td>
                      <td className="td text-right tabular-nums">{d.cancelled}</td>
                      <td className="td text-right tabular-nums">{d.leaveDays}</td>
                      <td className="td text-right tabular-nums">{d.sickDays}</td>
                      <td className="td whitespace-nowrap">{d.lastDutyAt ? formatDateTime(d.lastDutyAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">Görev Kayıtları ({data.rows.length})</h2>
            {data.rows.length === 0 ? <Empty>Bu ölçütlere uyan görev kaydı yok.</Empty> : <DutyTable duties={data.rows} />}
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="px-4 py-3">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
    </Card>
  );
}
