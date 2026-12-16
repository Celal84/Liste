import { useStateData } from '../hooks/queries';
import type { DutyStatus } from '../domain/model';
import { Field } from './ui';

export interface FilterValue {
  from: string;
  to: string;
  driverId?: number;
  status?: DutyStatus;
}

/** Geçmiş ve Raporlar ekranlarının ortak filtresi: tarih aralığı, şoför, durum. */
export function Filters({ value, onChange }: { value: FilterValue; onChange: (v: FilterValue) => void }) {
  const state = useStateData();
  return (
    <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
      <Field label="Başlangıç">
        <input className="input" type="date" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} />
      </Field>
      <Field label="Bitiş">
        <input className="input" type="date" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} />
      </Field>
      <Field label="Şoför">
        <select className="input" value={value.driverId ?? ''} onChange={(e) => onChange({ ...value, driverId: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">Tümü</option>
          {(state.data?.drivers ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.fullName}
              {d.active ? '' : ' (pasif)'}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Durum">
        <select className="input" value={value.status ?? ''} onChange={(e) => onChange({ ...value, status: (e.target.value || undefined) as DutyStatus | undefined })}>
          <option value="">Tümü</option>
          <option value="COMPLETED">Tamamlandı</option>
          <option value="CANCELLED">İptal</option>
        </select>
      </Field>
    </div>
  );
}
