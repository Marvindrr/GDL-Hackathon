"""Estados e historial de revisión de informes agregados."""
from alembic import op
import sqlalchemy as sa

revision = 'a57c3a924b10'
down_revision = '9f140c30a821'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('informes_operativos', sa.Column('estado_revision', sa.String(20), server_default='pendiente', nullable=False))
    op.add_column('informes_operativos', sa.Column('version_revision', sa.Integer(), server_default='0', nullable=False))
    op.create_check_constraint('ck_informe_estado_revision', 'informes_operativos', "estado_revision IN ('pendiente', 'aprobado', 'correcciones')")
    op.create_index('ix_informes_operativos_estado_revision', 'informes_operativos', ['estado_revision'])
    op.create_table('revisiones_informe',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('informe_id', sa.Integer(), sa.ForeignKey('informes_operativos.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('estado_anterior', sa.String(20), nullable=False),
        sa.Column('estado_nuevo', sa.String(20), nullable=False),
        sa.Column('observaciones', sa.Text(), nullable=False),
        sa.Column('revisor', sa.String(80), nullable=False),
        sa.Column('fecha', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index('ix_revisiones_informe_informe_id', 'revisiones_informe', ['informe_id'])


def downgrade():
    op.drop_index('ix_revisiones_informe_informe_id', table_name='revisiones_informe')
    op.drop_table('revisiones_informe')
    op.drop_index('ix_informes_operativos_estado_revision', table_name='informes_operativos')
    op.drop_constraint('ck_informe_estado_revision', 'informes_operativos', type_='check')
    op.drop_column('informes_operativos', 'version_revision')
    op.drop_column('informes_operativos', 'estado_revision')
