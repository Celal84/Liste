import { useMemo, useState } from "react";
import { DutyTable } from "../components/DutyTable";
import { Filters, type FilterValue } from "../components/Filters";
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  Table,
} from "../components/ui";
import { buildReport, type Report } from "../domain/views";
import {
  useDriverMap,
  useDuties,
  useStateData,
  useToday,
} from "../hooks/queries";
import { fetchBase64, saveBlob } from "../lib/download";
import { addDays, formatDateTime } from "../lib/time";
import { reportToCsv } from "../reports/csv";

export function ReportsPage({ embedded = false }: { embedded?: boolean }) {
  const today = useToday();
  const [filter, setFilter] = useState<FilterValue>({
    from: addDays(today, -29),
    to: today,
  });
  const valid =
    filter.from !== "" && filter.to !== "" && filter.from <= filter.to;
  const state = useStateData();
  const duties = useDuties();
  const drivers = useDriverMap();
  const [downloading, setDownloading] = useState<"csv" | "pdf" | null>(null);
  const [downloadError, setDownloadError] = useState<unknown>(null);

  const report = useMemo<Report | null>(
    () =>
      valid && state.data && duties.data
        ? buildReport(
            state.data.drivers,
            duties.data,
            state.data.leaves,
            filter,
          )
        : null,
    [valid, state.data, duties.data, filter],
  );

  async function download(kind: "csv" | "pdf") {
    if (!report) return;
    setDownloading(kind);
    setDownloadError(null);
    const name = `gorev-raporu_${filter.from}_${filter.to}.${kind}`;
    try {
      if (kind === "csv") {
        saveBlob(
          new Blob([reportToCsv(report)], { type: "text/csv;charset=utf-8" }),
          name,
        );
      } else {
        // PDF modülü ve fontlar yalnızca gerektiğinde yüklenir.
        const [{ reportToPdf }, regular, bold] = await Promise.all([
          import("../reports/pdf"),
          fetchBase64("fonts/DejaVuSans.ttf"),
          fetchBase64("fonts/DejaVuSans-Bold.ttf"),
        ]);
        saveBlob(
          new Blob([reportToPdf(report, { regular, bold })], {
            type: "application/pdf",
          }),
          name,
        );
      }
    } catch (e) {
      setDownloadError(e);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={embedded ? "" : "Raporlar"}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={!report || downloading !== null}
              onClick={() => download("csv")}
            >
              {downloading === "csv" ? "Hazırlanıyor…" : "CSV İndir"}
            </Button>
            <Button
              disabled={!report || downloading !== null}
              onClick={() => download("pdf")}
            >
              {downloading === "pdf" ? "Hazırlanıyor…" : "PDF İndir"}
            </Button>
          </>
        }
      />
      <Card>
        <Filters value={filter} onChange={setFilter} allowAll={false} />
        {!valid && (
          <p className="px-4 pb-3 text-sm text-red-600">
            Geçerli bir tarih aralığı seçin.
          </p>
        )}
      </Card>
      <ErrorBox error={downloadError ?? state.error ?? duties.error} />

      {!report ? (
        valid && !state.error && !duties.error && <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Toplam görev" value={report.totals.completed} />
            <Stat label="İptal edilen" value={report.totals.cancelled} />
            <Stat label="İzinli gün" value={report.totals.leaveDays} />
            <Stat label="Raporlu gün" value={report.totals.sickDays} />
          </div>

          <Card>
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
              Şoför Bazında Özet
            </h2>
            {report.drivers.length === 0 ? (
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
                  {report.drivers.map((d) => (
                    <tr key={d.driverId}>
                      <td className="td whitespace-nowrap font-medium text-slate-900">
                        {d.fullName}
                        {!d.active && (
                          <span className="ml-1 font-normal text-slate-400">
                            (pasif)
                          </span>
                        )}
                      </td>
                      <td className="td text-right tabular-nums">
                        {d.completed}
                      </td>
                      <td className="td text-right tabular-nums">
                        {d.cancelled}
                      </td>
                      <td className="td text-right tabular-nums">
                        {d.leaveDays}
                      </td>
                      <td className="td text-right tabular-nums">
                        {d.sickDays}
                      </td>
                      <td className="td whitespace-nowrap">
                        {d.lastDutyAt ? formatDateTime(d.lastDutyAt) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card>
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
              Görev Kayıtları ({report.rows.length})
            </h2>
            {report.rows.length === 0 ? (
              <Empty>Bu ölçütlere uyan görev kaydı yok.</Empty>
            ) : (
              <DutyTable duties={report.rows} drivers={drivers} />
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="px-4 py-3">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
        {value}
      </div>
    </Card>
  );
}
