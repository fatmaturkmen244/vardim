import { useAppStore } from "../store/useAppStore";

export function RouteComparisonCard() {
  const route = useAppStore((s) => s.route);
  const routeLoading = useAppStore((s) => s.routeLoading);
  const routeError = useAppStore((s) => s.routeError);
  const showClassical = useAppStore((s) => s.showClassical);
  const showQuantum = useAppStore((s) => s.showQuantum);
  const toggleShowClassical = useAppStore((s) => s.toggleShowClassical);
  const toggleShowQuantum = useAppStore((s) => s.toggleShowQuantum);
  const refreshRoute = useAppStore((s) => s.refreshRoute);
  const selectedTargetPoiId = useAppStore((s) => s.selectedTargetPoiId);
  const setSelectedTargetPoiId = useAppStore((s) => s.setSelectedTargetPoiId);

  if (routeLoading && !route) {
    return (
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 text-sm text-slate-400 animate-pulse">
        Kuantum güvenli rota hesaplanıyor...
      </div>
    );
  }

  if (routeError) {
    return (
      <div className="rounded-2xl bg-red-950/60 border border-red-800 p-4 space-y-2">
        <div className="text-sm font-semibold text-red-200">Rota hesaplanamadı</div>
        <div className="text-xs text-red-300">{routeError}</div>
        <button
          type="button"
          onClick={() => void refreshRoute()}
          className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium cursor-pointer"
        >
          Tekrar Dene
        </button>
      </div>
    );
  }

  if (!route) return null;

  const { quantum_route: q, classical_shortest_route: c, comparison: cmp, target_safe_point: sp, solver } = route;
  const qViolations = q.blacklist_violations ?? q.risk_violations ?? 0;
  const cViolations = c.blacklist_violations ?? c.risk_violations ?? 0;

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
      {/* Hedef başlığı */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
            Önerilen Güvenli Nokta
          </div>
          <div className="text-base font-bold text-white flex items-center gap-2">
            {sp.name}
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              {sp.open_24_7 ? "7/24 Açık" : "Açık"}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {selectedTargetPoiId && (
            <button
              type="button"
              onClick={() => setSelectedTargetPoiId(null)}
              className="text-[11px] px-2 py-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              Oto. Seç
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshRoute()}
            disabled={routeLoading}
            className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
          >
            {routeLoading ? "..." : "Yenile"}
          </button>
        </div>
      </div>

      {/* Yan yana kıyas */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Kuantum Güvenli Rota */}
        <button
          type="button"
          onClick={toggleShowQuantum}
          className={`text-left rounded-xl p-3 border transition cursor-pointer ${
            showQuantum
              ? "bg-emerald-950/40 border-emerald-500/60"
              : "bg-slate-950/40 border-slate-800 opacity-55"
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-emerald-400">Kuantum Güvenli</span>
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          </div>
          <div className="text-lg font-bold text-white tabular-nums">
            {q.safety_score}
            <span className="text-xs font-normal text-slate-400"> /100</span>
          </div>
          <div className="text-xs text-slate-300 mt-1 tabular-nums">
            {Math.round(q.distance_m)} m · {q.eta_min} dk
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
            {qViolations} kara liste ihlali
          </div>
        </button>

        {/* Klasik En Kısa Yol */}
        <button
          type="button"
          onClick={toggleShowClassical}
          className={`text-left rounded-xl p-3 border transition cursor-pointer ${
            showClassical
              ? "bg-red-950/30 border-red-500/50"
              : "bg-slate-950/40 border-slate-800 opacity-55"
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-red-400">Klasik En Kısa</span>
            <span className="w-3.5 h-0 border-t-2 border-dashed border-red-500" />
          </div>
          <div className="text-lg font-bold text-white tabular-nums">
            {c.safety_score}
            <span className="text-xs font-normal text-slate-400"> /100</span>
          </div>
          <div className="text-xs text-slate-300 mt-1 tabular-nums">
            {Math.round(c.distance_m)} m · {c.eta_min} dk
          </div>
          <div
            className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md ${
              cViolations > 0
                ? "bg-red-500/20 text-red-300"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            {cViolations} kara liste ihlali
          </div>
        </button>
      </div>

      {/* Fark özeti + çözücü bilgisi */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800 text-[11px] text-slate-400">
        <span>
          Güvenlik kazancı:{" "}
          <strong className="text-emerald-400">
            {cmp.safety_gain >= 0 ? `+${cmp.safety_gain}` : cmp.safety_gain} puan
          </strong>{" "}
          (ek +{Math.round(cmp.extra_distance_m)} m / %{cmp.extra_distance_pct})
        </span>
        <span className="font-mono text-[10px] text-slate-500">
          {solver.fallback_used
            ? `yedek: ${solver.fallback_used}`
            : `${solver.name.toUpperCase()} · ${solver.num_qubits}q · ${solver.seconds}s`}
        </span>
      </div>
    </div>
  );
}
