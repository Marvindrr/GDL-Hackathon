export interface Analytics {
  desde: string; hasta: string; total: number; previo: number; resueltos: number;
  cambio_pct: number | null; respuesta_min: number | null; riesgo_base_promedio: number | null; resolucion_pct: number | null;
  incidentData: {day: string; registrados: number; resueltos: number}[];
  riskData: {name: string; value: number; color: string}[];
  zones: {id: number; name: string; value: number; width: string}[];
}
export type EstadoRevision = 'pendiente' | 'aprobado' | 'correcciones';
export interface Report {id: number; name: string; type: string; period: string; status: string; author: string; initials: string; created_at: string; estado_revision: EstadoRevision; version_revision: number}
export interface RevisionInforme {id: number; estado_anterior: string; estado_nuevo: string; observaciones: string; revisor: string; fecha: string}
// Estructura de la respuesta GET /api/reportes.
export interface ReportList {
  reportes: Report[];                                         //Bilbioteca de informes.
  total: number;                                             //Total historico de reportes.
  este_mes: number;                                         //Informes generados durante el mes actual.
  mes_anterior?: number;                                   //Informes generados el mes anterior.
  pendientes_revision?: number | null;                    //Cantidad de informes pendientes de revision.
  programados?: number | null;                           //Cantidad de programaciones pendientes
  proxima_ejecucion?: string | null;                    //Fecha y hora de la proxima ejecusion
  aprobados_mes?: number;                              //Cantidad de informes aprovados este mes
  cumplimiento_documental_pct?: number | null;        //porcentaje del cumplimiento documental

}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? `Error HTTP ${response.status}`);
  }
  return response.json() as Promise<T>;
}
export const obtenerEstadisticas = (dias: string, signal?: AbortSignal) => request<Analytics>(`/api/estadisticas/resumen?dias=${encodeURIComponent(dias)}`, {signal});
export const obtenerReportes = (signal?: AbortSignal) => request<ReportList>('/api/reportes', {signal});
export const generarReporte = (tipo: string, desde: string, hasta: string) => request<Report>('/api/reportes', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({tipo, desde, hasta})});
export const revisarReporte = (id: number, estado: EstadoRevision, observaciones: string, version: number, clave: string) => request<Report>(`/api/reportes/${id}/revision`, {method: 'PATCH', headers: {'Content-Type': 'application/json', 'X-Review-Key': clave}, body: JSON.stringify({estado, observaciones, version})});
export const historialReporte = (id: number, clave: string) => request<{historial: RevisionInforme[]}>(`/api/reportes/${id}/revision`, {headers: {'X-Review-Key': clave}, cache: 'no-store'});
export async function descargarReporte(id: number) {
  const response = await fetch(`/api/reportes/${id}/pdf`);
  if (!response.ok) throw new Error(`No se pudo descargar el PDF (HTTP ${response.status}).`);
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement('a'); a.href = url; a.download = `SIMPD-${id}.pdf`; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Frecuencias admitidas por el backend.
export type FrecuenciaReporte = "diaria" | "semanal";

// Estructura de una programación recibida desde Flask.
export interface ProgramacionReporte {
  id: number;
  tipo: string;
  frecuencia: FrecuenciaReporte;
  hora: string;
  activa: boolean;
  proxima_ejecucion: string;
  ultima_ejecucion: string | null;
}

// Datos necesarios para crear una programación.
export interface NuevaProgramacion {
  tipo: string;
  frecuencia: FrecuenciaReporte;
  hora: string;
}

// Obtener todas las programaciones.
export const obtenerProgramaciones = (
  signal?: AbortSignal
) =>
  request<{ programaciones: ProgramacionReporte[] }>(
    "/api/reportes/programaciones",
    { signal }
  );

// Crear una programación utilizando la autorización local.
export const crearProgramacion = (
  datos: NuevaProgramacion,
  clave: string
) =>
  request<ProgramacionReporte>(
    "/api/reportes/programaciones",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "X-Review-Key": clave,
      },

      body: JSON.stringify(datos),
    }
  );

// Activar o pausar una programación existente.
export const cambiarEstadoProgramacion = (
  id: number,
  activa: boolean,
  clave: string
) =>
  request<ProgramacionReporte>(
    `/api/reportes/programaciones/${id}`,
    {
      method: "PATCH",

      headers: {
        "Content-Type": "application/json",
        "X-Review-Key": clave,
      },

      body: JSON.stringify({ activa }),
    }
  );
