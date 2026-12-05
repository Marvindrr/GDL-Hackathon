"""Biblioteca de informes agregados (separada de reportes de seguridad)."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
revision = '9f140c30a821'
down_revision = '55a64bac03e6'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('informes_operativos', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('tipo', sa.String(80), nullable=False), sa.Column('desde', sa.Date(), nullable=False), sa.Column('hasta', sa.Date(), nullable=False), sa.Column('contenido', JSONB(), nullable=False), sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False))


def downgrade():
    op.drop_table('informes_operativos')
