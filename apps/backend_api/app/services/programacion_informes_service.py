from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app.infrastructure.db.models.informe_models import (
    InformeOperativo,
    ProgramacionInforme,
)

from app.services.estadisticas_service import resumen


# Zona horaria utilizada para programar los informes.
ZONA_HORARIA = ZoneInfo("America/Mexico_City")


# Tipos de informe soportados actualmente por SIMPD.
TIPOS_INFORME = (
    "Resumen ejecutivo",
    "Eventos por zona",
)


def validar_programacion(data: dict):
    """
    Valida la información recibida desde el frontend.

    Devuelve el tipo, frecuencia y hora en un formato
    que pueda utilizar PostgreSQL.
    """

    if not isinstance(data, dict):
        raise ValueError("Se requiere un objeto JSON.")

    tipo = data.get("tipo")
    frecuencia = data.get("frecuencia")

    if tipo not in TIPOS_INFORME:
        raise ValueError("Tipo de informe no válido.")

    if frecuencia not in ("diaria", "semanal"):
        raise ValueError("Frecuencia no válida.")

    try:
        hora = time.fromisoformat(data.get("hora", ""))
    except (ValueError, TypeError):
        raise ValueError("La hora debe tener formato HH:MM.")

    # La zona horaria se controla desde el backend.
    if hora.tzinfo is not None:
        raise ValueError("Introduce una hora local.")

    # Trabajaremos con precisión de minutos.
    hora = hora.replace(second=0, microsecond=0)

    return tipo, frecuencia, hora


def calcular_proxima_ejecucion(
    frecuencia: str,
    hora: time,
    referencia: datetime | None = None,
):
    """
    Calcula la próxima fecha de ejecución.

    Diaria:
        Todos los días a la hora seleccionada.

    Semanal:
        Todos los lunes a la hora seleccionada.
    """

    ahora = referencia or datetime.now(ZONA_HORARIA)
    ahora = ahora.astimezone(ZONA_HORARIA)

    fecha = ahora.date()

    if frecuencia == "semanal":

        # Python representa el lunes con el número 0.
        dias_hasta_lunes = (7 - fecha.weekday()) % 7

        fecha += timedelta(days=dias_hasta_lunes)

    siguiente = datetime.combine(
        fecha,
        hora,
        tzinfo=ZONA_HORARIA,
    )

    # Si ya pasó la hora seleccionada, avanzar al
    # siguiente día o semana.
    if siguiente <= ahora:

        dias = 1 if frecuencia == "diaria" else 7

        siguiente += timedelta(days=dias)

    return siguiente


def serializar_programacion(programacion):
    """
    Convierte un registro SQLAlchemy en un diccionario
    que Flask pueda enviar como JSON.
    """

    return {
        "id": programacion.id,
        "tipo": programacion.tipo,
        "frecuencia": programacion.frecuencia,
        "hora": programacion.hora.strftime("%H:%M"),
        "activa": programacion.activa,

        "proxima_ejecucion": (
            programacion.proxima_ejecucion.isoformat()
        ),

        "ultima_ejecucion": (
            programacion.ultima_ejecucion.isoformat()
            if programacion.ultima_ejecucion
            else None
        ),
    }


def ejecutar_programacion_pendiente(db):
    """
    Busca una programación pendiente y genera su informe.

    Esta función debe ejecutarse dentro de una transacción.

    El bloqueo FOR UPDATE evita que dos procesos
    ejecuten simultáneamente la misma programación.
    """

    ahora = datetime.now(timezone.utc)

    programacion = (
        db.query(ProgramacionInforme)
        .filter(
            ProgramacionInforme.activa.is_(True),
            ProgramacionInforme.proxima_ejecucion <= ahora,
        )
        .order_by(ProgramacionInforme.proxima_ejecucion)
        .with_for_update(skip_locked=True)
        .first()
    )

    # No existe ninguna programación pendiente.
    if programacion is None:
        return None

    # Utilizar la fecha programada, no la fecha del worker.
    fecha_programada = (
        programacion.proxima_ejecucion
        .astimezone(ZONA_HORARIA)
        .date()
    )

    # El informe diario analiza el día anterior.
    # El semanal analiza los siete días anteriores.
    dias = 1 if programacion.frecuencia == "diaria" else 7

    desde = fecha_programada - timedelta(days=dias)
    hasta = fecha_programada - timedelta(days=1)

    # Reutilizamos el servicio existente de estadísticas.
    # No duplicamos consultas ni cálculos.
    contenido = resumen(db, desde, hasta)

    informe = InformeOperativo(
        tipo=programacion.tipo,
        desde=desde,
        hasta=hasta,
        contenido=contenido,
        estado_revision="pendiente",
        version_revision=0,
    )

    # Guardar el informe.
    db.add(informe)
    db.flush()

    # Registrar la ejecución completada.
    programacion.ultima_ejecucion = ahora

    # Calcular la siguiente ejecución desde la fecha
    # previamente programada.
    programacion.proxima_ejecucion = (
        calcular_proxima_ejecucion(
            frecuencia=programacion.frecuencia,
            hora=programacion.hora,
            referencia=programacion.proxima_ejecucion,
        )
    )

    # El commit será responsabilidad del worker.
    # Así, el informe y la programación se guardan juntos.
    return informe.id