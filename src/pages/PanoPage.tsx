import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Card, Empty, Loading } from "../components/ui";
import { fetchPano } from "../data/pano";
import { panoRotation, type Pano } from "../domain/pano";
import { addDays, formatDate, formatDateTime, istanbulDate } from "../lib/time";

const POLL_MS = 15_000;

/** Giriş gerektirmeyen, yalnızca okunur şoför panosu. */
/** Uzun isimler kelime ortasından bölünmesin: en uzun kelimeye göre yazı boyutu. */
export function nameSize(name: string): string {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return longest > 13 ? 'text-2xl sm:text-3xl' : longest > 10 ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl';
}

export function PanoPage() {
  const [pano, setPano] = useState<Pano | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [today, setToday] = useState(() => istanbulDate(new Date()));
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let etag: string | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetchPano(etag);
          if (res.changed) {
            etag = res.etag;
            setPano(res.pano);
          }
          setError(null);
          setCheckedAt(new Date());
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
        setToday(istanbulDate(new Date()));
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void tick();
      }
    };
    refreshRef.current = async () => {
      clearTimeout(timer);
      etag = null;
      await tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <div className="min-h-full bg-slate-100">
      <header className="bg-brand-800 text-white">
        <div className="mx-auto max-w-md space-y-2 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="font-semibold">Şoför Sıra Panosu</div>
            <Link
              to="/"
              className="whitespace-nowrap rounded-lg border border-white/30 px-2.5 py-1 text-xs font-medium hover:bg-white/10"
            >
              Yönetici girişi
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-brand-100">
              {checkedAt ? (
                <>
                  Son yenileme:{" "}
                  <span className="whitespace-nowrap">{formatDateTime(checkedAt)}</span>
                </>
              ) : (
                "Yükleniyor…"
              )}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await refreshRef.current();
                setBusy(false);
              }}
              className="inline-flex min-w-[7.5rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-semibold text-brand-800 shadow-sm hover:bg-brand-50 disabled:opacity-60"
            >
              {busy ? "Yenileniyor…" : "↻ Yenile"}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-md space-y-5 px-4 py-5">
        {error && (!checkedAt || Date.now() - checkedAt.getTime() > 45_000) && (
          <div
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            {error} Ekrandaki bilgiler eski olabilir.
          </div>
        )}
        {pano === undefined ? (
          <Loading />
        ) : pano === null ? (
          <Card>
            <Empty>Pano henüz hazır değil.</Empty>
          </Card>
        ) : (
          <PanoBody pano={pano} today={today} />
        )}
      </main>
    </div>
  );
}

function PanoBody({ pano, today }: { pano: Pano; today: string }) {
  const { current, queue } = panoRotation(pano, today);
  const next = queue.find((q) => q.status === "ELIGIBLE" && !q.isCurrent);
  return (
    <>
      <Card className="overflow-hidden">
        <div className="bg-gradient-to-br from-brand-700 to-brand-900 px-5 py-8 text-center text-white sm:py-10">
          <div className="text-sm font-medium uppercase tracking-widest text-brand-200">
            Sıradaki Şoför
          </div>
          {current ? (
            <>
              <div
                className={`mt-2 font-bold leading-tight [overflow-wrap:anywhere] ${nameSize(current.driver.fullName)}`}
                data-testid="pano-current"
              >
                {current.driver.fullName}
              </div>
              {next && (
                <div className="mt-4 text-sm text-brand-100">
                  Ondan sonra: {next.driver.fullName}
                </div>
              )}
            </>
          ) : (
            <div className="mt-3 text-2xl font-semibold">Uygun şoför yok</div>
          )}
        </div>
      </Card>

      <Card>
        <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Sıra Listesi
        </h2>
        {queue.length === 0 ? (
          <Empty>Listede şoför yok.</Empty>
        ) : (
          <ol className="divide-y divide-slate-100">
            {queue.map((q, i) => (
              <li
                key={q.driver.id}
                className={`flex items-center gap-3 px-4 py-3 ${q.isCurrent ? "bg-brand-50" : ""}`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                    q.isCurrent
                      ? "bg-brand-700 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div
                    className={`break-words font-medium ${q.status === "ELIGIBLE" ? "text-slate-900" : "text-slate-400"}`}
                  >
                    {q.driver.fullName}
                  </div>
                  {q.leave && (
                    <div className="text-xs text-slate-500">
                      Dönüş: {formatDate(addDays(q.leave.endDate, 1))}
                    </div>
                  )}
                </div>
                {q.isCurrent ? (
                  <Badge tone="blue">Sıradaki</Badge>
                ) : q.status === "ON_LEAVE" ? (
                  <Badge tone="amber">İzinde</Badge>
                ) : (
                  <Badge tone="green">Sırada</Badge>
                )}
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card>
        <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Son Görevler
        </h2>
        {pano.sonGorevler.length === 0 ? (
          <Empty>Henüz görev kaydı yok.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pano.sonGorevler.map((g, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span className="font-medium text-slate-900">{g.ad}</span>
                <span className="text-slate-500">
                  {formatDateTime(g.zaman)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-center text-xs text-slate-500">
        Bu sayfa kendiliğinden yenilenir.
      </p>
    </>
  );
}
