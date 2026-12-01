from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String, Text, func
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
