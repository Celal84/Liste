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
} from "../components/ui";
import { useIsAdmin } from "../data/session";
import type { Driver } from "../domain/model";
import {
  useCreateDriver,
  useDrivers,
  useReorderDrivers,
  useUpdateDriver,
  type DriverInput,
} from "../hooks/queries";

export function DriversPage() {
  const isAdmin = useIsAdmin();
  const drivers = useDrivers();
  const [editing, setEditing] = useState<Driver | "new" | null>(null);
  // Sıralama modu: ↑↓ düğmeleri yalnızca bu modda görünür. draft: kaydedilmemiş sıra.
  const [ordering, setOrdering] = useState(false);
  const [draft, setDraft] = useState<number[] | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  if (drivers.error) return <ErrorBox error={drivers.error} />;
  if (!drivers.data) return <Loading />;

  const byId = new Map(drivers.data.map((d) => [d.id, d]));
  const list = draft
    ? draft.map((id) => byId.get(id)).filter((d): d is Driver => !!d)
    : drivers.data;

  const move = (index: number, delta: number) => {
    const ids = list.map((d) => d.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setDraft(ids);
  };
  const stopOrdering = () => {
    setOrdering(false);
    setDraft(null);
  };

  return (
    <div>
      <PageHeader
        title="Şoförler"
        description="Şoförler silinmez; pasif şoför sıradan çıkar, kayıtları korunur."
        actions={
          isAdmin &&
          !ordering && (
            <>
              {list.length > 1 && (
                <Button variant="secondary" onClick={() => setOrdering(true)}>
                  Sırayı Düzenle
                </Button>
              )}
              <Button onClick={() => setEditing("new")}>Şoför Ekle</Button>
            </>
          )
        }
      />

      {ordering && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-100 bg-brand-50 px-4 py-2.5 text-sm text-brand-900">
          <span>Okları kullanarak sırayı değiştirin, ardından kaydedin.</span>
          <span className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={stopOrdering}>
              Vazgeç
            </Button>
            <Button
              size="sm"
              disabled={!draft}
              onClick={() => setSavingOrder(true)}
            >
              Sıralamayı Kaydet
            </Button>
          </span>
        </div>
      )}

      <Card>
        {list.length === 0 ? (
          <Empty>Henüz şoför eklenmemiş.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((d, i) => {
              return (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`break-words font-medium ${d.active ? "text-slate-900" : "text-slate-400"}`}
                    >
                      {d.fullName}
                    </div>
                  </div>
                  {!d.active && <Badge tone="slate">Pasif</Badge>}
                  {isAdmin &&
                    (ordering ? (
                      <span className="flex gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`${d.fullName} yukarı`}
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                        >
                          ↑
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`${d.fullName} aşağı`}
                          disabled={i === list.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          ↓
                        </Button>
                      </span>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditing(d)}
                      >
                        Düzenle
                      </Button>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {editing && (
        <DriverModal
          driver={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      {savingOrder && draft && (
        <ReorderModal
          driverIds={draft}
          onClose={() => setSavingOrder(false)}
          onDone={() => {
            setSavingOrder(false);
            stopOrdering();
          }}
        />
      )}
    </div>
  );
}

function DriverModal({
  driver,
  onClose,
}: {
  driver: Driver | null;
  onClose: () => void;
}) {
  const create = useCreateDriver();
  const update = useUpdateDriver();
  const [form, setForm] = useState<DriverInput>({
    fullName: driver?.fullName ?? "",
  });
  const mutation = driver ? update : create;
  const set = (k: keyof DriverInput) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const [active, setActive] = useState(driver?.active ?? true);
  const submit = () => {
    if (driver)
      update.mutate(
        {
          id: driver.id,
          ...form,
          ...(active !== driver.active ? { active } : {}),
        },
        { onSuccess: onClose },
      );
    else create.mutate(form, { onSuccess: onClose });
  };

  return (
    <Modal
      title={driver ? "Şoförü Düzenle" : "Şoför Ekle"}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            onClick={submit}
            disabled={mutation.isPending || form.fullName.trim().length < 2}
          >
            Kaydet
          </Button>
        </>
      }
    >
      {!driver && (
        <p className="text-sm text-slate-600">
          Yeni şoför sıranın sonuna eklenir.
        </p>
      )}
      <Field label="Ad soyad">
        <input
          className="input"
          value={form.fullName}
          onChange={set("fullName")}
          maxLength={100}
          autoFocus
        />
      </Field>
      {driver && (
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-medium text-slate-900">Sırada (aktif)</span>
            <span className="block text-xs text-slate-500">
              İşareti kaldırırsanız şoför sıradan çıkar; geçmiş kayıtları
              korunur ve sonra eski yerine geri alınabilir.
            </span>
          </span>
        </label>
      )}
      <ErrorBox error={mutation.error} />
    </Modal>
  );
}

function ReorderModal({
  driverIds,
  onClose,
  onDone,
}: {
  driverIds: number[];
  onClose: () => void;
  onDone: () => void;
}) {
  const reorder = useReorderDrivers();
  const [reason, setReason] = useState("");
  return (
    <Modal
      title="Sıralamayı Kaydet"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            disabled={reason.trim().length < 3 || reorder.isPending}
            onClick={() =>
              reorder.mutate(
                { driverIds, reason: reason.trim() },
                { onSuccess: onDone },
              )
            }
          >
            Kaydet
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        Sıralama değişikliği manuel müdahaledir ve işlem kayıtlarına yazılır.
      </p>
      <Field label="Neden (zorunlu)">
        <textarea
          className="input"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          autoFocus
        />
      </Field>
      <ErrorBox error={reorder.error} />
    </Modal>
  );
}
