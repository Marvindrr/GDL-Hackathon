# Este módulo contiene la lógica para manejar las zonas de riesgo, 
# puntos de escape y resúmenes relacionados al mapa.
# No debe contener lógica de entrenamiento, generación de HTML o apertura de navegador.

# Funciones matemáticas para validar coordenadas.
import math

# Herramientas para realizar consultas SQL y PostGIS.
from sqlalchemy import func, select

# Administrador de sesiones de PostgreSQL.
from app.infrastructure.db.session import SessionLocal

# Modelos geográficos de SIMPD.
from app.infrastructure.db.models.geo_models import (
    Municipio,
    Zona,
)

# Catálogo existente de puntos de escape.
from app.data.mapa_demo_data import PUNTOS_ESCAPE

# Función auxiliar utilizada por el módulo de mapa.
from app.services.route_geo_utils import (
    obtener_punto_escape_mas_cercano,
)

def cargar_colonias():
    """
    Consulta las colonias de Guadalajara almacenadas
    en PostgreSQL mediante SQLAlchemy y PostGIS.

    Conserva la estructura utilizada anteriormente
    por el catálogo JSON para mantener compatibilidad
    con las funciones existentes del mapa.

    Los valores de riesgo_base son indicadores
    previamente almacenados, no mediciones oficiales
    del riesgo actual de una colonia.
    """

    # Abrir una sesión de base de datos.
    # Al finalizar el bloque with, SQLAlchemy cerrará automáticamente la sesión.
    with SessionLocal() as db:

        # Seleccionar exclusivamente los campos
        # necesarios para representar las colonias.
        consulta = (
            select(

                # Identificador real de PostgreSQL.
                Zona.id_zona,

                # Nombre registrado de la colonia.
                Zona.nombre.label("nombre_colonia"),

                # Municipio asociado.
                Municipio.id_municipio,
                Municipio.nombre.label("municipio"),

                # Obtener longitud mediante PostGIS.
                func.ST_X(
                    Zona.centro
                ).label("longitud"),

                # Obtener latitud mediante PostGIS.
                func.ST_Y(
                    Zona.centro
                ).label("latitud"),

                # Indicador base almacenado.
                Zona.riesgo_base.label("riesgo"),

            )

            .select_from(Zona)

            # Relacionar la colonia con su municipio.
            .join(
                Municipio,
                Zona.id_municipio
                == Municipio.id_municipio,
            )

            # Conservar la cobertura actual del mapa.
            .where(
                Zona.tipo == "colonia",
                Municipio.nombre == "Guadalajara",
                Municipio.estado == "Jalisco",
            )

            # Mantener un orden estable.
            .order_by(Zona.id_zona)
        )

        # Ejecutar una sola consulta SQL.
        registros = db.execute(
            consulta
        ).mappings().all()

        colonias = []

        # Convertir cada resultado de PostgreSQL en un diccionario compatible con el mapa.
        for registro in registros:

            id_zona = registro["id_zona"]

            nombre = registro["nombre_colonia"]

            # Comprobar que exista un centro geográfico.
            if (
                registro["longitud"] is None
                or registro["latitud"] is None
            ):

                raise ValueError(
                    f"La zona {id_zona} no tiene "
                    "coordenadas válidas."
                )

            # Convertir tipos numéricos de PostgreSQL a tipos nativos de Python.
            longitud = float(
                registro["longitud"]
            )

            latitud = float(
                registro["latitud"]
            )

            riesgo = float(
                registro["riesgo"]
            )

            # Validar coordenadas geográficas.
            if not (
                math.isfinite(latitud)
                and math.isfinite(longitud)
                and -90 <= latitud <= 90
                and -180 <= longitud <= 180
            ):

                raise ValueError(
                    f"Coordenadas inválidas "
                    f"para la zona {id_zona}."
                )

            # Validar el indicador almacenado.
            if not (
                math.isfinite(riesgo)
                and 0 <= riesgo <= 100
            ):

                raise ValueError(
                    f"Riesgo base inválido "
                    f"para la zona {id_zona}."
                )

            # Mantener el formato anterior:
            # centro = [longitud, latitud]
            # Agregamos los identificadores reales para relacionar los módulos del sistema.
            colonias.append({

                "id_zona": id_zona,

                "id_municipio":
                    registro["id_municipio"],

                "municipio":
                    registro["municipio"],

                "nombre_colonia": nombre,

                "centro": [
                    longitud,
                    latitud,
                ],

                "riesgo": riesgo,

                "fuente_datos": "PostgreSQL",

                "riesgo_verificado": False,

            })

        # Regresar las colonias almacenadas.
        return colonias


def obtener_color_y_radio_por_riesgo(riesgo: int):
    """
    Mantiene los cuatro niveles de riesgo del frontend.
    """
    if riesgo >= 76:
        return {
            "nivel": "muy_alto",
            "color": "red",
            "radio": 550,
        }

    if riesgo >= 51:
        return {
            "nivel": "alto",
            "color": "orange",
            "radio": 450,
        }

    if riesgo >= 26:
        return {
            "nivel": "moderado",
            "color": "yellow",
            "radio": 350,
        }

    return {
        "nivel": "bajo",
        "color": "green",
        "radio": 250,
    }


def listar_zonas_riesgo():
    """
    Devuelve todas las colonias del catálogo con:
    coordenadas, riesgo, nivel, color y escape sugerido.
    """
    colonias = cargar_colonias()
    zonas = []

    for index, colonia in enumerate(colonias):
        nombre = colonia.get("nombre_colonia")
        centro = colonia.get("centro")
        riesgo = colonia.get("riesgo")

        if not nombre or not isinstance(centro, list) or len(centro) != 2:
            raise ValueError(
                f"Registro inválido en el catálogo, posición {index}: {colonia}"
            )

        # El JSON guarda las coordenadas como [longitud, latitud].
        longitud, latitud = map(float, centro)
        riesgo = int(round(float(riesgo)))

        if not 0 <= riesgo <= 100:
            raise ValueError(
                f"Riesgo inválido para {nombre}: {riesgo}"
            )

        estilo = obtener_color_y_radio_por_riesgo(riesgo)

        escape_sugerido = None

        if riesgo >= 51:
            escape_sugerido = obtener_punto_escape_mas_cercano(
                coordenadas_origen=(latitud, longitud),
                puntos_escape=PUNTOS_ESCAPE,
            )

        zonas.append({

            # Identificadores reales de PostgreSQL.
            "id_zona": colonia["id_zona"],
            "id_municipio":
                colonia["id_municipio"],
            "municipio":
                colonia["municipio"],

            # Conservar los campos existentes.
            "zona": nombre,
            "nombre": nombre,
            "latitud": latitud,
            "longitud": longitud,
            "riesgo": riesgo,
            "nivel": estilo["nivel"],
            "color": estilo["color"],
            "radio": estilo["radio"],

            # Mantener compatibilidad con la API.
            "escape_sugerido": escape_sugerido,

            # Información sobre la procedencia.
            "fuente_datos": colonia["fuente_datos"],
            "riesgo_verificado":
                colonia["riesgo_verificado"],

        })

    return zonas


def listar_puntos_escape():
    """
    Regresa los puntos de escape disponibles.
    """
    return [
        {
            "nombre": nombre,
            "latitud": coordenadas[0],
            "longitud": coordenadas[1],
        }
        for nombre, coordenadas in PUNTOS_ESCAPE.items()
    ]


def obtener_resumen_mapa():
    """
    Resumen de las zonas según su nivel de riesgo.
    """
    zonas = listar_zonas_riesgo()

    total_muy_alto = sum(
        zona["nivel"] == "muy_alto" for zona in zonas
    )
    total_alto = sum(
        zona["nivel"] == "alto" for zona in zonas
    )
    total_moderado = sum(
        zona["nivel"] == "moderado" for zona in zonas
    )
    total_bajo = sum(
        zona["nivel"] == "bajo" for zona in zonas
    )

    return {
        "total_zonas": len(zonas),
        "zonas_alto_riesgo": total_alto + total_muy_alto,
        "zonas_muy_alto_riesgo": total_muy_alto,
        "zonas_riesgo_medio": total_moderado,
        "zonas_bajo_riesgo": total_bajo,
    }
