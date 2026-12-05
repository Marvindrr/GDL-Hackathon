/**
 * Servicio HTTP de estadísticas históricas de SIMPD.
 * Centraliza las consultas al backend Flask.
 */

// =====================================================
// TIPOS
// =====================================================

export interface FiltrosHistoricos {
  anio: number;
  municipio?: string;
  tipo_delito?: string;
}

export interface FiltrosAplicados {
  desde: string;
  hasta: string;
  municipio: string | null;
  tipo_delito: string | null;
  metodologia: string;
}

export interface MunicipioHistorico {
  clave_territorial: string;
  nombre: string;
  es_municipio: boolean;
  id_municipio: number | null;
}

export interface CatalogoMunicipios {
  municipios: MunicipioHistorico[];
  total_municipios: number;
  total_territorios: number;
}

export interface ClasificacionHistorica {
  id_clasificacion: number;
  bien_juridico: string;
  tipo_delito: string;
  subtipo_delito: string;
  modalidad: string;
}

export interface CatalogoCategorias {
  metodologia: string;
  tipos_delito: string[];
  clasificaciones: ClasificacionHistorica[];
  total_clasificaciones: number;
}

export interface ResumenHistorico {
  fuente: string;
  metodologia: string;
  filtros: FiltrosAplicados;
  incidencia_total: number | null;
  registros_normalizados: number;
  promedio_mensual: number | null;
  municipios: number;
  territorios: number;
  meses_disponibles: number;
  meses_solicitados: number;
  sin_datos: boolean;
}

export interface RegistroMensual {
  periodo: string;
  anio: number;
  mes: number;
  nombre_mes: string;
  cantidad: number;
  registros: number;
}

export interface RegistroAnual {
  anio: number;
  cantidad: number;
  meses: number;
  anio_completo: boolean;
}

export interface SerieMensual {
  filtros: FiltrosAplicados;
  serie: RegistroMensual[];
  meses_disponibles: number;
  meses_solicitados: number;
}

export interface SerieAnual {
  filtros: FiltrosAplicados;
  serie: RegistroAnual[];
}

export interface DistribucionDelito {
  tipo_delito: string;
  cantidad: number;
  porcentaje: number | null;
}

export interface DistribucionHistorica {
  filtros: FiltrosAplicados;
  total: number | null;
  distribucion: DistribucionDelito[];
}

export interface ComparativaHistorica {
  actual: ResumenHistorico;
  anterior: ResumenHistorico | null;
  diferencia: number | null;
  variacion_pct: number | null;
  comparable: boolean;
  motivo: string | null;
}

export interface MetadatosHistoricos {
  fuente: string;
  metodologia: string;
  entidad: string;
  clave_entidad: number;
  granularidad: string;
  desde: string | null;
  hasta: string | null;
  ultima_actualizacion: string | null;
  registros_normalizados: number;
  incidencia_total: number | null;
  incluye_municipio_no_especificado: boolean;
  archivo_origen: string;
  limitaciones: string;
}

// =====================================================
// CONFIGURACIÓN HTTP
// =====================================================

const API = "/api/historicos";

async function request<T>(
  endpoint: string,
  signal?: AbortSignal
): Promise<T> {

  const response = await fetch(`${API}${endpoint}`, {
    method: "GET",
    signal,
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);

    throw new Error(
      body?.error ?? `Error HTTP ${response.status}`
    );
  }

  return response.json() as Promise<T>;
}

// =====================================================
// PARÁMETROS DE CONSULTA
// =====================================================

function construirParametros(
  filtros: FiltrosHistoricos,
  incluirAnio = true
): string {

  const params = new URLSearchParams();

  if (incluirAnio) {
    params.set("anio", String(filtros.anio));
  }

  if (filtros.municipio) {
    params.set("municipio", filtros.municipio);
  }

  if (filtros.tipo_delito) {
    params.set("tipo_delito", filtros.tipo_delito);
  }

  const query = params.toString();

  return query ? `?${query}` : "";
}

// =====================================================
// CATÁLOGOS Y METADATOS
// =====================================================

export function obtenerMunicipiosHistoricos(
  signal?: AbortSignal
) {
  return request<CatalogoMunicipios>(
    "/municipios",
    signal
  );
}

export function obtenerCategoriasHistoricas(
  signal?: AbortSignal
) {
  return request<CatalogoCategorias>(
    "/categorias",
    signal
  );
}

export function obtenerMetadatosHistoricos(
  signal?: AbortSignal
) {
  return request<MetadatosHistoricos>(
    "/metadatos",
    signal
  );
}

// =====================================================
// ESTADÍSTICAS
// =====================================================

export function obtenerResumenHistorico(
  filtros: FiltrosHistoricos,
  signal?: AbortSignal
) {
  return request<ResumenHistorico>(
    `/resumen${construirParametros(filtros)}`,
    signal
  );
}

export function obtenerSerieMensual(
  filtros: FiltrosHistoricos,
  signal?: AbortSignal
) {
  return request<SerieMensual>(
    `/serie-mensual${construirParametros(filtros)}`,
    signal
  );
}

export function obtenerSerieAnual(
  filtros: FiltrosHistoricos,
  signal?: AbortSignal
) {
  return request<SerieAnual>(
    `/serie-anual${construirParametros(filtros, false)}`,
    signal
  );
}

export function obtenerDistribucionHistorica(
  filtros: FiltrosHistoricos,
  signal?: AbortSignal
) {
  return request<DistribucionHistorica>(
    `/distribucion${construirParametros(filtros)}`,
    signal
  );
}

export function obtenerComparativaHistorica(
  filtros: FiltrosHistoricos,
  signal?: AbortSignal
) {
  return request<ComparativaHistorica>(
    `/comparativa${construirParametros(filtros)}`,
    signal
  );
}