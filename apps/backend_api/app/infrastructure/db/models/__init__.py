from app.infrastructure.db.models.geo_models import *
from app.infrastructure.db.models.camera_models import *
from app.infrastructure.db.models.ai_models import *
from app.infrastructure.db.models.event_models import *
from app.infrastructure.db.models.report_models import *
from app.infrastructure.db.models.risk_models import *
from app.infrastructure.db.models.route_models import *
from app.infrastructure.db.models.security_point_models import *
from app.infrastructure.db.models.informe_models import InformeOperativo
# Registrar el modelo de programación en SQLAlchemy.
from app.infrastructure.db.models.informe_models import ProgramacionInforme
# Modelos de estadísticas históricas oficiales.
from app.infrastructure.db.models.incidencia_historica_models import (
    TerritorioHistorico,
    ClasificacionIncidencia,
    IncidenciaDelictivaHistorica,
)