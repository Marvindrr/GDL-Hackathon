"""
Creación de la tabla de programación automática de informes.

Revision ID: b68d4b035c21
Revises: a57c3a924b10
"""

from alembic import op
import sqlalchemy as sa


# Identificador de esta migración.
revision = "b68d4b035c21"

# Migración anterior: sistema de revisión documental.
down_revision = "a57c3a924b10"

branch_labels = None
depends_on = None


def upgrade():
    """
    Aplica los cambios necesarios a PostgreSQL.
    """

    op.create_table(
        "programaciones_informe",

        sa.Column(
            "id",
            sa.Integer(),
            primary_key=True,
        ),

        sa.Column(
            "tipo",
            sa.String(80),
            nullable=False,
        ),

        sa.Column(
            "frecuencia",
            sa.String(20),
            nullable=False,
        ),

        sa.Column(
            "hora",
            sa.Time(),
            nullable=False,
        ),

        sa.Column(
            "activa",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),

        sa.Column(
            "proxima_ejecucion",
            sa.DateTime(timezone=True),
            nullable=False,
        ),

        sa.Column(
            "ultima_ejecucion",
            sa.DateTime(timezone=True),
            nullable=True,
        ),

        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),

        sa.CheckConstraint(
            "frecuencia IN ('diaria', 'semanal')",
            name="ck_programacion_frecuencia",
        ),
    )

    # Facilita encontrar las programaciones próximas a ejecutarse.
    op.create_index(
        "ix_programaciones_informe_proxima_ejecucion",
        "programaciones_informe",
        ["proxima_ejecucion"],
    )


def downgrade():
    """
    Revierte esta migración.

    Elimina las programaciones, pero no los informes
    que ya fueron generados.
    """

    op.drop_index(
        "ix_programaciones_informe_proxima_ejecucion",
        table_name="programaciones_informe",
    )

    op.drop_table("programaciones_informe")