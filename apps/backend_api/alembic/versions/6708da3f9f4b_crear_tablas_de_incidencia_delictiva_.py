"""crear tablas de incidencia delictiva historica

Revision ID: 6708da3f9f4b
Revises: b68d4b035c21
Create Date: 2026-12-04 02:26:17.694617

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import geoalchemy2


# revision identifiers, used by Alembic.
revision: str = '6708da3f9f4b'
down_revision: Union[str, None] = 'b68d4b035c21'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade():
    """
    Crear los catálogos y la tabla de estadísticas
    mensuales de incidencia delictiva.
    """

    #         CATÁLOGO DE TERRITORIOS
    # =================================================
    op.create_table(

        "territorios_historicos",

        sa.Column(
            "clave_territorial",
            sa.String(5),
            primary_key=True,
        ),

        sa.Column(
            "clave_entidad",
            sa.Integer(),
            nullable=False,
        ),

        sa.Column(
            "nombre",
            sa.String(180),
            nullable=False,
        ),

        sa.Column(
            "es_municipio",
            sa.Boolean(),
            nullable=False,
        ),

        sa.Column(
            "id_municipio",
            sa.Integer(),
            sa.ForeignKey(
                "municipios.id_municipio",
                ondelete="SET NULL",
            ),
            nullable=True,
        ),

        sa.CheckConstraint(
            "clave_entidad BETWEEN 1 AND 32",
            name="ck_territorio_clave_entidad",
        ),

        sa.CheckConstraint(
            "es_municipio OR id_municipio IS NULL",
            name="ck_territorio_municipio_valido",
        ),

    )


    #         CATÁLOGO DE CLASIFICACIONES
    # =================================================
    op.create_table(

        "clasificaciones_incidencia",

        sa.Column(
            "id_clasificacion",
            sa.Integer(),
            primary_key=True,
            autoincrement=True,
        ),

        sa.Column(
            "metodologia",
            sa.String(50),
            nullable=False,
        ),

        sa.Column(
            "bien_juridico",
            sa.String(180),
            nullable=False,
        ),

        sa.Column(
            "tipo_delito",
            sa.String(180),
            nullable=False,
        ),

        sa.Column(
            "subtipo_delito",
            sa.String(180),
            nullable=False,
        ),

        sa.Column(
            "modalidad",
            sa.String(180),
            nullable=False,
        ),

        # Evitar clasificaciones duplicadas.
        sa.UniqueConstraint(
            "metodologia",
            "bien_juridico",
            "tipo_delito",
            "subtipo_delito",
            "modalidad",
            name="uq_clasificacion_incidencia",
        ),

    )


    #         TABLA DE INCIDENCIA HISTÓRICA
    # =================================================

    op.create_table(

        "incidencia_delictiva_historica",

        sa.Column(
            "id_fuente",
            sa.Integer(),
            sa.ForeignKey(
                "fuentes_datos.id_fuente",
                ondelete="RESTRICT",
            ),
            nullable=False,
        ),

        sa.Column(
            "clave_territorial",
            sa.String(5),
            sa.ForeignKey(
                "territorios_historicos.clave_territorial",
                ondelete="RESTRICT",
            ),
            nullable=False,
        ),

        sa.Column(
            "id_clasificacion",
            sa.Integer(),
            sa.ForeignKey(
                "clasificaciones_incidencia.id_clasificacion",
                ondelete="RESTRICT",
            ),
            nullable=False,
        ),

        sa.Column(
            "periodo",
            sa.Date(),
            nullable=False,
        ),

        sa.Column(
            "cantidad",
            sa.Integer(),
            nullable=False,
        ),

        sa.Column(
            "fecha_importacion",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),

        # Clave primaria compuesta.
        # Impide duplicar los registros mensuales.
        sa.PrimaryKeyConstraint(
            "id_fuente",
            "clave_territorial",
            "id_clasificacion",
            "periodo",
        ),

        # Validación de cantidades.
        sa.CheckConstraint(
            "cantidad >= 0",
            name="ck_incidencia_cantidad",
        ),

        # Validación del periodo mensual.
        sa.CheckConstraint(
            "EXTRACT(DAY FROM periodo) = 1",
            name="ck_incidencia_periodo_mensual",
        ),

    )


    #     ÍNDICES PARA CONSULTAS ESTADÍSTICAS
    # =================================================
    # Índice para consultas por periodo.
    op.create_index(
        "ix_incidencia_historica_periodo",
        "incidencia_delictiva_historica",
        ["periodo"],
    )

    # Índice para consultas por territorio y periodo.
    op.create_index(
        "ix_incidencia_historica_territorio_periodo",
        "incidencia_delictiva_historica",
        ["clave_territorial", "periodo"],
    )


def downgrade():
    """
    Revertir exclusivamente esta migración.

    Advertencia:
    Eliminar estas tablas también elimina
    los datos históricos que contengan.
    """

    # Eliminar primero los índices.
    op.drop_index(
        "ix_incidencia_historica_territorio_periodo",
        table_name="incidencia_delictiva_historica",
    )

    op.drop_index(
        "ix_incidencia_historica_periodo",
        table_name="incidencia_delictiva_historica",
    )

    # Eliminar la tabla dependiente antes de
    # eliminar los catálogos relacionados.
    op.drop_table("incidencia_delictiva_historica")
    op.drop_table("clasificaciones_incidencia")
    op.drop_table("territorios_historicos")