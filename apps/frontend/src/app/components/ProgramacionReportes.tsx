import { useEffect, useState } from "react";

import {
  CalendarClock,
  CalendarPlus,
  Pause,
  Play,
  RefreshCw,
} from "lucide-react";

import {
  obtenerProgramaciones,
  crearProgramacion,
  cambiarEstadoProgramacion,
  type ProgramacionReporte,
  type FrecuenciaReporte,
} from "../services/estadisticas-reportes.service";


// Propiedad utilizada para actualizar los indicadores
// del componente padre cuando existe algún cambio.
interface Props {
  onChange: () => void;
}


// Clases compartidas por los campos del formulario.
// Evitamos repetir los mismos estilos.
const fieldClass =
  "mt-2 w-full rounded-lg border border-slate-700 " +
  "bg-slate-950 px-3 py-2.5 text-xs text-slate-300 " +
  "outline-none focus:border-indigo-500";


export function ProgramacionReportes({ onChange }: Props) {

  // Configuración del formulario.
  const [tipo, setTipo] = useState("Resumen ejecutivo");

  const [frecuencia, setFrecuencia] =
    useState<FrecuenciaReporte>("diaria");

  const [hora, setHora] = useState("18:00");

  const [clave, setClave] = useState("");

  // Programaciones obtenidas desde PostgreSQL.
  const [programaciones, setProgramaciones] =
    useState<ProgramacionReporte[]>([]);

  // Estados de la interfaz.
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");


  // Consultar las programaciones cuando se monta
  // el componente por primera vez.
  useEffect(() => {

    const controller = new AbortController();

    obtenerProgramaciones(controller.signal)

      .then(data => {
        if (!controller.signal.aborted) {
          setProgramaciones(data.programaciones);
        }
      })

      .catch(e => {
        if (!controller.signal.aborted) {
          setError(e.message);
        }
      })

      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    // Cancelar la petición si el usuario cambia de módulo.
    return () => controller.abort();

  }, []);


  // Actualiza la lista y las tarjetas del componente padre.
  async function actualizarLista() {

    const data = await obtenerProgramaciones();

    setProgramaciones(data.programaciones);

    onChange();
  }


  // Crear una nueva programación.
  async function guardar() {

    if (!clave.trim() || !hora || busy) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {

      await crearProgramacion(
        {
          tipo,
          frecuencia,
          hora,
        },
        clave.trim()
      );

      setMessage("Programación guardada correctamente.");

      await actualizarLista();

    } catch (e) {

      setError(
        e instanceof Error
          ? e.message
          : "Error al programar informe."
      );

    } finally {

      setBusy(false);

      // No conservar la clave después de utilizarla.
      setClave("");
    }
  }


  // Pausar o reactivar una programación.
  async function cambiarEstado(
    programacion: ProgramacionReporte
  ) {

    if (!clave.trim() || busy) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {

      await cambiarEstadoProgramacion(
        programacion.id,
        !programacion.activa,
        clave.trim()
      );

      setMessage(
        programacion.activa
          ? "Programación pausada."
          : "Programación reactivada."
      );

      await actualizarLista();

    } catch (e) {

      setError(
        e instanceof Error
          ? e.message
          : "Error al actualizar programación."
      );

    } finally {

      setBusy(false);
      setClave("");
    }
  }


  // Convertir las fechas del backend a hora de Guadalajara.
  function formatearFecha(fecha: string) {

    return new Date(fecha).toLocaleString("es-MX", {
      timeZone: "America/Mexico_City",
      dateStyle: "medium",
      timeStyle: "short",
    });
  }


  return (

    <article className="
      rounded-xl border border-slate-800
      bg-slate-900/70 p-5 space-y-5
    ">

      {/* Encabezado del componente */}

      <div className="flex items-center gap-3">

        <span className="
          grid h-10 w-10 place-items-center
          rounded-lg bg-indigo-500/10
          text-indigo-300
        ">
          <CalendarClock className="h-5 w-5" />
        </span>

        <div>
          <h4 className="font-semibold">
            Programar reporte
          </h4>

          <p className="text-xs text-slate-500">
            Automatiza la generación de informes
          </p>
        </div>

      </div>


      {/* Formulario de programación */}

      <div className="space-y-4">

        <label className="
          block text-[10px] font-semibold
          tracking-wider text-slate-500
        ">

          TIPO DE REPORTE

          <select
            value={tipo}
            onChange={e => setTipo(e.target.value)}
            className={fieldClass}
          >
            <option>Resumen ejecutivo</option>
            <option>Eventos por zona</option>
          </select>

        </label>


        <div className="grid grid-cols-2 gap-3">

          <label className="text-xs text-slate-400">

            Frecuencia

            <select
              value={frecuencia}
              onChange={e =>
                setFrecuencia(
                  e.target.value as FrecuenciaReporte
                )
              }
              className={fieldClass}
            >
              <option value="diaria">
                Diaria
              </option>

              <option value="semanal">
                Cada lunes
              </option>
            </select>

          </label>


          <label className="text-xs text-slate-400">

            Hora

            <input
              type="time"
              value={hora}
              onChange={e => setHora(e.target.value)}
              className={fieldClass}
            />

          </label>

        </div>


        {/* Clave compartida del módulo de revisión */}

        <label className="block text-xs text-slate-400">

          Clave de autorización

          <input
            type="password"
            value={clave}
            onChange={e => setClave(e.target.value)}
            autoComplete="off"
            className={fieldClass}
          />

        </label>


        {/* Botón principal */}

        <button
          type="button"
          onClick={guardar}
          disabled={busy || !clave.trim() || !hora}
          className="
            flex w-full items-center justify-center
            gap-2 rounded-lg bg-indigo-600
            px-4 py-2.5 text-sm font-semibold
            text-white transition-colors
            hover:bg-indigo-500
            disabled:cursor-not-allowed
            disabled:opacity-50
          "
        >

          <CalendarPlus className="h-4 w-4" />

          {busy ? "Procesando..." : "Programar reporte"}

        </button>

      </div>


      {/* Mensajes de error y éxito */}

      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}

      {message && (
        <p role="status" className="text-xs text-emerald-400">
          {message}
        </p>
      )}


      {/* Lista de programaciones existentes */}

      <div className="border-t border-slate-800 pt-4">

        <div className="
          mb-3 flex items-center justify-between
        ">

          <h5 className="text-sm font-semibold">
            Programaciones existentes
          </h5>

          <button
            type="button"
            aria-label="Actualizar programaciones"
            disabled={busy}
            onClick={async () => {
              setError("");

              try {
                await actualizarLista();
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "No se pudo actualizar."
                );
              }
            }}
            className="
              rounded-lg border border-slate-700
              p-2 text-slate-400
              hover:text-cyan-300
              hover:border-cyan-500/50
            "
          >
            <RefreshCw className="h-4 w-4" />
          </button>

        </div>


        {loading && (
          <p className="text-xs text-slate-500">
            Cargando programaciones...
          </p>
        )}

        {!loading && programaciones.length === 0 && (
          <p className="text-xs text-slate-500">
            No existen reportes programados.
          </p>
        )}


        <div className="space-y-3">

          {programaciones.map(programacion => (

            <div
              key={programacion.id}
              className="
                rounded-lg border border-slate-800
                bg-slate-950/50 p-3
              "
            >

              <div className="
                flex items-center justify-between gap-2
              ">

                <div>

                  <p className="text-xs font-semibold">
                    {programacion.tipo}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {programacion.frecuencia === "diaria"
                      ? "Diaria"
                      : "Cada lunes"}
                    {" · "}
                    {programacion.hora}
                  </p>

                </div>


                {/* Estado de la programación */}

                <span className={`rounded-md px-2 py-1
                  text-[10px] font-semibold
                  ${programacion.activa
                    ? "bg-emerald-500/10 text-emerald-400"
                    : "bg-amber-500/10 text-amber-300"
                  }`}
                >
                  {programacion.activa ? "Activa" : "Pausada"}
                </span>

              </div>


              <p className="mt-3 text-xs text-slate-500">

                {programacion.activa
                  ? `Próxima: ${formatearFecha(
                      programacion.proxima_ejecucion
                    )}`
                  : "Ejecución automática deshabilitada"}

              </p>


              {/* Botón para pausar o reactivar */}

              <button
                type="button"
                disabled={busy || !clave.trim()}
                onClick={() => cambiarEstado(programacion)}
                className={`
                  mt-3 flex items-center gap-2
                  rounded-lg border px-3 py-2
                  text-xs font-medium transition-colors
                  disabled:opacity-40
                  ${programacion.activa
                    ? "border-amber-500/30 text-amber-300 hover:bg-amber-500/10"
                    : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
                  }
                `}
              >

                {programacion.activa
                  ? <Pause className="h-3.5 w-3.5" />
                  : <Play className="h-3.5 w-3.5" />
                }

                {programacion.activa
                  ? "Pausar"
                  : "Reactivar"}

              </button>

            </div>

          ))}

        </div>

        <p className="mt-3 text-[10px] text-slate-500">
          Introduce la clave para modificar programaciones.
          Horario de Guadalajara.
        </p>

      </div>

    </article>
  );
}