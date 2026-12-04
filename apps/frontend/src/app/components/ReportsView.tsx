import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Plus, Search, ShieldCheck } from "lucide-react";
import { obtenerReportes, generarReporte, descargarReporte, revisarReporte, historialReporte, type ReportList, type Report, type EstadoRevision, type RevisionInforme } from "../services/estadisticas-reportes.service";
import { ProgramacionReportes } from "./ProgramacionReportes";

const statusStyle: Record<string, string> = {
  "Pendiente de revisión": "bg-amber-500/10 text-amber-300",
  Aprobado: "bg-emerald-500/10 text-emerald-400",
  "Requiere correcciones": "bg-rose-500/10 text-rose-300",
};
const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
export function ReportsView() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Todos");
  const [generating, setGenerating] = useState(false);
  const [tipo, setTipo] = useState("Resumen ejecutivo");
  const [desde, setDesde] = useState(() => localDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [hasta, setHasta] = useState(() => localDate(new Date()));
  const [data, setData] = useState<ReportList | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Report | null>(null);
  const [clave, setClave] = useState("");
  const [nota, setNota] = useState("");
  const [historial, setHistorial] = useState<RevisionInforme[] | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const abrirRevision = (report: Report) => {
    setSelected(report); setClave(""); setNota(""); setHistorial(null); setReviewError("");
  };
  const operarRevision = async (estado?: EstadoRevision) => {
    if (!selected || reviewBusy || !clave.trim()) return;
    setReviewBusy(true); setReviewError("");
    try {
      if (estado) {
        const actual = await revisarReporte(selected.id, estado, nota, selected.version_revision, clave.trim());
        setSelected(actual); setNota(""); setHistorial(null); setRevision(n => n+1);
        setMessage(`Revisión del informe ${actual.id} guardada.`);
      } else {
        setHistorial((await historialReporte(selected.id, clave.trim())).historial);
      }
    } catch (e) { setReviewError(e instanceof Error ? e.message : "Error de revisión"); }
    finally { setReviewBusy(false); setClave(""); }
  };
  const reports = data?.reportes ?? [];
  const diferenciaMensual = data?.mes_anterior != null ? data.este_mes - data.mes_anterior : null;
  const comparacionMensual = diferenciaMensual == null
    ? "Comparación no disponible"
    : `${diferenciaMensual > 0 ? "+" : ""}${diferenciaMensual} respecto al mes anterior`;
  const cumplimiento = data?.cumplimiento_documental_pct ?? null;
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    obtenerReportes(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [revision]);
  const filteredReports = useMemo(() => reports.filter(report => `${report.name} ${report.type} ${report.author} ${report.id}`.toLowerCase().includes(query.toLowerCase()) && (status === "Todos" || report.status === status)), [reports, query, status]);
  const generateReport = async () => {
    setGenerating(true); setError(""); setMessage("");
    try { const report = await generarReporte(tipo, desde, hasta); setMessage(`Informe ${report.id} guardado.`); setRevision(n => n+1); }
    catch (e) { setError(e instanceof Error ? e.message : "Error al generar informe"); }
    finally { setGenerating(false); }
  };
  const download = async (id: number) => { try { setError(""); await descargarReporte(id); } catch (e) { setError(e instanceof Error ? e.message : "Error al descargar"); } };

  return (
    <div className="flex-1 overflow-y-auto p-8">
      <div className="mx-auto max-w-[1500px] space-y-5">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[10px] font-semibold tracking-[0.18em] text-purple-300">
              <span className="h-px w-5 bg-purple-400" />
              DOCUMENTACIÓN Y AUDITORÍA
            </p>
            <h3 className="text-3xl font-bold tracking-tight">Centro de reportes</h3>
            <p className="mt-2 text-sm text-slate-400">Genera y consulta informes agregados de los registros del sistema.</p>
          </div>
          <button
            onClick={() => document.getElementById("quick-report")?.scrollIntoView({ behavior: "smooth" })}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold shadow-lg shadow-indigo-950/30 hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Nuevo reporte
          </button>
        </div>

        {error && <p role="alert" className="text-rose-400">{error} <button onClick={() => setRevision(n=>n+1)}>Actualizar</button></p>}
        {message && <p role="status" className="text-emerald-400">{message}</p>}
        {!data && !error && <p className="text-slate-400">Cargando biblioteca...</p>}
        <div className="grid grid-cols-[1fr_1fr_1fr_1.35fr] divide-x divide-slate-800 rounded-xl border border-slate-800 bg-slate-900/70 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {[
            ["REPORTES ESTE MES", data?.este_mes ?? "—", comparacionMensual],
            ["PENDIENTES DE REVISIÓN", data?.pendientes_revision ?? "—", data?.pendientes_revision == null ? "Flujo de revisión no configurado" : "Informes pendientes"],
            [
              "PROGRAMADOS",

              // Número de programaciones activas.
              data?.programados ?? "—",

              // Mostrar la próxima ejecución en horario local.
              data?.proxima_ejecucion
                ? `Próxima: ${new Date(
                    data.proxima_ejecucion
                  ).toLocaleString("es-MX", {
                    timeZone: "America/Mexico_City",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}`
                : "Sin ejecuciones pendientes",
            ],
          ].map(([label, value, detail]) => (
            <div key={label} className="p-5">
              <span className="text-[10px] font-semibold tracking-wider text-slate-500">{label}</span>
              <strong className="mt-2 block text-2xl">{value}</strong>
              <small className="text-xs text-slate-500">{detail}</small>
            </div>
          ))}
          <div className="p-5">
            <span className="text-[10px] font-semibold tracking-wider text-slate-500">CUMPLIMIENTO DOCUMENTAL</span>
            <strong className={`mt-2 block text-2xl ${cumplimiento == null ? "text-slate-400" : "text-emerald-400"}`}>{cumplimiento == null ? "—" : `${cumplimiento.toFixed(1)}%`}</strong>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
              {cumplimiento != null && <div className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400" style={{ width: `${cumplimiento}%` }} />}
            </div>
            <small className="mt-2 block text-xs text-slate-500">{cumplimiento == null ? "Criterio de cumplimiento no configurado" : "Cumplimiento registrado"}</small>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_330px] gap-5 max-xl:grid-cols-1">
          <article className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
            <div className="flex items-center justify-between gap-4 border-b border-slate-800 p-5">
              <div>
                <h4 className="font-semibold">Biblioteca de reportes</h4>
                <p className="mt-1 text-xs text-slate-500">Mostrando {filteredReports.length} de {reports.length} documentos</p>
              </div>
              <div className="flex gap-2">
                <label className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar reporte..."
                    className="w-52 rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs outline-none focus:border-cyan-400"
                  />
                </label>
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs outline-none focus:border-cyan-400"
                >
                  <option>Todos</option>
                  <option>Pendiente de revisión</option>
                  <option>Aprobado</option>
                  <option>Requiere correcciones</option>
                  
                </select>

              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-slate-950/40 text-[10px] tracking-wider text-slate-500">
                  <tr><th className="px-5 py-3">REPORTE</th><th className="px-4 py-3">TIPO</th><th className="px-4 py-3">PERIODO</th><th className="px-4 py-3">ESTADO</th><th className="px-4 py-3">GENERADO POR</th><th /></tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredReports.map((report) => (
                    <tr key={report.id} className="transition hover:bg-indigo-500/5">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-500/10 text-indigo-300"><FileText className="h-4 w-4" /></span>
                          <span><strong className="block text-slate-200">{report.name}</strong><small className="mt-1 block text-slate-600">{report.id} · PDF</small></span>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-slate-400">{report.type}</td>
                      <td className="px-4 py-4 text-slate-400">{report.period}</td>
                      <td className="px-4 py-4"><span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${statusStyle[report.status]}`}>{report.status}</span></td>
                      <td className="px-4 py-4"><span className="flex items-center gap-2 text-slate-400"><i className="grid h-7 w-7 place-items-center rounded-full bg-slate-800 text-[9px] not-italic">{report.initials}</i>{report.author}</span></td>
                      <td className="px-4 py-4">
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => download(report.id)}
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-700 text-slate-400 transition-colors hover:border-cyan-500/50 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                            aria-label={`Descargar ${report.name}`}
                            title="Descargar PDF"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={reviewBusy}
                            onClick={() => abrirRevision(report)}
                            aria-expanded={selected?.id === report.id}
                            aria-controls={selected?.id === report.id ? "report-review-panel" : undefined}
                            aria-label={`${report.estado_revision === "aprobado" ? "Ver revisión del" : "Revisar"} informe ${report.id}`}
                            className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:cursor-not-allowed disabled:opacity-50 ${selected?.id === report.id ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200" : "border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:border-cyan-400/60 hover:bg-cyan-500/20 hover:text-cyan-100"}`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            {report.estado_revision === "aprobado" ? "Ver revisión" : "Revisar"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredReports.length === 0 && <div className="grid h-48 place-items-center text-sm text-slate-500">No hay reportes que coincidan con los filtros.</div>}
            </div>
            <div className="flex items-center justify-between border-t border-slate-800 px-5 py-4 text-xs text-slate-500">
              <span><button onClick={() => setRevision(n=>n+1)}>Actualizar biblioteca</button></span>
              <span>Últimos 200 informes</span>
            </div>
          </article>

          <aside className="space-y-4">
            {selected && (
              <article id="report-review-panel" className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-semibold">Revisión · #{selected.id}</h4>
                  <button disabled={reviewBusy} onClick={() => { setSelected(null); setClave(""); setNota(""); setHistorial(null); }} className="text-xs text-slate-400">Cerrar</button>
                </div>
                <p className="text-xs text-slate-400">{selected.name} · {selected.status}</p>
                <p className="text-xs text-slate-500">Acceso local mediante clave compartida. No sustituye una firma ni una identidad de usuario.</p>
                <label className="block text-xs text-slate-400">Clave de revisión
                  <input type="password" autoComplete="off" value={clave} disabled={reviewBusy} onChange={e => setClave(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2" />
                </label>
                {selected.estado_revision !== "aprobado" && <label className="block text-xs text-slate-400">Observaciones (obligatorias para correcciones y reapertura)
                  <textarea rows={3} maxLength={2000} value={nota} disabled={reviewBusy} onChange={e => setNota(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2" />
                </label>}
                {reviewError && <p role="alert" className="text-xs text-rose-400">{reviewError}</p>}
                <div className="flex flex-wrap gap-2 text-xs">
                  {selected.estado_revision === "pendiente" && <>
                    <button disabled={reviewBusy || !clave.trim()} onClick={() => operarRevision("aprobado")} className="rounded-lg bg-emerald-700 px-3 py-2 disabled:opacity-40">Aprobar</button>
                    <button disabled={reviewBusy || !clave.trim() || !nota.trim()} onClick={() => operarRevision("correcciones")} className="rounded-lg bg-amber-700 px-3 py-2 disabled:opacity-40">Solicitar correcciones</button>
                  </>}
                  {selected.estado_revision === "correcciones" && <button disabled={reviewBusy || !clave.trim() || !nota.trim()} onClick={() => operarRevision("pendiente")} className="rounded-lg bg-indigo-700 px-3 py-2 disabled:opacity-40">Reabrir revisión</button>}
                  <button disabled={reviewBusy || !clave.trim()} onClick={() => operarRevision()} className="rounded-lg border border-slate-700 px-3 py-2 disabled:opacity-40">Ver historial</button>
                </div>
                {selected.estado_revision === "correcciones" && <p className="text-xs text-slate-500">Reabrir no altera el PDF ni sus datos. Para corregir el contenido, genera un nuevo informe.</p>}
                {historial && <div className="space-y-2 max-h-64 overflow-y-auto">
                  {!historial.length && <p className="text-xs text-slate-500">Sin revisiones registradas.</p>}
                  {historial.map(h => <div key={h.id} className="rounded border border-slate-800 p-2 text-xs text-slate-400"><strong>{h.estado_anterior} → {h.estado_nuevo}</strong><p>{new Date(h.fecha).toLocaleString()} · {h.revisor}</p>{h.observaciones && <p className="whitespace-pre-wrap break-words">{h.observaciones}</p>}</div>)}
                </div>}
              </article>
            )}
            <article id="quick-report" className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
              <h4 className="font-semibold">Generación rápida</h4>
              <p className="mt-1 text-xs text-slate-500">Crea un informe del intervalo seleccionado</p>
              <div className="mt-5 space-y-4">
                <label className="block text-[10px] font-semibold tracking-wider text-slate-500">
                  TIPO DE REPORTE
                  <select value={tipo} onChange={e => setTipo(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-300 outline-none">
                    <option>Resumen ejecutivo</option><option>Eventos por zona</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-[10px] font-semibold tracking-wider text-slate-500">DESDE<input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-300" /></label>
                  <label className="text-[10px] font-semibold tracking-wider text-slate-500">HASTA<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-slate-300" /></label>
                </div>

                <button
                  onClick={generateReport}
                  disabled={generating || !desde || !hasta || desde > hasta}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold hover:bg-indigo-500 disabled:cursor-wait disabled:opacity-60"
                >
                  <FileText className="h-4 w-4" />
                  {generating ? "Generando..." : "Generar reporte"}
                </button>
              </div>
            </article>
            {/* Módulo independiente de programación automática. */}
            <ProgramacionReportes
              onChange={() => setRevision(n => n + 1)}
            />
            <article className="rounded-xl border border-cyan-500/20 bg-gradient-to-br from-cyan-500/10 to-indigo-500/10 p-5">
              <div className="flex items-center gap-2 text-cyan-300"><ShieldCheck className="h-4 w-4" /><span className="text-[10px] font-semibold tracking-wider">REGISTRO DE INFORMES</span></div>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">Cada informe conserva los datos agregados del momento de generación. Sin firma digital ni evidencia visual adjunta.</p>
            </article>
          </aside>
        </div>
      </div>
    </div>
  );
}
