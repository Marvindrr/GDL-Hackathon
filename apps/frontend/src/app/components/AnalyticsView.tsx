import { useEffect, useState } from "react";
import type { ReactNode } from "react";


import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  Download,
  History,
  Info,
  MapPin,
  RefreshCw,
  TrendingUp,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Servicio operativo original.
import {
  obtenerEstadisticas,
  generarReporte,
  descargarReporte,
  type Analytics,
} from "../services/estadisticas-reportes.service";

// Servicio de estadísticas históricas.
import {
  obtenerMunicipiosHistoricos,
  obtenerCategoriasHistoricas,
  obtenerMetadatosHistoricos,
  obtenerComparativaHistorica,
  obtenerSerieMensual,
  obtenerSerieAnual,
  obtenerDistribucionHistorica,
  type MunicipioHistorico,
  type MetadatosHistoricos,
  type ComparativaHistorica,
  type RegistroMensual,
  type RegistroAnual,
  type DistribucionDelito,
  type FiltrosHistoricos,
} from "../services/estadisticas-historicas.service";
import "./AnalyticsView.css";


// 1. CONFIGURACIÓN VISUAL COMPARTIDA

// Todos los elementos de ambas vistas utilizan los mismos tamaños, bordes y espaciados.

const UI = {
  page:
    "simpd-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6",

  container:
    "mx-auto max-w-[1500px] space-y-4",

  card:
    "min-w-0 rounded-xl border border-slate-800 bg-slate-900/70 p-4",

  header:
    "flex flex-wrap items-center justify-between gap-3",

  title:
    "text-xl font-bold tracking-tight",

  description:
    "mt-1 text-xs leading-relaxed text-slate-400",

  metricGrid:
    "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4",

  chartGrid:
    "grid grid-cols-1 gap-3 xl:grid-cols-2",

  chart:
    "mt-4 h-[260px] min-w-0",

  select:
    "block h-9 w-full min-w-0 rounded-lg border border-slate-700 " +
    "bg-slate-950 px-3 text-xs text-slate-200 outline-none " +
    "focus:border-cyan-400 disabled:opacity-50",

  label:
    "block min-w-0 text-[10px] font-semibold " +
    "tracking-wider text-slate-400",

  button:
    "inline-flex h-9 shrink-0 items-center justify-center " +
    "gap-2 rounded-lg border border-slate-700 bg-slate-900 " +
    "px-3 text-xs font-semibold transition " +
    "hover:border-cyan-400 disabled:opacity-50",

  primaryButton:
    "inline-flex h-9 shrink-0 items-center justify-center " +
    "gap-2 rounded-lg bg-indigo-600 px-3 text-xs " +
    "font-semibold text-white transition hover:bg-indigo-500 " +
    "disabled:opacity-50",
};

const TOOLTIP_STYLE = {
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: 8,
  fontSize: 12,
};

const FIRST_YEAR = 2015;
const LAST_YEAR = 2025;

const YEARS = Array.from(
  { length: LAST_YEAR - FIRST_YEAR + 1 },
  (_, index) => FIRST_YEAR + index
);

// FUNCIONES AUXILIARES
// Formatear números para México.
function formatoNumero(
  valor: number | null | undefined,
  decimales = 0
): string {
  if (valor == null) return "Sin datos";

  return valor.toLocaleString("es-MX", {
    maximumFractionDigits: decimales,
  });
}

// Formatear porcentajes sin inventar valores.
function formatoPorcentaje(
  valor: number | null | undefined
): string {
  if (valor == null) return "Sin datos";

  return `${valor > 0 ? "+" : ""}${valor.toFixed(2)}%`;
}

function mensajeError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "No fue posible consultar la información.";
}

//  COMPONENTES VISUALES REUTILIZABLES
interface MetricCardProps {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  iconClass: string;
  change?: string;
}

// Tarjeta de indicador utilizada en ambas vistas.
function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  iconClass,
  change,
}: MetricCardProps) {
  return (
    <article className={`${UI.card} flex min-h-[130px] flex-col`}>

      <div className="flex items-center justify-between gap-2">

        <span className="min-w-0 text-[10px] font-semibold tracking-wider text-slate-400">
          {label}
        </span>

        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${iconClass}`}
        >
          <Icon className="h-4 w-4" />
        </span>

      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-2">

        <strong className="break-words text-2xl font-bold tracking-tight tabular-nums">
          {value}
        </strong>

        {change && (
          <span className="text-xs font-medium text-cyan-300">
            {change}
          </span>
        )}

      </div>

      <p className="mt-auto pt-2 text-xs leading-relaxed text-slate-500">
        {detail}
      </p>

    </article>
  );
}

// Tarjeta reutilizable para las gráficas.
interface ChartCardProps {
  title: string;
  description?: string;
  children: ReactNode;
}

function ChartCard({
  title,
  description,
  children,
}: ChartCardProps) {
  return (
    <article className={UI.card}>

      <h4 className="text-sm font-semibold">
        {title}
      </h4>

      {description && (
        <p className={UI.description}>
          {description}
        </p>
      )}

      {children}

    </article>
  );
}

// Mensajes de carga.
function LoadingMessage({ text }: { text: string }) {
  return (
    <div className={`${UI.card} flex items-center gap-3`}>

      <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />

      <span className="text-xs text-slate-400">
        {text}
      </span>

    </div>
  );
}

// Mensajes de error con opción de reintentar.
function ErrorMessage({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/20 bg-rose-500/5 p-4"
    >

      <span className="text-xs text-rose-400">
        {message}
      </span>

      <button
        type="button"
        className={UI.button}
        onClick={onRetry}
      >
        Reintentar
      </button>

    </div>
  );
}

// COMPONENTE DE ESTADÍSTICAS HISTÓRICAS
interface HistoricalProps {
  compact?: boolean;
  onOpenHistorical?: () => void;
}

interface HistoricalData {
  comparativa: ComparativaHistorica;
  mensual: RegistroMensual[];
  anual: RegistroAnual[];
  distribucion: DistribucionDelito[];
}

interface CatalogosHistoricos {
  municipios: MunicipioHistorico[];
  categorias: string[];
  metadatos: MetadatosHistoricos;
}

function HistoricalPanel({
  compact = false,
  onOpenHistorical,
}: HistoricalProps) {

  // ---------------------------------------------------
  // Filtros.
  // ---------------------------------------------------

  const [anio, setAnio] = useState(LAST_YEAR);
  const [municipio, setMunicipio] = useState("");
  const [categoria, setCategoria] = useState("");

  // ---------------------------------------------------
  // Información consultada.
  // ---------------------------------------------------

  const [catalogos, setCatalogos] =
    useState<CatalogosHistoricos | null>(null);

  const [data, setData] =
    useState<HistoricalData | null>(null);

  const [loading, setLoading] = useState(true);

  const [loadingCatalogos, setLoadingCatalogos] =
    useState(!compact);

  const [error, setError] = useState("");
  const [errorCatalogos, setErrorCatalogos] = useState("");

  const [revision, setRevision] = useState(0);
  const [revisionCatalogos, setRevisionCatalogos] = useState(0);

  // ---------------------------------------------------
  // Consultar catálogos.
  // La vista compacta no necesita cargar selectores.
  // ---------------------------------------------------

  useEffect(() => {
    if (compact) return;

    const controller = new AbortController();

    setLoadingCatalogos(true);
    setErrorCatalogos("");

    Promise.all([
      obtenerMunicipiosHistoricos(controller.signal),
      obtenerCategoriasHistoricas(controller.signal),
      obtenerMetadatosHistoricos(controller.signal),
    ])
      .then(([municipios, categorias, metadatos]) => {
        if (controller.signal.aborted) return;

        setCatalogos({
          municipios: municipios.municipios,
          categorias: categorias.tipos_delito,
          metadatos,
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setErrorCatalogos(mensajeError(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCatalogos(false);
        }
      });

    return () => controller.abort();

  }, [compact, revisionCatalogos]);

  // ---------------------------------------------------
  // Consultar estadísticas históricas.
  // ---------------------------------------------------

  useEffect(() => {

    const controller = new AbortController();

    setLoading(true);
    setError("");
    setData(null);

    const filtros: FiltrosHistoricos = {
      anio,
      municipio: municipio || undefined,
      tipo_delito: categoria || undefined,
    };

    Promise.all([

      obtenerComparativaHistorica(
        filtros,
        controller.signal
      ),

      obtenerSerieAnual(
        filtros,
        controller.signal
      ),

      // La vista compacta solamente carga
      // los indicadores y la gráfica anual.
      compact
        ? Promise.resolve(null)
        : obtenerSerieMensual(
            filtros,
            controller.signal
          ),

      compact
        ? Promise.resolve(null)
        : obtenerDistribucionHistorica(
            filtros,
            controller.signal
          ),

    ])
      .then(([comparativa, anual, mensual, distribucion]) => {

        if (controller.signal.aborted) return;

        setData({
          comparativa,
          anual: anual.serie,
          mensual: mensual?.serie ?? [],
          distribucion: distribucion?.distribucion ?? [],
        });

      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(mensajeError(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();

  }, [anio, municipio, categoria, compact, revision]);

  // Evitar mostrar resultados de filtros anteriores.
  const filtrosAplicados = data?.comparativa.actual.filtros;

  const datosActuales =
    data &&
    filtrosAplicados?.desde === `${anio}-01` &&
    filtrosAplicados?.hasta === `${anio}-12` &&
    filtrosAplicados?.municipio === (municipio || null) &&
    filtrosAplicados?.tipo_delito === (categoria || null)
      ? data
      : null;

  const resumen = datosActuales?.comparativa.actual;

  const variacion =
    datosActuales?.comparativa.variacion_pct;

  const nombreMunicipio = municipio
    ? catalogos?.municipios.find(
        (item) => item.clave_territorial === municipio
      )?.nombre ?? "Territorio seleccionado"
    : "Todo Jalisco";

  // ---------------------------------------------------
  // Indicadores históricos.
  // ---------------------------------------------------

  const indicadores: MetricCardProps[] = [
    {
      label: "INCIDENCIA REGISTRADA",
      value: formatoNumero(resumen?.incidencia_total),
      detail: `${nombreMunicipio} · ${anio}`,
      icon: Database,
      iconClass: "text-indigo-300 bg-indigo-500/10",
    },
    {
      label: "VARIACIÓN ANUAL",
      value: formatoPorcentaje(variacion),
      detail:
        datosActuales?.comparativa.motivo ??
        `Comparación con ${anio - 1}`,
      icon: TrendingUp,
      iconClass: "text-cyan-300 bg-cyan-500/10",
    },
    {
      label: "PROMEDIO MENSUAL",
      value: formatoNumero(resumen?.promedio_mensual, 2),
      detail: `${resumen?.meses_disponibles ?? 0} meses disponibles`,
      icon: CalendarDays,
      iconClass: "text-purple-300 bg-purple-500/10",
    },
    {
      label: "MUNICIPIOS INCLUIDOS",
      value: formatoNumero(resumen?.municipios),
      detail: "Cobertura histórica consultada",
      icon: MapPin,
      iconClass: "text-emerald-300 bg-emerald-500/10",
    },
  ];

  function restablecerFiltros() {
    setAnio(LAST_YEAR);
    setMunicipio("");
    setCategoria("");
  }

  // ---------------------------------------------------
  // Interfaz histórica.
  // ---------------------------------------------------

  return (
    <section className="min-w-0 space-y-4">

      {/* Encabezado */}

      <div className={UI.header}>

        <div className="min-w-0">

          <p className="mb-1 text-[10px] font-semibold tracking-widest text-cyan-400">
            FUENTE OFICIAL · SESNSP
          </p>

          <h3 className={UI.title}>
            {compact
              ? "Contexto histórico"
              : "Estadísticas históricas"}
          </h3>

          <p className={UI.description}>
            {nombreMunicipio} · {anio} · Incidencia registrada
          </p>

        </div>

        <div className="flex flex-wrap items-center gap-2">

          <button
            type="button"
            className={UI.button}
            disabled={loading}
            onClick={() => setRevision((n) => n + 1)}
          >

            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />

            Actualizar

          </button>

          {compact && onOpenHistorical && (
            <button
              type="button"
              className={UI.primaryButton}
              onClick={onOpenHistorical}
            >

              Ver análisis completo

              <ArrowRight className="h-3.5 w-3.5" />

            </button>
          )}

        </div>

      </div>

      {/* Filtros únicamente en la vista completa */}

      {!compact && (
        <article className={UI.card}>

          <div className={UI.header}>

            <h4 className="text-sm font-semibold">
              Filtros de análisis
            </h4>

            <button
              type="button"
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              onClick={restablecerFiltros}
            >
              Restablecer filtros
            </button>

          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3">

            {/* Año: ancho controlado de 112 px */}

            <div className="w-full min-w-0 sm:w-[112px]">

              <label
                htmlFor="historical-year"
                className={UI.label}
              >
                AÑO
              </label>

              <select
                id="historical-year"
                className={`${UI.select} mt-1.5`}
                value={anio}
                onChange={(e) => setAnio(Number(e.target.value))}
              >

                {YEARS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}

              </select>

            </div>

            {/* Municipio: ancho controlado de 220 px */}

            <div className="w-full min-w-0 sm:w-[220px]">

              <label
                htmlFor="historical-municipality"
                className={UI.label}
              >
                MUNICIPIO
              </label>

              <select
                id="historical-municipality"
                className={`${UI.select} mt-1.5`}
                value={municipio}
                disabled={!catalogos || loadingCatalogos}
                onChange={(e) => setMunicipio(e.target.value)}
              >

                <option value="">
                  Todo Jalisco
                </option>

                <optgroup label="Municipios de Jalisco">

                  {catalogos?.municipios
                    .filter((item) => item.es_municipio)
                    .map((item) => (
                      <option
                        key={item.clave_territorial}
                        value={item.clave_territorial}
                      >
                        {item.nombre}
                      </option>
                    ))}

                </optgroup>

                <optgroup label="Otros registros territoriales">

                  {catalogos?.municipios
                    .filter((item) => !item.es_municipio)
                    .map((item) => (
                      <option
                        key={item.clave_territorial}
                        value={item.clave_territorial}
                      >
                        {item.nombre}
                      </option>
                    ))}

                </optgroup>

              </select>

            </div>

            {/* Categoría: ancho controlado de 240 px */}

            <div className="w-full min-w-0 sm:w-[240px]">

              <label
                htmlFor="historical-category"
                className={UI.label}
              >
                TIPO DE DELITO
              </label>

              <select
                id="historical-category"
                className={`${UI.select} mt-1.5`}
                value={categoria}
                disabled={!catalogos || loadingCatalogos}
                onChange={(e) => setCategoria(e.target.value)}
              >

                <option value="">
                  Todas las categorías
                </option>

                {catalogos?.categorias.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}

              </select>

            </div>

          </div>

          {loadingCatalogos && (
            <p className="mt-3 text-xs text-slate-500">
              Cargando catálogos...
            </p>
          )}

          {errorCatalogos && (
            <div className="mt-3">
              <ErrorMessage
                message={errorCatalogos}
                onRetry={() =>
                  setRevisionCatalogos((n) => n + 1)
                }
              />
            </div>
          )}

        </article>
      )}

      {/* Estados de carga y error */}

      {loading && (
        <LoadingMessage text="Consultando información histórica..." />
      )}

      {error && (
        <ErrorMessage
          message={error}
          onRetry={() => setRevision((n) => n + 1)}
        />
      )}

      {!loading && resumen?.sin_datos && (
        <article className={UI.card}>
          <p className="text-xs text-slate-400">
            No existen datos para los filtros seleccionados.
          </p>
        </article>
      )}

      {/* Resultados históricos */}

      {!loading &&
        !error &&
        datosActuales &&
        resumen &&
        !resumen.sin_datos && (
          <>

            {/* Tarjetas KPI */}

            <div className={UI.metricGrid}>

              {indicadores.map((item) => (
                <MetricCard key={item.label} {...item} />
              ))}

            </div>

            {/* Gráficas mensual y anual */}

            <div className={compact ? "space-y-3" : UI.chartGrid}>

              {!compact && (
                <ChartCard
                  title="Evolución mensual"
                  description={`${nombreMunicipio} · ${anio}`}
                >

                  <div className={UI.chart}>

                    <ResponsiveContainer width="100%" height="100%">

                      <AreaChart data={datosActuales.mensual}>

                        <defs>
                          <linearGradient
                            id="monthlyHistoricalGradient"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor="#6366f1"
                              stopOpacity={0.4}
                            />
                            <stop
                              offset="95%"
                              stopColor="#6366f1"
                              stopOpacity={0}
                            />
                          </linearGradient>
                        </defs>

                        <CartesianGrid
                          vertical={false}
                          stroke="rgba(148,163,184,.10)"
                        />

                        <XAxis
                          dataKey="nombre_mes"
                          stroke="#64748b"
                          tickLine={false}
                          axisLine={false}
                          fontSize={10}
                        />

                        <YAxis
                          stroke="#64748b"
                          tickLine={false}
                          axisLine={false}
                          allowDecimals={false}
                          fontSize={10}
                        />

                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          itemStyle={{ color: "#e2e8f0" }}
                        />

                        <Area
                          type="linear"
                          dataKey="cantidad"
                          name="Incidencia registrada"
                          stroke="#818cf8"
                          strokeWidth={2}
                          fill="url(#monthlyHistoricalGradient)"
                        />

                      </AreaChart>

                    </ResponsiveContainer>

                  </div>

                  <p className="mt-3 text-xs text-slate-500">
                    Cobertura: {resumen.meses_disponibles} de{" "}
                    {resumen.meses_solicitados} meses.
                  </p>

                </ChartCard>
              )}

              <ChartCard
                title="Evolución histórica anual"
                description={`${nombreMunicipio} · 2015–2025`}
              >

                <div className={UI.chart}>

                  <ResponsiveContainer width="100%" height="100%">

                    <BarChart data={datosActuales.anual}>

                      <CartesianGrid
                        vertical={false}
                        stroke="rgba(148,163,184,.10)"
                      />

                      <XAxis
                        dataKey="anio"
                        stroke="#64748b"
                        tickLine={false}
                        axisLine={false}
                        fontSize={10}
                      />

                      <YAxis
                        stroke="#64748b"
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                        fontSize={10}
                      />

                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        itemStyle={{ color: "#e2e8f0" }}
                        cursor={{ fill: "rgba(148,163,184,.05)" }}
                      />

                      <Bar
                        dataKey="cantidad"
                        name="Incidencia registrada"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={48}
                      >

                        {datosActuales.anual.map((item) => (
                          <Cell
                            key={item.anio}
                            fill={
                              item.anio === anio
                                ? "#22d3ee"
                                : "#6366f1"
                            }
                          />
                        ))}

                      </Bar>

                    </BarChart>

                  </ResponsiveContainer>

                </div>

                <p className="mt-3 text-xs text-slate-500">
                  Fuente: SESNSP · El año seleccionado se resalta en cian.
                </p>

                {datosActuales.anual.some(
                  (item) => !item.anio_completo
                ) && (
                  <p className="mt-2 text-xs text-amber-400">
                    La serie contiene años con cobertura incompleta.
                  </p>
                )}

              </ChartCard>

            </div>

            {/* Distribución y comparación detallada */}

            {!compact && (
              <div className={UI.chartGrid}>

                <ChartCard
                  title="Distribución por tipo de delito"
                  description="Participación dentro del periodo seleccionado."
                >

                  <div className="simpd-scrollbar mt-4 max-h-[330px] space-y-4 overflow-y-auto pr-3">

                    {datosActuales.distribucion.map((item) => (
                      <div
                        key={item.tipo_delito}
                        className="space-y-2"
                      >

                        <div className="flex items-center justify-between gap-3 text-xs">

                          <span className="min-w-0 break-words text-slate-300">
                            {item.tipo_delito}
                          </span>

                          <strong className="shrink-0 tabular-nums">

                            {formatoNumero(item.cantidad)}

                            <small className="ml-2 font-normal text-slate-500">
                              {item.porcentaje == null
                                ? "—"
                                : `${item.porcentaje.toFixed(2)}%`}
                            </small>

                          </strong>

                        </div>

                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">

                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-400"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(0, item.porcentaje ?? 0)
                              )}%`,
                            }}
                          />

                        </div>

                      </div>
                    ))}

                    {datosActuales.distribucion.length === 0 && (
                      <p className="text-xs text-slate-500">
                        Sin información disponible.
                      </p>
                    )}

                  </div>

                </ChartCard>

                <ChartCard
                  title="Comparación anual"
                  description="Comparación entre periodos equivalentes."
                >

                  {datosActuales.comparativa.comparable ? (

                    <div className="mt-4 space-y-3">

                      <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">

                        <p className="text-xs text-slate-500">
                          Periodo anterior · {anio - 1}
                        </p>

                        <strong className="mt-2 block text-xl tabular-nums">
                          {formatoNumero(
                            datosActuales.comparativa.anterior
                              ?.incidencia_total
                          )}
                        </strong>

                      </div>

                      <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">

                        <p className="text-xs text-slate-500">
                          Periodo actual · {anio}
                        </p>

                        <strong className="mt-2 block text-xl tabular-nums">
                          {formatoNumero(resumen.incidencia_total)}
                        </strong>

                      </div>

                      <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">

                        <p className="text-xs text-slate-500">
                          Variación registrada
                        </p>

                        <strong className="mt-2 block text-xl text-cyan-300">
                          {formatoPorcentaje(variacion)}
                        </strong>

                        <p className="mt-1 text-xs text-slate-500">
                          Diferencia:{" "}
                          {formatoNumero(
                            datosActuales.comparativa.diferencia
                          )}
                        </p>

                      </div>

                    </div>

                  ) : (

                    <p className="mt-4 text-xs text-slate-400">
                      {datosActuales.comparativa.motivo ??
                        "No existe un periodo comparable."}
                    </p>

                  )}

                </ChartCard>

              </div>
            )}

          </>
        )}

      {/* Procedencia y limitaciones */}

      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">

        <div className="flex items-start gap-2">

          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />

          <div className="space-y-1 text-xs leading-relaxed text-slate-400">

            <p>
              Fuente: SESNSP · Metodología 2015–2025.
            </p>

            <p>
              Información municipal histórica, independiente
              de las detecciones operativas de SIMPD.
            </p>

            {!compact && catalogos?.metadatos && (
              <>

                <p>
                  Registros normalizados:{" "}
                  {formatoNumero(
                    catalogos.metadatos.registros_normalizados
                  )}
                </p>

                <p className="break-words">
                  {catalogos.metadatos.limitaciones}
                </p>

              </>
            )}

          </div>

        </div>

      </div>

    </section>
  );
}

// =====================================================
// 5. COMPONENTE DE INTELIGENCIA OPERATIVA
// =====================================================

interface OperationalProps {
  onOpenHistorical: () => void;
}

function OperationalAnalytics({
  onOpenHistorical,
}: OperationalProps) {

  // Estados originales del módulo.
  const [period, setPeriod] = useState("30");

  const [data, setData] =
    useState<Analytics | null>(null);

  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [revision, setRevision] = useState(0);

  // Consultar las estadísticas operativas originales.
  useEffect(() => {

    const controller = new AbortController();

    setData(null);
    setError("");

    obtenerEstadisticas(period, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setData(value);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(mensajeError(error));
        }
      });

    return () => controller.abort();

  }, [period, revision]);

  // Mantener la exportación PDF original.
  async function exportAnalysis() {

    if (!data) return;

    setExporting(true);
    setExportError("");

    try {

      const report = await generarReporte(
        "Resumen ejecutivo",
        data.desde,
        data.hasta
      );

      await descargarReporte(report.id);

    } catch (error) {

      setExportError(mensajeError(error));

    } finally {

      setExporting(false);

    }
  }

  // Indicadores operativos originales.
  const metrics: MetricCardProps[] = [
    {
      label: "EVENTOS REGISTRADOS",
      value: formatoNumero(data?.total),
      detail: "Incluye detecciones; no implica delitos confirmados.",
      change:
        data?.cambio_pct == null
          ? undefined
          : formatoPorcentaje(data.cambio_pct),
      icon: AlertTriangle,
      iconClass: "text-indigo-300 bg-indigo-500/10",
    },
    {
      label: "ATENCIÓN DE ALERTAS",
      value:
        data?.respuesta_min == null
          ? "Sin datos"
          : `${formatoNumero(data.respuesta_min, 2)} min`,
      detail: "Promedio de alertas con fecha de atención.",
      icon: Clock3,
      iconClass: "text-cyan-300 bg-cyan-500/10",
    },
    {
      label: "RIESGO BASE PROMEDIO",
      value:
        data?.riesgo_base_promedio == null
          ? "Sin datos"
          : `${formatoNumero(data.riesgo_base_promedio, 2)} /100`,
      detail: "Indicador base no verificado de las zonas registradas.",
      icon: TrendingUp,
      iconClass: "text-purple-300 bg-purple-500/10",
    },
    {
      label: "EVENTOS CERRADOS / RESUELTOS",
      value:
        data?.resolucion_pct == null
          ? "Sin datos"
          : `${formatoNumero(data.resolucion_pct, 2)}%`,
      detail: `${data?.resueltos ?? 0} de ${data?.total ?? 0} eventos del periodo.`,
      icon: CheckCircle2,
      iconClass: "text-emerald-300 bg-emerald-500/10",
    },
  ];

  return (
    <div className="min-w-0 space-y-4">

      {/* Encabezado operativo */}

      <div className={UI.header}>

        <div>

          <p className="mb-1 text-[10px] font-semibold tracking-widest text-cyan-400">
            ANÁLISIS DE REGISTROS
          </p>

          <h3 className={UI.title}>
            Inteligencia operativa
          </h3>

          <p className={UI.description}>
            Estadísticas de SIMPD almacenadas en PostgreSQL.
          </p>

        </div>

        <div className="flex flex-wrap items-center gap-2">

          {/* Selector compacto */}

          <div className="w-[145px] max-w-full">

            <select
              aria-label="Periodo operativo"
              className={UI.select}
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >

              <option value="7">
                Últimos 7 días
              </option>

              <option value="30">
                Últimos 30 días
              </option>

              <option value="90">
                Últimos 90 días
              </option>

            </select>

          </div>

          <button
            type="button"
            className={UI.button}
            disabled={!data && !error}
            onClick={() => setRevision((n) => n + 1)}
            aria-label="Actualizar estadísticas operativas"
          >

            <RefreshCw className="h-3.5 w-3.5" />

            Actualizar

          </button>

          <button
            type="button"
            className={UI.primaryButton}
            disabled={!data || exporting}
            onClick={exportAnalysis}
          >

            <Download className="h-3.5 w-3.5" />

            {exporting ? "Exportando..." : "Exportar análisis"}

          </button>

        </div>

      </div>

      {/* Estados operativos */}

      {error && (
        <ErrorMessage
          message={error}
          onRetry={() => setRevision((n) => n + 1)}
        />
      )}

      {exportError && (
        <ErrorMessage
          message={exportError}
          onRetry={exportAnalysis}
        />
      )}

      {!data && !error && (
        <LoadingMessage text="Consultando estadísticas operativas..." />
      )}

      {data && (
        <>

          <p className="text-xs text-slate-500">
            Periodo: {data.desde} a {data.hasta}
          </p>

          {/* Tarjetas originales */}

          <div className={UI.metricGrid}>

            {metrics.map((metric) => (
              <MetricCard
                key={metric.label}
                {...metric}
              />
            ))}

          </div>

          {/* Gráficas operativas originales */}

          <div className={UI.chartGrid}>

            <ChartCard
              title="Eventos por periodo"
              description="Eventos registrados y resueltos."
            >

              <div className={UI.chart}>

                <ResponsiveContainer width="100%" height="100%">

                  <AreaChart data={data.incidentData}>

                    <defs>

                      <linearGradient
                        id="operationalIncidentGradient"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >

                        <stop
                          offset="5%"
                          stopColor="#6366f1"
                          stopOpacity={0.4}
                        />

                        <stop
                          offset="95%"
                          stopColor="#6366f1"
                          stopOpacity={0}
                        />

                      </linearGradient>

                    </defs>

                    <CartesianGrid
                      vertical={false}
                      stroke="rgba(148,163,184,.10)"
                    />

                    <XAxis
                      dataKey="day"
                      stroke="#64748b"
                      tickLine={false}
                      axisLine={false}
                      fontSize={10}
                    />

                    <YAxis
                      stroke="#64748b"
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                      fontSize={10}
                    />

                    <Tooltip contentStyle={TOOLTIP_STYLE} />

                    <Area
                      type="linear"
                      dataKey="registrados"
                      name="Registrados"
                      stroke="#6366f1"
                      strokeWidth={2}
                      fill="url(#operationalIncidentGradient)"
                    />

                    <Area
                      type="linear"
                      dataKey="resueltos"
                      name="Resueltos"
                      stroke="#22d3ee"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      fill="transparent"
                    />

                  </AreaChart>

                </ResponsiveContainer>

              </div>

              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-400">

                <span className="flex items-center gap-2">
                  <i className="h-2 w-2 rounded-full bg-indigo-500" />
                  Registrados
                </span>

                <span className="flex items-center gap-2">
                  <i className="h-2 w-2 rounded-full bg-cyan-400" />
                  Resueltos
                </span>

              </div>

              <p className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-500">
                Comparación con el periodo anterior:{" "}
                {formatoPorcentaje(data.cambio_pct)}
              </p>

            </ChartCard>

            <ChartCard
              title="Distribución de severidad"
              description="Clasificación de los eventos operativos."
            >

              <div className="relative mx-auto h-[200px] max-w-[230px]">

                {data.total > 0 ? (

                  <ResponsiveContainer width="100%" height="100%">

                    <PieChart>

                      <Pie
                        data={data.riskData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={55}
                        outerRadius={78}
                        paddingAngle={2}
                      >

                        {data.riskData.map((item) => (
                          <Cell
                            key={item.name}
                            fill={item.color}
                          />
                        ))}

                      </Pie>

                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        itemStyle={{ color: "#e2e8f0" }}
                      />

                    </PieChart>

                  </ResponsiveContainer>

                ) : (

                  <div className="absolute inset-0 grid place-items-center">

                    <div className="h-[156px] w-[156px] rounded-full border-[20px] border-slate-800" />

                  </div>

                )}

                <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">

                  <strong className="text-2xl tabular-nums">
                    {formatoNumero(data.total)}
                  </strong>

                  <span className="text-[10px] tracking-widest text-slate-500">
                    TOTAL
                  </span>

                </div>

              </div>

              <div className="space-y-3 border-t border-slate-800 pt-3">

                {data.riskData.map((item) => (
                  <div
                    key={item.name}
                    className="grid grid-cols-[10px_1fr_auto] items-center gap-2 text-xs"
                  >

                    <i
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />

                    <span className="text-slate-400">
                      {item.name}
                    </span>

                    <strong className="tabular-nums">

                      {data.total > 0
                        ? Math.round(
                            (item.value / data.total) * 100
                          )
                        : 0}%

                      <small className="ml-2 font-normal text-slate-500">
                        {item.value}
                      </small>

                    </strong>

                  </div>
                ))}

              </div>

            </ChartCard>

          </div>

          {/* Actividad registrada por zonas */}

          <ChartCard
            title="Zonas con actividad registrada"
            description="Eventos asociados a zonas durante el periodo seleccionado."
          >

            <div className="mt-4 space-y-4">

              {data.zones.length === 0 && (
                <p className="text-xs text-slate-500">
                  Sin eventos asociados a zonas en este periodo.
                </p>
              )}

              {data.zones.map((zone) => (
                <div
                  key={zone.id}
                  className="space-y-2"
                >

                  <div className="flex items-center justify-between gap-3 text-xs">

                    <span className="min-w-0 break-words text-slate-300">
                      {zone.name}
                    </span>

                    <strong className="shrink-0 tabular-nums">
                      {zone.value}
                    </strong>

                  </div>

                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">

                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-400"
                      style={{ width: zone.width }}
                    />

                  </div>

                </div>
              ))}

            </div>

          </ChartCard>

        </>
      )}

      {/* ===============================================
          CONTEXTO HISTÓRICO INTEGRADO

          Se consulta independientemente del estado de
          las estadísticas operativas.
      =============================================== */}

      <div className="border-t border-slate-800 pt-5">

        <HistoricalPanel
          compact
          onOpenHistorical={onOpenHistorical}
        />

      </div>

    </div>
  );
}

// =====================================================
// 6. COMPONENTE PRINCIPAL EXPORTADO
// =====================================================

type AnalyticsTab = "operativo" | "historico";

export function AnalyticsView() {

  const [tab, setTab] =
    useState<AnalyticsTab>("operativo");

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

      {/* Navegación interna del módulo */}

      <nav
        aria-label="Vistas de estadísticas"
        className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 px-4 py-3 md:px-6"
      >

        <button
          type="button"
          aria-pressed={tab === "operativo"}
          onClick={() => setTab("operativo")}
          className={`
            flex h-9 items-center gap-2 rounded-lg
            border px-3 text-xs font-semibold transition
            ${
              tab === "operativo"
                ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                : "border-transparent text-slate-400 hover:bg-slate-800"
            }
          `}
        >

          <Activity className="h-3.5 w-3.5" />

          Inteligencia operativa

        </button>

        <button
          type="button"
          aria-pressed={tab === "historico"}
          onClick={() => setTab("historico")}
          className={`
            flex h-9 items-center gap-2 rounded-lg
            border px-3 text-xs font-semibold transition
            ${
              tab === "historico"
                ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-300"
                : "border-transparent text-slate-400 hover:bg-slate-800"
            }
          `}
        >

          <History className="h-3.5 w-3.5" />

          Estadísticas históricas

        </button>

      </nav>

      {/* Contenido principal */}

      <div className={UI.page}>

        <div className={UI.container}>

          {tab === "operativo" ? (

            <OperationalAnalytics
              onOpenHistorical={() => setTab("historico")}
            />

          ) : (

            <HistoricalPanel />

          )}

        </div>

      </div>

    </div>
  );
}