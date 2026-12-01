export interface Analytics {
  desde: string; hasta: string; total: number; previo: number; resueltos: number;
  cambio_pct: number | null; respuesta_min: number | null; riesgo_base_promedio: number | null; resolucion_pct: number | null;
  incidentData: {day: string; registrados: number; resueltos: number}[];
  riskData: {name: string; value: number; color: string}[];
  zones: {id: number; name: string; value: number; width: string}[];
}
export interface Report {id: number; name: string; type: string; period: string; status: string; author: string; initials: string; created_at: string}
export interface ReportList {
  reportes: Report[];
  total: number;
  este_mes: number;
  mes_anterior?: number;
  pendientes_revision?: number | null;
  programados?: number | null;
  cumplimiento_documental_pct?: number | null;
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
export async function descargarReporte(id: number) {
  const response = await fetch(`/api/reportes/${id}/pdf`);
  if (!response.ok) throw new Error(`No se pudo descargar el PDF (HTTP ${response.status}).`);
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement('a'); a.href = url; a.download = `SIMPD-${id}.pdf`; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
