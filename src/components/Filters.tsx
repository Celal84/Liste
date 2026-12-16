import { useStateData } from "../hooks/queries";
import type { DutyStatus } from "../domain/model";
import { Field } from "./ui";
import { addDays, istanbulDate } from "../lib/time";

export interface FilterValue {
  from: string;
  to: string;
  driverId?: number;
  status?: DutyStatus;
}

const QUICK_DAYS: [string, number][] = [
  ["Son 3 gün", 3],
  ["Son 7 gün", 7],
  ["Son 30 gün", 30],
  ["Son 3 ay", 91],
  ["Son 6 ay", 182],
  ["Son 1 yıl", 365],
];

/** Geçmiş ve Raporlar ekranlarının ortak filtresi: tarih aralığı, şoför, durum. */
export function Filters({
  value,
  onChange,
  allowAll = true,
}: {
  value: FilterValue;
  onChange: (v: FilterValue) => void;
  allowAll?: boolean;
}) {
  const state = useStateData();
  const today = istanbulDate();
  const presets: { label: string; from: string; to: string }[] = [
    { label: "Bugün", from: today, to: today },
    ...QUICK_DAYS.map(([label, days]) => ({
      label,
      from: addDays(today, -(days - 1)),
      to: today,
    })),
    ...(allowAll ? [{ label: "Tümü", from: "", to: "" }] : []),
  ];
  return (
    <div className="space-y-3 p-4">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Hızlı tarih seçimi"
      >
        {presets.map((p) => {
          const active = value.from === p.from && value.to === p.to;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ ...value, from: p.from, to: p.to })}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                active
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Başlangıç">
          <input
            className="input"
            type="date"
            value={value.from}
            max={value.to || undefined}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
          />
        </Field>
        <Field label="Bitiş">
          <input
            className="input"
            type="date"
            value={value.to}
            min={value.from || undefined}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
          />
        </Field>
        <Field label="Şoför">
          <select
            className="input"
            value={value.driverId ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                driverId: e.target.value ? Number(e.target.value) : undefined,
              })
            }
          >
            <option value="">Tümü</option>
            {(state.data?.drivers ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
                {d.active ? "" : " (pasif)"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Durum">
          <select
            className="input"
            value={value.status ?? ""}
            onChange={(e) =>
              onChange({
                ...value,
                status: (e.target.value || undefined) as DutyStatus | undefined,
              })
            }
          >
            <option value="">Tümü</option>
            <option value="ACTIVE">Görevde</option>
            <option value="COMPLETED">Tamamlandı</option>
            <option value="CANCELLED">İptal</option>
          </select>
        </Field>
      </div>
    </div>
  );
}
