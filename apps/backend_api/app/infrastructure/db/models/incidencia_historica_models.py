"""
Modelos para almacenar estadísticas históricas
de incidencia delictiva procedentes de fuentes oficiales.

Estos modelos son independientes de los eventos
operativos y las detecciones de cámaras de SIMPD.
"""

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)

from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.db.base import Base

#        CATÁLOGO DE TERRITORIOS HISTÓRICOS
# =====================================================
class TerritorioHistorico(Base):

    __tablename__ = "territorios_historicos"

    # Clave territorial de cinco caracteres.
    # Ejemplo: Guadalajara = "14039".
    # Utilizamos String para conservar posibles ceros a la izquierda en otras entidades.
    clave_territorial: Mapped[str] = mapped_column(
        String(5),
        primary_key=True,
    )

    # Clave de la entidad federativa.
    # Jalisco tiene la clave (14).
    clave_entidad: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Nombre original del territorio.
    nombre: Mapped[str] = mapped_column(
        String(180),
        nullable=False,
    )

    # Permite distinguir municipios de categorías territoriales especiales, como No Especificado.
    es_municipio: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
    )

    # Relación opcional con los municipios operativos registrados previamente en SIMPD.
    # Los municipios que todavía no existen dentro del catálogo operativo tendrán un valor NULL.
    id_municipio: Mapped[int | None] = mapped_column(
        ForeignKey(
            "municipios.id_municipio",
            ondelete="SET NULL",
        ),
        nullable=True,
    )

    # Restricciones de integridad territorial.
    __table_args__ = (

        CheckConstraint(
            "clave_entidad BETWEEN 1 AND 32",
            name="ck_territorio_clave_entidad",
        ),

        CheckConstraint(
            "es_municipio OR id_municipio IS NULL",
            name="ck_territorio_municipio_valido",
        ),

    )


#           CATÁLOGO DE CLASIFICACIONES
# =====================================================

class ClasificacionIncidencia(Base):

    __tablename__ = "clasificaciones_incidencia"

    # Identificador interno de cada clasificación.
    id_clasificacion: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True,
    )

    # Identifica la metodología de la fuente.
    # Ejemplos:
    # SESNSP_2015_2025
    # SESNSP_RNID_2026
    metodologia: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
    )

    # Clasificación general del bien jurídico afectado.
    bien_juridico: Mapped[str] = mapped_column(
        String(180),
        nullable=False,
    )

    # Tipo de delito registrado por la fuente.
    tipo_delito: Mapped[str] = mapped_column(
        String(180),
        nullable=False,
    )

    # Clasificación específica del tipo de delito.
    subtipo_delito: Mapped[str] = mapped_column(
        String(180),
        nullable=False,
    )

    # Modalidad registrada en el dataset original.
    modalidad: Mapped[str] = mapped_column(
        String(180),
        nullable=False,
    )

    # Evitar que una misma clasificación se almacene múltiples veces.
    __table_args__ = (

        UniqueConstraint(
            "metodologia",
            "bien_juridico",
            "tipo_delito",
            "subtipo_delito",
            "modalidad",
            name="uq_clasificacion_incidencia",
        ),

    )

#        REGISTROS MENSUALES DE INCIDENCIA
# =====================================================
class IncidenciaDelictivaHistorica(Base):

    __tablename__ = "incidencia_delictiva_historica"

    # Fuente oficial de la información.
    # Reutilizamos la tabla fuentes_datos.
    # El identificador se consultará dinámicamente durante el proceso de importación.
    id_fuente: Mapped[int] = mapped_column(
        ForeignKey(
            "fuentes_datos.id_fuente",
            ondelete="RESTRICT",
        ),
        primary_key=True,
    )

    # Territorio al que corresponde el registro.
    clave_territorial: Mapped[str] = mapped_column(
        ForeignKey(
            "territorios_historicos.clave_territorial",
            ondelete="RESTRICT",
        ),
        primary_key=True,
    )

    # Clasificación oficial del registro.
    id_clasificacion: Mapped[int] = mapped_column(
        ForeignKey(
            "clasificaciones_incidencia.id_clasificacion",
            ondelete="RESTRICT",
        ),
        primary_key=True,
    )

    # Periodo mensual.
    # Ejemplos:
    # Enero 2025   = 2025-01-01
    # Utilizamos una fecha en lugar de columnas independientes para año y mes.
    periodo = mapped_column(
        Date,
        primary_key=True,
    )

    # Número de registros reportados para ese territorio, clasificación y periodo.
    cantidad: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # Fecha en la que se incorporó el registro.
    fecha_importacion = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    # Restricciones e índices para proteger la integridad y mejorar las consultas.
    __table_args__ = (

        # No se permiten cantidades negativas.
        CheckConstraint(
            "cantidad >= 0",
            name="ck_incidencia_cantidad",
        ),

        # Todos los periodos deben representar el primer día del mes correspondiente.
        CheckConstraint(
            "EXTRACT(DAY FROM periodo) = 1",
            name="ck_incidencia_periodo_mensual",
        ),

        # Optimizar consultas por intervalo temporal.
        Index(
            "ix_incidencia_historica_periodo",
            "periodo",
        ),

        # Optimizar consultas por territorio y fecha.
        Index(
            "ix_incidencia_historica_territorio_periodo",
            "clave_territorial",
            "periodo",
        ),

    )
