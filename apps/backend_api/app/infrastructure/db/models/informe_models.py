from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String, Boolean, Time, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column
from app.infrastructure.db.base import Base



class InformeOperativo(Base):
    __tablename__ = 'informes_operativos'
    __table_args__ = (CheckConstraint("estado_revision IN ('pendiente', 'aprobado', 'correcciones')", name='ck_informe_estado_revision'),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tipo: Mapped[str] = mapped_column(String(80), nullable=False)
    desde = mapped_column(Date, nullable=False)
    hasta = mapped_column(Date, nullable=False)
    contenido = mapped_column(JSONB, nullable=False)
    created_at = mapped_column(DateTime, server_default=func.now(), nullable=False)
    estado_revision = mapped_column(String(20), nullable=False, server_default='pendiente', index=True)
    version_revision = mapped_column(Integer, nullable=False, server_default='0')


class RevisionInforme(Base):
    __tablename__ = 'revisiones_informe'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    informe_id = mapped_column(ForeignKey('informes_operativos.id', ondelete='RESTRICT'), nullable=False, index=True)
    estado_anterior = mapped_column(String(20), nullable=False)
    estado_nuevo = mapped_column(String(20), nullable=False)
    observaciones = mapped_column(Text, nullable=False)
    revisor = mapped_column(String(80), nullable=False)
    fecha = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

class ProgramacionInforme(Base):
    """
    Almacena la configuración de los informes automáticos.

    Una programación puede generar múltiples informes
    a lo largo del tiempo.
    """

    __tablename__ = "programaciones_informe"

    __table_args__ = (
        CheckConstraint(
            "frecuencia IN ('diaria', 'semanal')",
            name="ck_programacion_frecuencia",
        ),
    )

    # Identificador único de la programación.
    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
    )

    # Tipo de informe que se genera de manera automáticamente.
    tipo = mapped_column(
        String(80),
        nullable=False,
    )

    # Frecuencia: diaria o semanal.
    frecuencia = mapped_column(
        String(20),
        nullable=False,
    )

    # Hora local seleccionada por el usuario.
    hora = mapped_column(
        Time,
        nullable=False,
    )

    # Permite pausar una programación sin eliminarla.
    activa = mapped_column(
        Boolean,
        nullable=False,
        server_default="true",
    )

    # Fecha y hora de la próxima generación.
    proxima_ejecucion = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True,
    )

    # Última ejecución completada correctamente.
    ultima_ejecucion = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Fecha de creación de la programación.
    created_at = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )