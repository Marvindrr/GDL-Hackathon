"""
Servicio de estadísticas históricas de SIMPD.

Consulta información oficial del SESNSP almacenada
en PostgreSQL mediante el proceso ETL.

Responsabilidades:
    - Validar filtros de consulta.
    - Obtener indicadores históricos.
    - Generar series mensuales y anuales.
    - Consultar distribuciones por categoría.
    - Comparar periodos equivalentes.
    - Consultar catálogos y metadatos.

Este servicio no modifica registros de PostgreSQL.
"""

import re

from dataclasses import dataclass, replace
from datetime import date

from sqlalchemy import select, func

# Modelos de datos históricos.
from app.infrastructure.db.models.incidencia_historica_models import (
    TerritorioHistorico,
    ClasificacionIncidencia,
    IncidenciaDelictivaHistorica,
)

# Modelo de fuentes de información.
from app.infrastructure.db.models.report_models import FuenteDatos


#            CONFIGURACIÓN GENERAL
# =====================================================

FUENTE = "SESNSP"

METODOLOGIA = "SESNSP_2015_2025"

CLAVE_JALISCO = 14

# Cobertura del dataset actualmente importado.
PERIODO_MINIMO = date(2015, 1, 1)
PERIODO_MAXIMO = date(2025, 12, 1)

# Nombres de meses para las gráficas.
MESES = (
    "Ene", "Feb", "Mar", "Abr",
    "May", "Jun", "Jul", "Ago",
    "Sep", "Oct", "Nov", "Dic",
)

# Referencias a las tablas existentes.
I = IncidenciaDelictivaHistorica.__table__
T = TerritorioHistorico.__table__
C = ClasificacionIncidencia.__table__
F = FuenteDatos.__table__


#            ESTRUCTURA DE FILTROS
# =====================================================

@dataclass(frozen=True)
class FiltrosHistoricos:
    """
    Representa los filtros utilizados por las consultas.

    Un municipio con valor None representa todo Jalisco,
    incluyendo los registros sin municipio especificado.
    """

    desde: date
    hasta: date
    municipio: str | None = None
    tipo_delito: str | None = None

    def serializar(self):
        """Convierte los filtros a un formato JSON."""

        return {
            "desde": self.desde.strftime("%Y-%m"),
            "hasta": self.hasta.strftime("%Y-%m"),
            "municipio": self.municipio,
            "tipo_delito": self.tipo_delito,
            "metodologia": METODOLOGIA,
        }


#            VALIDACIÓN DE PERIODOS
# =====================================================

def convertir_periodo(valor: str) -> date:
    """
    Convierte un periodo YYYY-MM a un objeto date.

    Ejemplo:
        2025-03 -> 2025-03-01
    """

    if not re.fullmatch(r"\d{4}-\d{2}", valor):

        raise ValueError(
            "El periodo debe utilizar el formato YYYY-MM."
        )

    try:

        return date.fromisoformat(f"{valor}-01")

    except ValueError as error:

        raise ValueError(
            f"Periodo inválido: {valor}"
        ) from error


def cantidad_meses(desde: date, hasta: date) -> int:
    """
    Calcula la cantidad de meses de un intervalo,
    incluyendo el primer y último mes.
    """

    return (
        (hasta.year - desde.year) * 12
        + hasta.month
        - desde.month
        + 1
    )


#           CONSTRUIR Y VALIDAR FILTROS
# =====================================================

def construir_filtros(
    db,
    argumentos,
    rango_completo=False,
):
    """
    Valida los parámetros recibidos desde Flask.

    Parámetros permitidos:

        anio=2025
        desde=2024-01
        hasta=2025-12
        municipio=14039
        tipo_delito=Robo

    De manera predeterminada se consulta 2025.

    Para la serie anual se puede utilizar todo
    el periodo histórico como valor predeterminado.
    """

    anio = argumentos.get("anio")

    desde_param = argumentos.get("desde")
    hasta_param = argumentos.get("hasta")

    municipio = argumentos.get("municipio")
    tipo_delito = argumentos.get("tipo_delito")

    # Evitar filtros temporales ambiguos.
    if anio is not None and (
        desde_param is not None
        or hasta_param is not None
    ):

        raise ValueError(
            "Utiliza anio o desde/hasta, no ambos."
        )

    # Consultar un año completo.
    if anio is not None:

        if not re.fullmatch(r"\d{4}", anio):

            raise ValueError("Año inválido.")

        desde = convertir_periodo(f"{anio}-01")
        hasta = convertir_periodo(f"{anio}-12")

    # Consultar un intervalo personalizado.
    elif (
        desde_param is not None
        or hasta_param is not None
    ):

        if not desde_param or not hasta_param:

            raise ValueError(
                "Debes indicar desde y hasta."
            )

        desde = convertir_periodo(desde_param)
        hasta = convertir_periodo(hasta_param)

    # Consultar todo el historial disponible.
    elif rango_completo:

        desde = PERIODO_MINIMO
        hasta = PERIODO_MAXIMO

    # Último año completo disponible.
    else:

        desde = date(PERIODO_MAXIMO.year, 1, 1)
        hasta = PERIODO_MAXIMO

    # Validar los límites temporales.
    if (
        desde < PERIODO_MINIMO
        or hasta > PERIODO_MAXIMO
        or desde > hasta
    ):

        raise ValueError(
            "El periodo debe estar comprendido "
            "entre 2015-01 y 2025-12."
        )

    # Permitir la opción general de Jalisco.
    if municipio in (None, "", "todos"):

        municipio = None

    else:

        # La clave territorial contiene cinco dígitos.
        if not re.fullmatch(r"\d{5}", municipio):

            raise ValueError(
                "Clave municipal inválida."
            )

        # Comprobar que el territorio exista.
        consulta = select(
            T.c.clave_territorial
        ).where(
            T.c.clave_territorial == municipio,
            T.c.clave_entidad == CLAVE_JALISCO,
        )

        if db.execute(consulta).first() is None:

            raise ValueError(
                "El territorio no existe en el catálogo."
            )

    # Validar el filtro por tipo de delito.
    if tipo_delito:

        tipo_delito = tipo_delito.strip()

        if len(tipo_delito) > 180:

            raise ValueError(
                "Tipo de delito inválido."
            )

        consulta = select(
            C.c.id_clasificacion
        ).where(
            C.c.metodologia == METODOLOGIA,
            C.c.tipo_delito == tipo_delito,
        ).limit(1)

        if db.execute(consulta).first() is None:

            raise ValueError(
                "El tipo de delito no existe."
            )

    else:

        tipo_delito = None

    return FiltrosHistoricos(
        desde=desde,
        hasta=hasta,
        municipio=municipio,
        tipo_delito=tipo_delito,
    )


#          CONSULTA BASE REUTILIZABLE
# =====================================================

def consulta_base(filtros, *columnas):
    """
    Construye una consulta común para todas las
    estadísticas históricas.

    Centraliza las relaciones entre tablas y evita
    repetir la misma lógica en cada función.
    """

    # Relacionar incidencia, territorio, clasificación y fuente de datos.
    tablas = (
        I.join(
            T,
            I.c.clave_territorial
            == T.c.clave_territorial,
        )
        .join(
            C,
            I.c.id_clasificacion
            == C.c.id_clasificacion,
        )
        .join(
            F,
            I.c.id_fuente == F.c.id_fuente,
        )
    )

    consulta = (
        select(*columnas)
        .select_from(tablas)
        .where(
            F.c.nombre == FUENTE,
            F.c.activa.is_(True),
            T.c.clave_entidad == CLAVE_JALISCO,
            C.c.metodologia == METODOLOGIA,
            I.c.periodo >= filtros.desde,
            I.c.periodo <= filtros.hasta,
        )
    )

    # Filtrar por territorio cuando se solicite.
    if filtros.municipio is not None:

        consulta = consulta.where(
            I.c.clave_territorial
            == filtros.municipio
        )

    # Filtrar por categoría cuando se solicite.
    if filtros.tipo_delito is not None:

        consulta = consulta.where(
            C.c.tipo_delito
            == filtros.tipo_delito
        )

    return consulta


#            CATÁLOGO DE MUNICIPIOS
# =====================================================

def obtener_municipios(db):
    """
    Devuelve los territorios históricos de Jalisco.

    No se limita a los ocho municipios operativos
    de SIMPD.
    """

    consulta = (
        select(
            T.c.clave_territorial,
            T.c.nombre,
            T.c.es_municipio,
            T.c.id_municipio,
        )
        .where(
            T.c.clave_entidad == CLAVE_JALISCO
        )
        .order_by(
            T.c.es_municipio.desc(),
            T.c.nombre,
        )
    )

    municipios = []

    for registro in db.execute(
        consulta
    ).mappings():

        municipios.append(dict(registro))

    return {
        "municipios": municipios,

        "total_municipios": sum(
            int(m["es_municipio"])
            for m in municipios
        ),

        "total_territorios": len(municipios),
    }


#             CATÁLOGO DE CATEGORÍAS
# =====================================================

def obtener_categorias(db):
    """
    Devuelve las clasificaciones oficiales de
    la metodología 2015-2025.

    Conserva los nombres originales del SESNSP.
    """

    consulta = (
        select(
            C.c.id_clasificacion,
            C.c.bien_juridico,
            C.c.tipo_delito,
            C.c.subtipo_delito,
            C.c.modalidad,
        )
        .where(
            C.c.metodologia == METODOLOGIA
        )
        .order_by(
            C.c.tipo_delito,
            C.c.subtipo_delito,
            C.c.modalidad,
        )
    )

    clasificaciones = [
        dict(registro)
        for registro in db.execute(
            consulta
        ).mappings()
    ]

    # Obtener tipos de delito únicos para utilizarlos en un selector del frontend.
    tipos_delito = sorted({
        registro["tipo_delito"]
        for registro in clasificaciones
    })

    return {
        "metodologia": METODOLOGIA,
        "tipos_delito": tipos_delito,
        "clasificaciones": clasificaciones,
        "total_clasificaciones": len(
            clasificaciones
        ),
    }


#             SERIE HISTÓRICA MENSUAL
# =====================================================

def obtener_serie_mensual(db, filtros):
    """
    Agrupa la incidencia registrada por mes.

    PostgreSQL realiza las sumas directamente,
    sin transferir todos los registros a Python.
    """

    consulta = consulta_base(
        filtros,

        I.c.periodo,

        func.sum(
            I.c.cantidad
        ).label("cantidad"),

        func.count().label("registros"),
    )

    consulta = (
        consulta
        .group_by(I.c.periodo)
        .order_by(I.c.periodo)
    )

    serie = []

    for periodo, cantidad, registros in db.execute(
        consulta
    ):

        serie.append({
            "periodo": periodo.strftime("%Y-%m"),

            "anio": periodo.year,

            "mes": periodo.month,

            "nombre_mes": MESES[periodo.month - 1],

            "cantidad": int(cantidad),

            "registros": int(registros),
        })

    # No se inventan meses con cantidad cero cuando no existe información almacenada.
    return {
        "filtros": filtros.serializar(),
        "serie": serie,
        "meses_disponibles": len(serie),
        "meses_solicitados": cantidad_meses(
            filtros.desde,
            filtros.hasta,
        ),
    }


#            SERIE HISTÓRICA ANUAL
# =====================================================

def obtener_serie_anual(db, filtros):
    """
    Agrupa las cantidades registradas por año.

    También indica cuántos meses comprende cada
    resultado para identificar periodos parciales.
    """

    anio = func.extract(
        "year",
        I.c.periodo,
    ).label("anio")

    consulta = consulta_base(
        filtros,

        anio,

        func.sum(
            I.c.cantidad
        ).label("cantidad"),

        func.count(
            func.distinct(I.c.periodo)
        ).label("meses"),
    )

    consulta = (
        consulta
        .group_by(anio)
        .order_by(anio)
    )

    serie = []

    for anio, cantidad, meses in db.execute(
        consulta
    ):

        serie.append({
            "anio": int(anio),
            "cantidad": int(cantidad),
            "meses": int(meses),
            "anio_completo": int(meses) == 12,
        })

    return {
        "filtros": filtros.serializar(),
        "serie": serie,
    }


#            RESUMEN DE INDICADORES
# =====================================================

def obtener_resumen(db, filtros):
    """
    Calcula los indicadores principales del
    periodo seleccionado.
    """

    consulta = consulta_base(
        filtros,

        func.count().label("registros"),

        func.sum(
            I.c.cantidad
        ).label("incidencia"),

        func.count(
            func.distinct(I.c.periodo)
        ).label("meses"),

        func.count(
            func.distinct(
                I.c.clave_territorial
            )
        ).label("territorios"),

        func.count(
            func.distinct(
                I.c.clave_territorial
            )
        ).filter(
            T.c.es_municipio.is_(True)
        ).label("municipios"),
    )

    resultado = (
        db.execute(consulta)
        .mappings()
        .one()
    )

    registros = int(resultado["registros"])

    # None significa que no existen datos.
    # Es diferente de una incidencia registrada de cero.
    incidencia = (
        int(resultado["incidencia"])
        if resultado["incidencia"] is not None
        else None
    )

    meses = int(resultado["meses"])

    promedio_mensual = (
        round(incidencia / meses, 2)
        if incidencia is not None and meses > 0
        else None
    )

    return {
        "fuente": FUENTE,
        "metodologia": METODOLOGIA,
        "filtros": filtros.serializar(),

        "incidencia_total": incidencia,

        "registros_normalizados": registros,

        "promedio_mensual": promedio_mensual,

        "municipios": int(
            resultado["municipios"]
        ),

        "territorios": int(
            resultado["territorios"]
        ),

        "meses_disponibles": meses,

        "meses_solicitados": cantidad_meses(
            filtros.desde,
            filtros.hasta,
        ),

        "sin_datos": registros == 0,
    }


#         DISTRIBUCIÓN POR TIPO DE DELITO
# =====================================================

def obtener_distribucion(db, filtros):
    """
    Agrupa las cantidades históricas utilizando
    los tipos de delito originales del SESNSP.
    """

    tipo = C.c.tipo_delito

    cantidad = func.sum(
        I.c.cantidad
    ).label("cantidad")

    consulta = consulta_base(
        filtros,
        tipo,
        cantidad,
    )

    consulta = (
        consulta
        .group_by(tipo)
        .order_by(
            cantidad.desc(),
            tipo.asc(),
        )
    )

    distribucion = [
        {
            "tipo_delito": nombre,
            "cantidad": int(total),
        }
        for nombre, total in db.execute(
            consulta
        )
    ]

    total = sum(
        registro["cantidad"]
        for registro in distribucion
    )

    # Calcular la participación porcentual de cada categoría dentro del periodo.
    for registro in distribucion:

        registro["porcentaje"] = (
            round(
                registro["cantidad"] / total * 100,
                2,
            )
            if total > 0
            else None
        )

    return {
        "filtros": filtros.serializar(),

        "total": total if distribucion else None,

        "distribucion": distribucion,
    }


#          COMPARACIÓN ENTRE PERIODOS
# =====================================================

def obtener_comparativa(db, filtros):
    """
    Compara el intervalo seleccionado contra
    los mismos meses del año anterior.

    Ejemplo:
        Enero-marzo 2025
        contra enero-marzo 2024.

    No compara periodos de distinta metodología.
    """

    actual = obtener_resumen(db, filtros)

    desde_anterior = filtros.desde.replace(
        year=filtros.desde.year - 1
    )

    hasta_anterior = filtros.hasta.replace(
        year=filtros.hasta.year - 1
    )

    # No existe un año anterior dentro de nuestra cobertura cuando el intervalo inicia en 2015.
    if desde_anterior < PERIODO_MINIMO:

        return {
            "actual": actual,
            "anterior": None,
            "diferencia": None,
            "variacion_pct": None,
            "comparable": False,
            "motivo": (
                "No existe un periodo anterior "
                "dentro de la cobertura histórica."
            ),
        }

    # Reutilizar exactamente los mismos filtros, cambiando únicamente las fechas.
    filtros_anteriores = replace(
        filtros,
        desde=desde_anterior,
        hasta=hasta_anterior,
    )

    anterior = obtener_resumen(
        db,
        filtros_anteriores,
    )

    total_actual = actual["incidencia_total"]
    total_anterior = anterior["incidencia_total"]

    # Comprobar que ambos intervalos tengan cobertura mensual completa.
    comparable = (
        total_actual is not None
        and total_anterior is not None
        and actual["meses_disponibles"]
        == actual["meses_solicitados"]
        and anterior["meses_disponibles"]
        == anterior["meses_solicitados"]
        and actual["registros_normalizados"]
        == anterior["registros_normalizados"]
    )

    if not comparable:

        return {
            "actual": actual,
            "anterior": anterior,
            "diferencia": None,
            "variacion_pct": None,
            "comparable": False,
            "motivo": (
                "Los periodos no tienen datos "
                "con cobertura equivalente."
            ),
        }

    # Calcular la diferencia absoluta.
    diferencia = total_actual - total_anterior

    # Evitar una división entre cero.
    variacion = (
        round(
            diferencia / total_anterior * 100,
            2,
        )
        if total_anterior > 0
        else None
    )

    return {
        "actual": actual,
        "anterior": anterior,
        "diferencia": diferencia,
        "variacion_pct": variacion,
        "comparable": True,
        "motivo": (
            "El periodo anterior tiene valor cero."
            if total_anterior == 0
            else None
        ),
    }


#           METADATOS DEL DATASET
# =====================================================

def obtener_metadatos(db):
    """
    Consulta la cobertura efectiva y procedencia
    de la información histórica almacenada.
    """

    filtros = FiltrosHistoricos(
        desde=PERIODO_MINIMO,
        hasta=PERIODO_MAXIMO,
    )

    consulta = consulta_base(
        filtros,

        func.min(
            I.c.periodo
        ).label("desde"),

        func.max(
            I.c.periodo
        ).label("hasta"),

        func.max(
            I.c.fecha_importacion
        ).label("ultima_actualizacion"),

        func.count().label("registros"),

        func.sum(
            I.c.cantidad
        ).label("incidencia"),
    )

    resultado = (
        db.execute(consulta)
        .mappings()
        .one()
    )

    return {
        "fuente": FUENTE,

        "metodologia": METODOLOGIA,

        "entidad": "Jalisco",

        "clave_entidad": CLAVE_JALISCO,

        "granularidad": "municipal_mensual",

        "desde": (
            resultado["desde"].strftime("%Y-%m")
            if resultado["desde"]
            else None
        ),

        "hasta": (
            resultado["hasta"].strftime("%Y-%m")
            if resultado["hasta"]
            else None
        ),

        "ultima_actualizacion": (
            resultado[
                "ultima_actualizacion"
            ].isoformat()
            if resultado["ultima_actualizacion"]
            else None
        ),

        "registros_normalizados": int(
            resultado["registros"]
        ),

        "incidencia_total": (
            int(resultado["incidencia"])
            if resultado["incidencia"] is not None
            else None
        ),

        "incluye_municipio_no_especificado": True,

        "archivo_origen": (
            "Municipal-Delitos-2015-2025_oct2026.csv"
        ),

        "limitaciones": (
            "Estadísticas oficiales agregadas por "
            "municipio y mes. No representan todos "
            "los delitos ocurridos ni eventos "
            "detectados por SIMPD. No permiten "
            "determinar el riesgo de una colonia."
        ),
    }