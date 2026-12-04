import logging
import time

from app.infrastructure.db.session import SessionLocal

from app.services.programacion_informes_service import (
    ejecutar_programacion_pendiente,
)


# Configuración de los mensajes del worker.
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [REPORTES] %(levelname)s: %(message)s",
)

logger = logging.getLogger(__name__)


# Intervalo entre comprobaciones de PostgreSQL.
INTERVALO_SEGUNDOS = 30


def main():
    """
    Proceso independiente encargado de generar
    los informes programados.
    """

    logger.info("Worker de reportes iniciado.")

    while True:

        try:

            # Si todo funciona correctamente,
            # SessionLocal.begin() realiza el commit.
            #
            # Si ocurre una excepción, realiza rollback.
            with SessionLocal.begin() as db:

                informe_id = ejecutar_programacion_pendiente(db)

            if informe_id is not None:

                logger.info(
                    "Informe automático #%s generado.",
                    informe_id,
                )

        except Exception:

            # Registrar el error sin detener permanentemente
            # el servicio ni perder la programación.
            logger.exception(
                "Error procesando informes programados."
            )

        # Evita consultar continuamente PostgreSQL
        # y consumir CPU de manera innecesaria.
        time.sleep(INTERVALO_SEGUNDOS)


if __name__ == "__main__":
    main()