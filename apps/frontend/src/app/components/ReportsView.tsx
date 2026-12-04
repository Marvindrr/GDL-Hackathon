import { useEffect, useMemo, useState } from "react";

import {
  Download,
  FileText,
  Plus,
  Search,
  ShieldCheck,
} from "lucide-react";

// Servicios HTTP y tipos utilizados por el módulo.
import {
  obtenerReportes,
  generarReporte,
  descargarReporte,
  revisarReporte,
  historialReporte,
  type ReportList,
  type Report,
  type EstadoRevision,
  type RevisionInforme,
} from "../services/estadisticas-reportes.service";

// Componente independiente para reportes programados.
import { ProgramacionReportes } from "./ProgramacionReportes";


// =====================================================
// CONFIGURACIÓN Y FUNCIONES AUXILIARES
// =====================================================

// Estilos correspondientes a cada estado de revisión.
const statusStyle: Record<string, string> = {
  "Pendiente de revisión":
    "bg-amber-500/10 text-amber-300",

  Aprobado:
    "bg-emerald-500/10 text-emerald-400",

  "Requiere correcciones":
    "bg-rose-500/10 text-rose-300",
};


// Convierte una fecha al formato YYYY-MM-DD.
// Este formato es el que espera nuestro backend.
const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;


// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export function ReportsView() {

  // ===================================================
  // ESTADOS GENERALES
  // ===================================================

  // Texto introducido en el buscador.
  const [query, setQuery] = useState("");

  // Filtro por estado de revisión.
  const [status, setStatus] = useState("Todos");

  // Indica si se está generando un reporte.
  const [generating, setGenerating] = useState(false);

  // Tipo de informe seleccionado.
  const [tipo, setTipo] = useState("Resumen ejecutivo");

  // Fecha inicial: primer día del mes actual.
  const [desde, setDesde] = useState(() =>
    localDate(
      new Date(
        new Date().getFullYear(),
        new Date().getMonth(),
        1
      )
    )
  );

  // Fecha final: día actual.
  const [hasta, setHasta] = useState(() =>
    localDate(new Date())
  );

  // Información recibida desde PostgreSQL mediante Flask.
  const [data, setData] = useState<ReportList | null>(null);

  // Mensajes generales de error y éxito.
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Al incrementar este valor se actualizan los reportes.
  const [revision, setRevision] = useState(0);


  // ===================================================
  // ESTADOS DEL SISTEMA DE REVISIÓN
  // ===================================================

  // Informe seleccionado para revisar.
  const [selected, setSelected] = useState<Report | null>(
    null
  );

  // Clave local de autorización.
  const [clave, setClave] = useState("");

  // Observaciones realizadas durante la revisión.
  const [nota, setNota] = useState("");

  // Historial de cambios del informe seleccionado.
  const [historial, setHistorial] = useState<
    RevisionInforme[] | null
  >(null);

  // Controla las operaciones de revisión.
  const [reviewBusy, setReviewBusy] = useState(false);

  // Errores exclusivos del panel de revisión.
  const [reviewError, setReviewError] = useState("");


  // ===================================================
  // INDICADORES DEL DASHBOARD
  // ===================================================

  // Obtener la biblioteca de reportes.
  const reports = data?.reportes ?? [];

  // Diferencia entre los informes del mes actual
  // y los informes del mes anterior.
  const diferenciaMensual =
    data?.mes_anterior != null
      ? data.este_mes - data.mes_anterior
      : null;

  // Texto mostrado debajo del primer indicador.
  const comparacionMensual =
    diferenciaMensual === null
      ? "Comparación no disponible"
      : `${
          diferenciaMensual > 0 ? "+" : ""
        }${diferenciaMensual} respecto al mes anterior`;

  // Porcentaje de cumplimiento calculado por Flask.
  // Null significa que no hay un porcentaje disponible.
  const cumplimiento =
    data?.cumplimiento_documental_pct ?? null;

  // Cantidad de informes aprobados durante el mes.
  const aprobadosMes = data?.aprobados_mes;

  // Información sobre la próxima ejecución programada.
  const detalleProgramacion = data?.proxima_ejecucion
    ? `Próxima: ${new Date(
        data.proxima_ejecucion
      ).toLocaleString("es-MX", {
        timeZone: "America/Mexico_City",
        dateStyle: "short",
        timeStyle: "short",
      })}`
    : data?.programados == null
      ? "Programación no disponible"
      : "Sin ejecuciones pendientes";


  // ===================================================
  // CONSULTAR INFORMACIÓN DEL BACKEND
  // ===================================================

  useEffect(() => {

    // Permite cancelar la petición HTTP si el usuario
    // cambia de módulo antes de recibir la respuesta.
    const controller = new AbortController();

    setError("");

    obtenerReportes(controller.signal)

      .then((value) => {

        if (!controller.signal.aborted) {
          setData(value);
        }

      })

      .catch((e) => {

        if (!controller.signal.aborted) {
          setError(e.message);
        }

      });

    // Limpiar la petición cuando se desmonta el componente.
    return () => controller.abort();

  }, [revision]);


  // ===================================================
  // BUSCADOR Y FILTROS
  // ===================================================

  // useMemo permite reutilizar el resultado mientras
  // no cambien los reportes ni los filtros.
  const filteredReports = useMemo(() => {

    return reports.filter((report) => {

      // Información sobre la que se realiza la búsqueda.
      const contenido = `
        ${report.name}
        ${report.type}
        ${report.author}
        ${report.id}
      `.toLowerCase();

      const coincideBusqueda = contenido.includes(
        query.toLowerCase()
      );

      const coincideEstado =
        status === "Todos" || report.status === status;

      return coincideBusqueda && coincideEstado;

    });

  }, [reports, query, status]);


  // ===================================================
  // GENERAR UN REPORTE
  // ===================================================

  const generateReport = async () => {

    setGenerating(true);
    setError("");
    setMessage("");

    try {

      // Realizar la petición POST al backend.
      const report = await generarReporte(
        tipo,
        desde,
        hasta
      );

      setMessage(
        `Informe ${report.id} guardado correctamente.`
      );

      // Actualizar biblioteca e indicadores.
      setRevision((n) => n + 1);

    } catch (e) {

      setError(
        e instanceof Error
          ? e.message
          : "Error al generar informe."
      );

    } finally {

      setGenerating(false);

    }
  };


  // ===================================================
  // DESCARGAR PDF
  // ===================================================

  const download = async (id: number) => {

    try {

      setError("");

      // Solicitar al backend el PDF del informe.
      await descargarReporte(id);

    } catch (e) {

      setError(
        e instanceof Error
          ? e.message
          : "Error al descargar informe."
      );

    }
  };


  // ===================================================
  // ABRIR Y CERRAR PANEL DE REVISIÓN
  // ===================================================

  const abrirRevision = (report: Report) => {

    setSelected(report);

    // Limpiar datos de una revisión anterior.
    setClave("");
    setNota("");
    setHistorial(null);
    setReviewError("");

  };


  const cerrarRevision = () => {

    setSelected(null);
    setClave("");
    setNota("");
    setHistorial(null);
    setReviewError("");

  };


  // ===================================================
  // OPERACIONES DE REVISIÓN
  // ===================================================

  const operarRevision = async (
    estado?: EstadoRevision
  ) => {

    // Evitar solicitudes sin informe o sin autorización.
    if (!selected || reviewBusy || !clave.trim()) {
      return;
    }

    setReviewBusy(true);
    setReviewError("");

    try {

      if (estado) {

        // Actualizar el estado del informe en PostgreSQL.
        const actual = await revisarReporte(
          selected.id,
          estado,
          nota,
          selected.version_revision,
          clave.trim()
        );

        setSelected(actual);
        setNota("");
        setHistorial(null);

        // Actualiza también el cumplimiento documental.
        setRevision((n) => n + 1);

        setMessage(
          `Revisión del informe ${actual.id} guardada.`
        );

      } else {

        // Si no se indicó un estado, consultar historial.
        const respuesta = await historialReporte(
          selected.id,
          clave.trim()
        );

        setHistorial(respuesta.historial);

      }

    } catch (e) {

      setReviewError(
        e instanceof Error
          ? e.message
          : "Error durante la revisión."
      );

    } finally {

      setReviewBusy(false);

      // Limpiar la clave después de cada operación.
      setClave("");

    }
  };


  // ===================================================
  // INTERFAZ VISUAL
  // ===================================================

  return (

    <div className="flex-1 overflow-y-auto p-8">

      <div className="mx-auto max-w-[1500px] space-y-5">

        {/* =============================================
            ENCABEZADO DEL MÓDULO
        ============================================= */}

        <div className="flex items-end justify-between gap-6">

          <div>

            <p className="
              mb-2 flex items-center gap-2
              text-[10px] font-semibold
              tracking-[0.18em] text-purple-300
            ">

              <span className="h-px w-5 bg-purple-400" />

              DOCUMENTACIÓN Y AUDITORÍA

            </p>

            <h3 className="text-3xl font-bold tracking-tight">
              Centro de reportes
            </h3>

            <p className="mt-2 text-sm text-slate-400">
              Genera y consulta informes agregados
              de los registros del sistema.
            </p>

          </div>

          {/* Desplazar al formulario de generación rápida. */}

          <button
            type="button"
            onClick={() =>
              document
                .getElementById("quick-report")
                ?.scrollIntoView({
                  behavior: "smooth",
                })
            }
            className="
              flex items-center gap-2 rounded-lg
              bg-indigo-600 px-4 py-2.5
              text-sm font-semibold
              shadow-lg shadow-indigo-950/30
              transition-colors hover:bg-indigo-500
            "
          >

            <Plus className="h-4 w-4" />

            Nuevo reporte

          </button>

        </div>


        {/* =============================================
            MENSAJES GENERALES
        ============================================= */}

        {error && (

          <p role="alert" className="text-rose-400">

            {error}

            <button
              type="button"
              onClick={() => setRevision((n) => n + 1)}
              className="ml-3 underline"
            >
              Actualizar
            </button>

          </p>

        )}

        {message && (

          <p role="status" className="text-emerald-400">
            {message}
          </p>

        )}

        {!data && !error && (

          <p className="text-slate-400">
            Cargando biblioteca...
          </p>

        )}


        {/* =============================================
            INDICADORES PRINCIPALES
        ============================================= */}

        <div className="
          grid grid-cols-[1fr_1fr_1fr_1.35fr]
          divide-x divide-slate-800
          rounded-xl border border-slate-800
          bg-slate-900/70
          max-lg:grid-cols-2
          max-sm:grid-cols-1
        ">

          {/* TARJETA 1: REPORTES ESTE MES */}

          <div className="p-5">

            <span className="
              text-[10px] font-semibold
              tracking-wider text-slate-500
            ">
              REPORTES ESTE MES
            </span>

            <strong className="mt-2 block text-2xl">

              {data?.este_mes ?? "—"}

            </strong>

            <small className="text-xs text-slate-500">

              {comparacionMensual}

            </small>

          </div>


          {/* TARJETA 2: PENDIENTES DE REVISIÓN */}

          <div className="p-5">

            <span className="
              text-[10px] font-semibold
              tracking-wider text-slate-500
            ">
              PENDIENTES DE REVISIÓN
            </span>

            <strong className="mt-2 block text-2xl">

              {data?.pendientes_revision ?? "—"}

            </strong>

            <small className="text-xs text-slate-500">

              Informes pendientes

            </small>

          </div>


          {/* TARJETA 3: REPORTES PROGRAMADOS */}

          <div className="p-5">

            <span className="
              text-[10px] font-semibold
              tracking-wider text-slate-500
            ">
              PROGRAMADOS
            </span>

            <strong className="mt-2 block text-2xl">

              {data?.programados ?? "—"}

            </strong>

            <small className="text-xs text-slate-500">

              {detalleProgramacion}

            </small>

          </div>


          {/* TARJETA 4: CUMPLIMIENTO DOCUMENTAL */}

          <div className="p-5">

            <span className="
              text-[10px] font-semibold
              tracking-wider text-slate-500
            ">
              CUMPLIMIENTO DOCUMENTAL
            </span>

            {/* Porcentaje recibido desde el backend. */}

            <strong
              className={`
                mt-2 block text-2xl
                ${
                  cumplimiento === null
                    ? "text-slate-400"
                    : "text-emerald-400"
                }
              `}
            >

              {cumplimiento === null
                ? "—"
                : `${cumplimiento.toFixed(1)}%`}

            </strong>

            {/* Contenedor de la barra de progreso. */}

            <div
              role="progressbar"
              aria-label="Cumplimiento documental"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={cumplimiento ?? undefined}
              className="
                mt-2 h-1.5 overflow-hidden
                rounded-full bg-slate-800
              "
            >

              {/* El ancho depende del porcentaje real. */}

              {cumplimiento !== null && (

                <div
                  className="
                    h-full rounded-full
                    bg-gradient-to-r
                    from-indigo-500 to-cyan-400
                    transition-all duration-700 ease-out
                  "
                  style={{
                    width: `${
                      Math.min(100, Math.max(0, cumplimiento))
                    }%`,
                  }}
                />

              )}

            </div>

            {/* Detalle de informes aprobados. */}

            <small className="
              mt-2 block text-xs text-slate-500
            ">

              {!data
                ? "Información no disponible"
                : data.este_mes === 0
                  ? "Sin informes este mes"
                  : cumplimiento === null
                    ? "Cumplimiento no disponible"
                    : aprobadosMes != null
                      ? `${aprobadosMes} de ${
                          data.este_mes
                        } informes aprobados`
                      : "Porcentaje de informes aprobados"}

            </small>

          </div>

        </div>


        {/* =============================================
            DISTRIBUCIÓN PRINCIPAL
            IZQUIERDA: BIBLIOTECA
            DERECHA: OPERACIONES
        ============================================= */}

        <div className="
          grid grid-cols-[minmax(0,1fr)_330px]
          gap-5 max-xl:grid-cols-1
        ">

          {/* ===========================================
              BIBLIOTECA DE REPORTES
          =========================================== */}

          <article className="
            overflow-hidden rounded-xl
            border border-slate-800 bg-slate-900/70
          ">

            <div className="
              flex items-center justify-between
              gap-4 border-b border-slate-800 p-5
            ">

              <div>

                <h4 className="font-semibold">
                  Biblioteca de reportes
                </h4>

                <p className="mt-1 text-xs text-slate-500">

                  Mostrando {filteredReports.length} de{" "}
                  {reports.length} documentos

                </p>

              </div>

              {/* Buscador y filtro por estado. */}

              <div className="flex flex-wrap gap-2">

                <label className="relative">

                  <Search className="
                    absolute left-3 top-1/2
                    h-4 w-4 -translate-y-1/2
                    text-slate-500
                  " />

                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar reporte..."
                    aria-label="Buscar reporte"
                    className="
                      w-52 rounded-lg border
                      border-slate-700 bg-slate-950
                      py-2 pl-9 pr-3 text-xs
                      outline-none focus:border-cyan-400
                    "
                  />

                </label>

                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  aria-label="Filtrar por estado"
                  className="
                    rounded-lg border border-slate-700
                    bg-slate-950 px-3 text-xs
                    outline-none focus:border-cyan-400
                  "
                >

                  <option>Todos</option>

                  <option>Pendiente de revisión</option>

                  <option>Aprobado</option>

                  <option>Requiere correcciones</option>

                </select>

              </div>

            </div>


            {/* =========================================
                TABLA DE REPORTES
            ========================================= */}

            <div className="overflow-x-auto">

              <table className="
                w-full min-w-[760px]
                text-left text-xs
              ">

                <thead className="
                  bg-slate-950/40 text-[10px]
                  tracking-wider text-slate-500
                ">

                  <tr>

                    <th className="px-5 py-3">REPORTE</th>

                    <th className="px-4 py-3">TIPO</th>

                    <th className="px-4 py-3">PERIODO</th>

                    <th className="px-4 py-3">ESTADO</th>

                    <th className="px-4 py-3">
                      GENERADO POR
                    </th>

                    <th className="px-4 py-3 text-right">
                      ACCIONES
                    </th>

                  </tr>

                </thead>

                <tbody className="
                  divide-y divide-slate-800/80
                ">

                  {/* Recorrer los informes recibidos. */}

                  {filteredReports.map((report) => (

                    <tr
                      key={report.id}
                      className="
                        transition-colors
                        hover:bg-indigo-500/5
                      "
                    >

                      {/* Nombre del informe. */}

                      <td className="px-5 py-4">

                        <div className="flex items-center gap-3">

                          <span className="
                            grid h-9 w-9 shrink-0
                            place-items-center rounded-lg
                            bg-indigo-500/10 text-indigo-300
                          ">

                            <FileText className="h-4 w-4" />

                          </span>

                          <span>

                            <strong className="
                              block text-slate-200
                            ">
                              {report.name}
                            </strong>

                            <small className="
                              mt-1 block text-slate-600
                            ">
                              {report.id} · PDF
                            </small>

                          </span>

                        </div>

                      </td>


                      {/* Tipo de informe. */}

                      <td className="px-4 py-4 text-slate-400">
                        {report.type}
                      </td>


                      {/* Periodo de análisis. */}

                      <td className="px-4 py-4 text-slate-400">
                        {report.period}
                      </td>


                      {/* Estado de revisión. */}

                      <td className="px-4 py-4">

                        <span
                          className={`
                            rounded-md px-2 py-1
                            text-[10px] font-semibold
                            ${
                              statusStyle[report.status] ??
                              "bg-slate-800 text-slate-300"
                            }
                          `}
                        >
                          {report.status}
                        </span>

                      </td>


                      {/* Usuario o sistema generador. */}

                      <td className="px-4 py-4">

                        <span className="
                          flex items-center gap-2
                          text-slate-400
                        ">

                          <i className="
                            grid h-7 w-7 place-items-center
                            rounded-full bg-slate-800
                            text-[9px] not-italic
                          ">
                            {report.initials}
                          </i>

                          {report.author}

                        </span>

                      </td>


                      {/* Botones de descarga y revisión. */}

                      <td className="px-4 py-4">

                        <div className="
                          flex items-center justify-end
                          gap-2 whitespace-nowrap
                        ">

                          {/* Descargar PDF. */}

                          <button
                            type="button"
                            onClick={() => download(report.id)}
                            title="Descargar PDF"
                            aria-label={`Descargar ${report.name}`}
                            className="
                              grid h-8 w-8 shrink-0
                              place-items-center rounded-lg
                              border border-slate-700
                              text-slate-400 transition-colors
                              hover:border-cyan-500/50
                              hover:text-cyan-300
                              focus-visible:outline-none
                              focus-visible:ring-2
                              focus-visible:ring-cyan-400
                            "
                          >

                            <Download className="h-3.5 w-3.5" />

                          </button>


                          {/* Botón visual de revisión. */}

                          <button
                            type="button"
                            disabled={reviewBusy}
                            onClick={() => abrirRevision(report)}
                            aria-expanded={
                              selected?.id === report.id
                            }
                            aria-controls={
                              selected?.id === report.id
                                ? "report-review-panel"
                                : undefined
                            }
                            className={`
                              inline-flex h-8 shrink-0
                              items-center justify-center
                              gap-1.5 rounded-lg border px-3
                              text-xs font-semibold
                              transition-colors
                              focus-visible:outline-none
                              focus-visible:ring-2
                              focus-visible:ring-cyan-400
                              disabled:cursor-not-allowed
                              disabled:opacity-50

                              ${
                                selected?.id === report.id
                                  ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                                  : "border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:border-cyan-400/60 hover:bg-cyan-500/20"
                              }
                            `}
                          >

                            <ShieldCheck className="
                              h-3.5 w-3.5
                            " />

                            {report.estado_revision === "aprobado"
                              ? "Ver revisión"
                              : "Revisar"}

                          </button>

                        </div>

                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>


              {/* Mensaje cuando no existen coincidencias. */}

              {filteredReports.length === 0 && (

                <div className="
                  grid h-48 place-items-center
                  text-sm text-slate-500
                ">

                  No hay reportes que coincidan
                  con los filtros.

                </div>

              )}

            </div>


            {/* Pie de la biblioteca. */}

            <div className="
              flex items-center justify-between
              border-t border-slate-800
              px-5 py-4 text-xs text-slate-500
            ">

              <button
                type="button"
                onClick={() => setRevision((n) => n + 1)}
                className="hover:text-cyan-300"
              >

                Actualizar biblioteca

              </button>

              <span>Últimos 200 informes</span>

            </div>

          </article>


          {/* ===========================================
              PANEL LATERAL DE OPERACIONES
          =========================================== */}

          <aside className="space-y-4">

            {/* =========================================
                PANEL DE REVISIÓN
            ========================================= */}

            {selected && (

              <article
                id="report-review-panel"
                className="
                  space-y-3 rounded-xl border
                  border-slate-800 bg-slate-900/70 p-5
                "
              >

                <div className="
                  flex items-center justify-between gap-2
                ">

                  <h4 className="font-semibold">
                    Revisión · #{selected.id}
                  </h4>

                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={cerrarRevision}
                    className="
                      text-xs text-slate-400
                      hover:text-white
                    "
                  >
                    Cerrar
                  </button>

                </div>

                <p className="text-xs text-slate-400">

                  {selected.name} · {selected.status}

                </p>

                <p className="text-xs text-slate-500">

                  Acceso local mediante clave compartida.
                  No sustituye una firma digital.

                </p>


                {/* Clave de autorización. */}

                <label className="
                  block text-xs text-slate-400
                ">

                  Clave de revisión

                  <input
                    type="password"
                    autoComplete="off"
                    value={clave}
                    disabled={reviewBusy}
                    onChange={(e) => setClave(e.target.value)}
                    className="
                      mt-1 w-full rounded-lg border
                      border-slate-700 bg-slate-950 p-2
                    "
                  />

                </label>


                {/* Observaciones del informe. */}

                {selected.estado_revision !== "aprobado" && (

                  <label className="
                    block text-xs text-slate-400
                  ">

                    Observaciones

                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={nota}
                      disabled={reviewBusy}
                      onChange={(e) => setNota(e.target.value)}
                      placeholder="Escribe tus observaciones..."
                      className="
                        mt-1 w-full rounded-lg border
                        border-slate-700 bg-slate-950 p-2
                      "
                    />

                  </label>

                )}


                {/* Errores de revisión. */}

                {reviewError && (

                  <p
                    role="alert"
                    className="text-xs text-rose-400"
                  >
                    {reviewError}
                  </p>

                )}


                {/* Acciones disponibles según el estado. */}

                <div className="flex flex-wrap gap-2 text-xs">

                  {selected.estado_revision === "pendiente" && (

                    <>

                      {/* Aprobar el informe. */}

                      <button
                        type="button"
                        disabled={reviewBusy || !clave.trim()}
                        onClick={() => operarRevision("aprobado")}
                        className="
                          rounded-lg bg-emerald-700
                          px-3 py-2 transition-colors
                          hover:bg-emerald-600
                          disabled:opacity-40
                        "
                      >
                        Aprobar
                      </button>


                      {/* Solicitar correcciones. */}

                      <button
                        type="button"
                        disabled={
                          reviewBusy ||
                          !clave.trim() ||
                          !nota.trim()
                        }
                        onClick={() =>
                          operarRevision("correcciones")
                        }
                        className="
                          rounded-lg bg-amber-700
                          px-3 py-2 transition-colors
                          hover:bg-amber-600
                          disabled:opacity-40
                        "
                      >
                        Solicitar correcciones
                      </button>

                    </>

                  )}


                  {/* Volver a abrir una revisión. */}

                  {selected.estado_revision === "correcciones" && (

                    <button
                      type="button"
                      disabled={
                        reviewBusy ||
                        !clave.trim() ||
                        !nota.trim()
                      }
                      onClick={() => operarRevision("pendiente")}
                      className="
                        rounded-lg bg-indigo-700
                        px-3 py-2 hover:bg-indigo-600
                        disabled:opacity-40
                      "
                    >
                      Reabrir revisión
                    </button>

                  )}


                  {/* Consultar historial de revisiones. */}

                  <button
                    type="button"
                    disabled={reviewBusy || !clave.trim()}
                    onClick={() => operarRevision()}
                    className="
                      rounded-lg border border-slate-700
                      px-3 py-2 hover:border-cyan-400
                      disabled:opacity-40
                    "
                  >
                    Ver historial
                  </button>

                </div>


                {/* Aclaración sobre informes con correcciones. */}

                {selected.estado_revision === "correcciones" && (

                  <p className="text-xs text-slate-500">

                    Reabrir no modifica los datos del PDF.
                    Para corregir el contenido,
                    genera un nuevo informe.

                  </p>

                )}


                {/* Historial de modificaciones. */}

                {historial && (

                  <div className="
                    max-h-64 space-y-2 overflow-y-auto
                  ">

                    {!historial.length && (

                      <p className="text-xs text-slate-500">
                        Sin revisiones registradas.
                      </p>

                    )}

                    {historial.map((h) => (

                      <div
                        key={h.id}
                        className="
                          rounded border border-slate-800
                          p-2 text-xs text-slate-400
                        "
                      >

                        <strong>

                          {h.estado_anterior} → {h.estado_nuevo}

                        </strong>

                        <p>

                          {new Date(h.fecha).toLocaleString()}

                          {" · "}

                          {h.revisor}

                        </p>

                        {h.observaciones && (

                          <p className="
                            whitespace-pre-wrap break-words
                          ">
                            {h.observaciones}
                          </p>

                        )}

                      </div>

                    ))}

                  </div>

                )}

              </article>

            )}


            {/* =========================================
                GENERACIÓN RÁPIDA DE INFORMES
            ========================================= */}

            <article
              id="quick-report"
              className="
                rounded-xl border border-slate-800
                bg-slate-900/70 p-5
              "
            >

              <h4 className="font-semibold">
                Generación rápida
              </h4>

              <p className="mt-1 text-xs text-slate-500">

                Crea un informe del intervalo seleccionado.

              </p>

              <div className="mt-5 space-y-4">

                {/* Tipo de informe. */}

                <label className="
                  block text-[10px] font-semibold
                  tracking-wider text-slate-500
                ">

                  TIPO DE REPORTE

                  <select
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value)}
                    className="
                      mt-2 w-full rounded-lg border
                      border-slate-700 bg-slate-950
                      px-3 py-2.5 text-xs text-slate-300
                      outline-none
                    "
                  >

                    <option>Resumen ejecutivo</option>

                    <option>Eventos por zona</option>

                  </select>

                </label>


                {/* Intervalo de fechas. */}

                <div className="grid grid-cols-2 gap-3">

                  <label className="
                    text-[10px] font-semibold
                    tracking-wider text-slate-500
                  ">

                    DESDE

                    <input
                      type="date"
                      value={desde}
                      onChange={(e) => setDesde(e.target.value)}
                      className="
                        mt-2 w-full rounded-lg border
                        border-slate-700 bg-slate-950
                        px-2 py-2 text-xs text-slate-300
                      "
                    />

                  </label>

                  <label className="
                    text-[10px] font-semibold
                    tracking-wider text-slate-500
                  ">

                    HASTA

                    <input
                      type="date"
                      value={hasta}
                      onChange={(e) => setHasta(e.target.value)}
                      className="
                        mt-2 w-full rounded-lg border
                        border-slate-700 bg-slate-950
                        px-2 py-2 text-xs text-slate-300
                      "
                    />

                  </label>

                </div>


                {/* Botón para generar el informe. */}

                <button
                  type="button"
                  onClick={generateReport}
                  disabled={
                    generating ||
                    !desde ||
                    !hasta ||
                    desde > hasta
                  }
                  className="
                    flex w-full items-center justify-center
                    gap-2 rounded-lg bg-indigo-600
                    px-4 py-2.5 text-sm font-semibold
                    transition-colors hover:bg-indigo-500
                    disabled:cursor-not-allowed
                    disabled:opacity-60
                  "
                >

                  <FileText className="h-4 w-4" />

                  {generating
                    ? "Generando..."
                    : "Generar reporte"}

                </button>

              </div>

            </article>


            {/* =========================================
                REPORTES PROGRAMADOS
            ========================================= */}

            {/* Reutilizamos el componente independiente.
                onChange actualiza todos los indicadores. */}

            <ProgramacionReportes
              onChange={() => setRevision((n) => n + 1)}
            />


            {/* =========================================
                INFORMACIÓN DOCUMENTAL
            ========================================= */}

            <article className="
              rounded-xl border border-cyan-500/20
              bg-gradient-to-br
              from-cyan-500/10 to-indigo-500/10 p-5
            ">

              <div className="
                flex items-center gap-2 text-cyan-300
              ">

                <ShieldCheck className="h-4 w-4" />

                <span className="
                  text-[10px] font-semibold tracking-wider
                ">

                  REGISTRO DE INFORMES

                </span>

              </div>

              <p className="
                mt-3 text-xs leading-relaxed text-slate-400
              ">

                Cada informe conserva los datos agregados
                del momento de generación.
                Sin firma digital ni evidencia visual adjunta.

              </p>

            </article>

          </aside>

        </div>

      </div>

    </div>

  );
}