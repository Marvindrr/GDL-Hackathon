import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Download,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { obtenerEstadisticas, generarReporte, descargarReporte, type Analytics } from "../services/estadisticas-reportes.service";

export function AnalyticsView() {
  const [period, setPeriod] = useState("30");
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError("");
    obtenerEstadisticas(period, controller.signal).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [period, revision]);
  const exportAnalysis = async () => {
    if (!data) return;
    setExporting(true); setError("");
    try { const report = await generarReporte("Resumen ejecutivo", data.desde, data.hasta); await descargarReporte(report.id); }
    catch (e) { setError(e instanceof Error ? e.message : "Error al exportar"); }
    finally { setExporting(false); }
  };
  const incidentData = data?.incidentData ?? [];
  const riskData = data?.riskData ?? [];
  const zones = data?.zones ?? [];
  const show = (n: number | null | undefined, suffix = "") => n == null ? "Sin datos" : `${n.toLocaleString("es-MX")}${suffix}`;
  const metrics = [
    {label: "EVENTOS REGISTRADOS", value: show(data?.total), detail: "Incluye detecciones; no implica delitos confirmados", change: show(data?.cambio_pct, "%"), positive: (data?.cambio_pct ?? 0) <= 0, icon: AlertTriangle, iconClass: "text-indigo-300 bg-indigo-500/10"},
    {label: "ATENCIÓN DE ALERTAS", value: show(data?.respuesta_min, " min"), detail: "Promedio de alertas con fecha de atención", change: "", positive: true, icon: Clock3, iconClass: "text-cyan-300 bg-cyan-500/10"},
    {label: "RIESGO BASE PROMEDIO", value: show(data?.riesgo_base_promedio, " /100"), detail: "Todas las zonas; independiente del periodo", change: "", positive: true, icon: TrendingUp, iconClass: "text-purple-300 bg-purple-500/10"},
    {label: "EVENTOS CERRADOS / RESUELTOS", value: show(data?.resolucion_pct, "%"), detail: `${data?.resueltos ?? 0} de ${data?.total ?? 0} eventos del periodo`, change: "", positive: true, icon: CheckCircle2, iconClass: "text-emerald-300 bg-emerald-500/10"},
  ];

  return (
    <div className="flex-1 overflow-y-auto p-8">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-[0.18em] text-cyan-300">
              <span className="h-px w-5 bg-cyan-300" />
              ANÁLISIS DE REGISTROS
            </p>
            <h3 className="text-3xl font-bold tracking-tight">Inteligencia operativa</h3>
            <p className="mt-2 text-sm text-slate-400">
              Eventos almacenados en PostgreSQL; no equivalen a delitos confirmados.
            </p>
          </div>
          <div className="flex gap-3">
            <select
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm text-slate-200 outline-none focus:border-cyan-400"
            >
              <option value="7">Últimos 7 días</option>
              <option value="30">Últimos 30 días</option>
              <option value="90">Últimos 90 días</option>
            </select>
            <button
              onClick={exportAnalysis} disabled={!data || exporting}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold shadow-lg shadow-indigo-950/30 transition hover:bg-indigo-500"
            >
              <Download className="h-4 w-4" />
              {exporting ? "Exportando..." : "Exportar análisis"}
            </button>
          </div>
        </div>

        {error && <div role="alert" className="text-rose-400">{error} <button onClick={() => setRevision(n => n + 1)}>Reintentar</button></div>}
        {!data && !error && <p className="text-slate-400">Cargando estadísticas...</p>}
        {data && <><p className="text-xs text-slate-400">Periodo: {data.desde} a {data.hasta} · <button onClick={() => setRevision(n => n+1)}>Actualizar</button></p>
        <div className="grid grid-cols-4 gap-4 max-xl:grid-cols-2">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            const ChangeIcon = metric.positive ? ArrowDownRight : ArrowUpRight;
            return (
              <article key={metric.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-500">{metric.label}</span>
                  <span className={`grid h-8 w-8 place-items-center rounded-lg ${metric.iconClass}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3">
                  <strong className="text-2xl tracking-tight">{metric.value}</strong>
                  {metric.change && <span className={`flex items-center text-xs font-semibold ${metric.positive ? "text-emerald-400" : "text-rose-400"}`}>
                    <ChangeIcon className="mr-1 h-3.5 w-3.5" />
                    {metric.change}
                  </span>}
                </div>
                <p className="mt-2 text-xs text-slate-500">{metric.detail}</p>
              </article>
            );
          })}
        </div>

        <div className="grid grid-cols-[minmax(0,2fr)_minmax(280px,0.8fr)] gap-5 max-lg:grid-cols-1">
          <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
            <div className="flex items-start justify-between">
              <div>
                <h4 className="font-semibold">Eventos por periodo</h4>
                <p className="mt-1 text-xs text-slate-500">Eventos por fecha de registro y estado actual</p>
              </div>
              <div className="flex gap-4 text-xs text-slate-400">
                <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-indigo-500" /> Registrados</span>
                <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-cyan-400" /> Resueltos</span>
              </div>
            </div>
            <div className="mt-5 h-[285px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={incidentData}>
                  <defs>
                    <linearGradient id="incidentArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.38} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(148,163,184,.10)" vertical={false} />
                  <XAxis dataKey="day" stroke="#64748b" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis stroke="#64748b" tickLine={false} axisLine={false} fontSize={11} />
                  <Tooltip
                    contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 10, fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="registrados" stroke="#6366f1" strokeWidth={2.5} fill="url(#incidentArea)" />
                  <Area type="monotone" dataKey="resueltos" stroke="#22d3ee" strokeWidth={2} fill="transparent" strokeDasharray="5 5" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/10 text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </span>
              <p>Comparación con el periodo anterior: {data.cambio_pct === null ? "sin base de comparación" : `${data.cambio_pct}%`}.</p>
            </div>
          </article>

          <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
            <h4 className="font-semibold">Distribución de severidad</h4>
            <p className="mt-1 text-xs text-slate-500">Por nivel de severidad</p>
            <div className="relative mx-auto h-[210px] max-w-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={riskData} dataKey="value" innerRadius={58} outerRadius={82} paddingAngle={2}>
                    {riskData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                <strong className="text-2xl">{data.total}</strong>
                <span className="text-[10px] tracking-widest text-slate-500">TOTAL</span>
              </div>
            </div>
            <div className="space-y-3 border-t border-slate-800 pt-4">
              {riskData.length === 0 && <p className="text-xs text-slate-500">Sin eventos en este periodo.</p>}
              {riskData.map((item) => (
                <div key={item.name} className="grid grid-cols-[10px_1fr_auto] items-center gap-2 text-xs">
                  <i className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-slate-400">{item.name}</span>
                  <strong>{data.total ? Math.round((item.value / data.total) * 100) : 0}% <small className="ml-2 font-normal text-slate-600">{item.value}</small></strong>
                </div>
              ))}
            </div>
          </article>
        </div>

        <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-6">
          <div>
            <h4 className="font-semibold">Zonas con mayor actividad</h4>
            <p className="mt-1 text-xs text-slate-500">Eventos asociados a zonas durante el periodo seleccionado</p>
          </div>
          <div className="mt-5 space-y-4">
            {zones.length === 0 && <p className="text-slate-500 text-sm">Sin eventos asociados a zonas en este periodo.</p>}
            {zones.map((zone, index) => (
              <div key={zone.id} className="grid grid-cols-[190px_1fr_40px] items-center gap-4 text-xs">
                <span className="text-slate-300"><b className="mr-4 font-mono text-slate-600">0{index + 1}</b>{zone.name}</span>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-purple-500 to-cyan-400" style={{ width: zone.width }} />
                </div>
                <strong>{zone.value}</strong>
                
              </div>
            ))}
          </div>
        </article></>}
      </div>
    </div>
  );
}
