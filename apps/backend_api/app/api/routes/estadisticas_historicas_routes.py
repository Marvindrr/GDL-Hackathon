"""
Endpoints REST de estadísticas históricas.

Este módulo conecta las consultas de PostgreSQL
con el frontend React mediante respuestas JSON.

Todas las operaciones son de lectura.
"""

from flask import (
    Blueprint,
    current_app,
    jsonify,
    request,
)

from sqlalchemy.exc import SQLAlchemyError

# Administrador de sesiones de PostgreSQL.
from app.infrastructure.db.session import SessionLocal

# Funciones del servicio histórico.
from app.services.estadisticas_historicas_service import (
    construir_filtros,
    obtener_resumen,
    obtener_municipios,
    obtener_categorias,
    obtener_serie_mensual,
    obtener_serie_anual,
    obtener_distribucion,
    obtener_comparativa,
    obtener_metadatos,
)


#          CONFIGURACIÓN DEL BLUEPRINT
# =====================================================

estadisticas_historicas_bp = Blueprint(
    "estadisticas_historicas",
    __name__,
    url_prefix="/api/historicos",
)


#               MANEJO DE ERRORES
# =====================================================

@estadisticas_historicas_bp.errorhandler(ValueError)
def manejar_error_validacion(error):
    """
    Devuelve HTTP 400 cuando el usuario proporciona
    filtros o parámetros inválidos.
    """

    return jsonify({
        "error": str(error),
    }), 400


@estadisticas_historicas_bp.errorhandler(SQLAlchemyError)
def manejar_error_base_datos(error):
    """
    Devuelve HTTP 503 cuando no se puede consultar
    PostgreSQL.

    Los detalles técnicos permanecen en los logs
    del servidor y no se exponen al navegador.
    """

    current_app.logger.exception(
        "Error consultando estadísticas históricas"
    )

    return jsonify({
        "error": (
            "No fue posible consultar "
            "las estadísticas históricas."
        ),
    }), 503


#        FUNCIÓN AUXILIAR PARA CONSULTAS
# =====================================================

def responder_consulta(
    funcion,
    rango_completo=False,
):
    """
    Abre una sesión, valida los filtros,
    ejecuta la consulta y devuelve JSON.

    Evita repetir esta lógica en todos los endpoints.
    """

    with SessionLocal() as db:

        filtros = construir_filtros(
            db,
            request.args,
            rango_completo=rango_completo,
        )

        resultado = funcion(
            db,
            filtros,
        )

        return jsonify(resultado)


#               RESUMEN HISTÓRICO
# =====================================================

@estadisticas_historicas_bp.get("/resumen")
def resumen_historico():
    """
    GET /api/historicos/resumen?anio=2025
    """

    return responder_consulta(
        obtener_resumen
    )


#             CATÁLOGO TERRITORIAL
# =====================================================

@estadisticas_historicas_bp.get("/municipios")
def municipios_historicos():
    """
    GET /api/historicos/municipios
    """

    with SessionLocal() as db:

        return jsonify(
            obtener_municipios(db)
        )


#             CATÁLOGO DE CATEGORÍAS
# =====================================================

@estadisticas_historicas_bp.get("/categorias")
def categorias_historicas():
    """
    GET /api/historicos/categorias
    """

    with SessionLocal() as db:

        return jsonify(
            obtener_categorias(db)
        )


#                 SERIE MENSUAL
# =====================================================

@estadisticas_historicas_bp.get("/serie-mensual")
def serie_mensual():
    """
    GET /api/historicos/serie-mensual?anio=2025
    """

    return responder_consulta(
        obtener_serie_mensual
    )


#                  SERIE ANUAL
# =====================================================

@estadisticas_historicas_bp.get("/serie-anual")
def serie_anual():
    """
    GET /api/historicos/serie-anual

    De manera predeterminada consulta todos
    los años disponibles.
    """

    return responder_consulta(
        obtener_serie_anual,
        rango_completo=True,
    )


#          DISTRIBUCIÓN DE CATEGORÍAS
# =====================================================

@estadisticas_historicas_bp.get("/distribucion")
def distribucion_historica():
    """
    GET /api/historicos/distribucion?anio=2025
    """

    return responder_consulta(
        obtener_distribucion
    )


#             COMPARATIVA HISTÓRICA
# =====================================================

@estadisticas_historicas_bp.get("/comparativa")
def comparativa_historica():
    """
    GET /api/historicos/comparativa?anio=2025
    """

    return responder_consulta(
        obtener_comparativa
    )


#           METADATOS DEL DATASET
# =====================================================

@estadisticas_historicas_bp.get("/metadatos")
def metadatos_historicos():
    """
    GET /api/historicos/metadatos
    """

    with SessionLocal() as db:

        return jsonify(
            obtener_metadatos(db)
        )