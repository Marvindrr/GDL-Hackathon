"""
ETL de incidencia delictiva histórica del SESNSP.

Este módulo permite importar estadísticas oficiales
de incidencia delictiva municipal de Jalisco.

Metodología: 2015-2025.

Modos de ejecución:

    --validar
        Analiza el CSV sin modificar PostgreSQL.

    --importar
        Valida, transforma e importa los registros.

Características:

    - Lectura del CSV sin cargarlo completo en RAM.
    - Validación de integridad mediante SHA-256.
    - Normalización de territorios y clasificaciones.
    - Transformación de cantidades anuales a mensuales.
    - Inserción por lotes.
    - Prevención de registros duplicados.
    - Validación de cantidades contra el CSV original.
    - Rollback automático en caso de errores.
"""

import argparse
import csv
import hashlib

from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert

# Conexión existente con PostgreSQL.
from app.infrastructure.db.session import SessionLocal

# Registrar los modelos y sus relaciones.
from app.infrastructure.db import models

# Modelos existentes de SIMPD.
from app.infrastructure.db.models.geo_models import Municipio
from app.infrastructure.db.models.report_models import FuenteDatos

# Nuevos modelos de incidencia histórica.
from app.infrastructure.db.models.incidencia_historica_models import (
    TerritorioHistorico,
    ClasificacionIncidencia,
    IncidenciaDelictivaHistorica,
)

# Función reutilizada para localizar la raíz del proyecto.
from app.infrastructure.db.seeders.seed_helpers import (
    get_project_root,
)



#         CONFIGURACIÓN DEL DATASET
# =====================================================

# Clave oficial de la entidad federativa de Jalisco.
CLAVE_JALISCO = 14

# Nombre de la fuente registrada en PostgreSQL.
NOMBRE_FUENTE = "SESNSP"

# Identificador de la metodología histórica.
METODOLOGIA = "SESNSP_2015_2025"

# Territorio especial del dataset.
# No corresponde a un municipio real.
NO_ESPECIFICADO = "14998"

# Cantidad máxima de registros por inserción SQL.
TAMANIO_LOTE = 2000

# Nombre original del archivo.
NOMBRE_ARCHIVO = (
    "Municipal-Delitos-2015-2025_oct2026.csv"
)

# Localización predeterminada del CSV.
RUTA_CSV = (
    get_project_root()
    / "data"
    / "historicos"
    / "raw"
    / "sesnsp"
    / "2015_2025"
    / NOMBRE_ARCHIVO
)

# Huella digital del CSV original.
# Permite garantizar que utilizamos exactamente el archivo que fue analizado previamente.
SHA256_ESPERADO = (
    "0d2ce98513c0a1ec7042d224e822bc774"
    "e67146e475bc86b23f1379662177ab0"
)

# Columnas correspondientes a los doce meses.
MESES = (
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
)

# Columnas que identifican una clasificación.
COLUMNAS_CLASIFICACION = (
    "Bien jurídico afectado",
    "Tipo de delito",
    "Subtipo de delito",
    "Modalidad",
)

# Estructura completa del CSV original.
COLUMNAS_ESPERADAS = (
    "Año",
    "Clave_Ent",
    "Entidad",
    "Cve. Municipio",
    "Municipio",
    *COLUMNAS_CLASIFICACION,
    *MESES,
)

# Valores de control obtenidos directamente del dataset original.
TOTALES_ESPERADOS = {
    2015: 95331,
    2016: 136820,
    2017: 166599,
    2018: 162756,
    2019: 156654,
    2020: 126599,
    2021: 128588,
    2022: 128399,
    2023: 131687,
    2024: 124084,
    2025: 114418,
}

FILAS_ESPERADAS = 135828

TERRITORIOS_ESPERADOS = 126

CLASIFICACIONES_ESPERADAS = 98

REGISTROS_ESPERADOS = 1629936

CEROS_ESPERADOS = 1460095

INCIDENCIA_ESPERADA = 1471935


# Obtener las tablas SQLAlchemy.
# Trabajaremos directamente con las tablas para evitar crear más de un millón de objetos ORM en memoria.
TERRITORIOS = TerritorioHistorico.__table__

CLASIFICACIONES = ClasificacionIncidencia.__table__

INCIDENCIA = IncidenciaDelictivaHistorica.__table__

FUENTES = FuenteDatos.__table__


#       VERIFICAR LA INTEGRIDAD DEL ARCHIVO
# =====================================================

def calcular_sha256(ruta: Path) -> str:
    """
    Calcula la huella digital SHA-256 del archivo.

    El archivo se lee en bloques de 1 MiB
    para reducir el consumo de memoria.
    """

    algoritmo = hashlib.sha256()

    with ruta.open("rb") as archivo:

        while bloque := archivo.read(1024 * 1024):

            algoritmo.update(bloque)

    return algoritmo.hexdigest()


def verificar_archivo(ruta: Path):
    """
    Comprueba que el archivo exista y corresponda
    exactamente al dataset original.
    """

    if not ruta.is_file():

        raise FileNotFoundError(
            f"No se encontró el CSV: {ruta}"
        )

    print("\nVERIFICACIÓN DEL ARCHIVO")
    print("-" * 60)

    print(f"Ruta: {ruta}")

    print(
        f"Tamaño: "
        f"{ruta.stat().st_size / 1024**2:.2f} MiB"
    )

    huella = calcular_sha256(ruta)

    print(f"SHA-256: {huella}")

    # Detener el proceso si el archivo fue modificado.
    if huella != SHA256_ESPERADO:

        raise ValueError(
            "El CSV no coincide con la versión original. "
            "Verifica que no haya sido modificado."
        )

    print("Integridad del archivo: CORRECTA")


#        EXTRAER Y NORMALIZAR LOS DATOS
# =====================================================

def leer_filas_jalisco(ruta: Path):
    """
    Generador que entrega exclusivamente
    los registros correspondientes a Jalisco.

    No carga el CSV completo en memoria.
    """

    # El archivo original utiliza una codificación compatible con Windows-1252.
    with ruta.open(
        "r",
        encoding="cp1252",
        newline="",
    ) as archivo:

        lector = csv.DictReader(archivo)

        # Validar los encabezados del CSV.
        encabezados = tuple(
            lector.fieldnames or ()
        )

        if encabezados != COLUMNAS_ESPERADAS:

            raise ValueError(
                "Las columnas del CSV no coinciden "
                "con la estructura esperada."
            )

        # Recorrer el archivo línea por línea.
        for numero_linea, fila in enumerate(
            lector,
            start=2,
        ):

            # Ignorar los registros de otras entidades.
            if fila["Clave_Ent"] != str(CLAVE_JALISCO):
                continue

            try:

                # Detectar filas con columnas faltantes o columnas adicionales.
                if (
                    None in fila
                    or any(
                        valor is None
                        for valor in fila.values()
                    )
                ):

                    raise ValueError(
                        "Estructura de fila incorrecta."
                    )

                # Obtener el año correspondiente.
                anio = int(fila["Año"])

                # Conservar claves territoriales de cinco caracteres.
                clave = str(
                    int(fila["Cve. Municipio"])
                ).zfill(5)

                # Eliminar espacios innecesarios.
                nombre = fila["Municipio"].strip()

                # Comprobar la entidad federativa.
                if fila["Entidad"].strip() != "Jalisco":

                    raise ValueError(
                        "Entidad federativa incorrecta."
                    )

                # Validar el periodo histórico.
                if anio not in TOTALES_ESPERADOS:

                    raise ValueError(
                        f"Año no permitido: {anio}"
                    )

                # Jalisco contiene 125 municipios.
                # También existe la clave especial 14998.
                clave_valida = (
                    "14001" <= clave <= "14125"
                    or clave == NO_ESPECIFICADO
                )

                if not clave_valida:

                    raise ValueError(
                        f"Clave territorial inválida: {clave}"
                    )

                # Validar el nombre territorial.
                if not nombre or len(nombre) > 180:

                    raise ValueError(
                        "Nombre territorial inválido."
                    )

                # Construir la clasificación oficial.
                clasificacion = tuple(
                    fila[columna].strip()
                    for columna in COLUMNAS_CLASIFICACION
                )

                # Validar las categorías.
                if any(
                    not valor or len(valor) > 180
                    for valor in clasificacion
                ):

                    raise ValueError(
                        "Clasificación inválida."
                    )

                # Convertir las cantidades mensuales a números enteros.
                cantidades = tuple(
                    int(fila[mes])
                    for mes in MESES
                )

                # No aceptar valores negativos.
                # Tampoco convertir datos faltantes automáticamente en ceros.
                if any(
                    cantidad < 0
                    or cantidad > 2147483647
                    for cantidad in cantidades
                ):

                    raise ValueError(
                        "Cantidad mensual fuera de rango."
                    )

                # Entregar la fila normalizada.
                yield (
                    clave,
                    nombre,
                    anio,
                    clasificacion,
                    cantidades,
                )

            except (
                ValueError,
                TypeError,
                KeyError,
            ) as error:

                raise ValueError(
                    f"Error en la línea "
                    f"{numero_linea}: {error}"
                ) from error


#             ANALIZAR EL DATASET
# =====================================================

def analizar_dataset(ruta: Path):
    """
    Analiza completamente los datos de Jalisco.

    Esta función no modifica PostgreSQL.

    Construye los catálogos necesarios y calcula
    los valores de control para verificar la carga.
    """

    territorios = {}

    clasificaciones = set()

    # Conjunto para detectar registros duplicados.
    claves_vistas = set()

    # Contadores de filas y cantidades por año.
    filas_por_anio = Counter()

    totales_por_anio = Counter()

    # Controles por territorio y mes.
    #
    # Cada elemento contiene:
    #
    # [cantidad de registros, suma, registros en cero]
    #
    # Esto permite realizar una validación posterior
    # más detallada que una simple suma general.
    control_mensual = defaultdict(
        lambda: [0, 0, 0]
    )

    filas = 0

    registros_cero = 0

    print("\nANÁLISIS DEL DATASET")
    print("-" * 60)

    for (
        clave,
        nombre,
        anio,
        clasificacion,
        cantidades,
    ) in leer_filas_jalisco(ruta):

        # Verificar que cada clave territorial
        # conserve un nombre consistente.
        if (
            clave in territorios
            and territorios[clave] != nombre
        ):

            raise ValueError(
                f"Nombre inconsistente: {clave}"
            )

        territorios[clave] = nombre

        clasificaciones.add(clasificacion)

        # Cada combinación debe aparecer
        # únicamente una vez por año.
        clave_registro = (
            clave,
            anio,
            clasificacion,
        )

        if clave_registro in claves_vistas:

            raise ValueError(
                f"Registro duplicado: "
                f"{clave_registro}"
            )

        claves_vistas.add(clave_registro)

        # Actualizar contadores anuales.
        filas += 1

        filas_por_anio[anio] += 1

        totales_por_anio[anio] += sum(cantidades)

        registros_cero += cantidades.count(0)

        # Construir los controles mensuales.
        for mes, cantidad in enumerate(
            cantidades,
            start=1,
        ):

            periodo = date(anio, mes, 1)

            control = control_mensual[
                (clave, periodo)
            ]

            # Número de registros.
            control[0] += 1

            # Suma de cantidades.
            control[1] += cantidad

            # Número de registros con cero.
            control[2] += int(cantidad == 0)

        # Mostrar el progreso del análisis.
        if filas % 25000 == 0:

            print(
                f"Filas analizadas: {filas:,}"
            )

    # =================================================
    # VALIDACIONES GENERALES
    # =================================================

    if filas != FILAS_ESPERADAS:

        raise ValueError(
            f"Filas incorrectas: {filas:,}. "
            f"Esperadas: {FILAS_ESPERADAS:,}."
        )

    if len(territorios) != TERRITORIOS_ESPERADOS:

        raise ValueError(
            "Cantidad incorrecta de territorios."
        )

    if (
        len(clasificaciones)
        != CLASIFICACIONES_ESPERADAS
    ):

        raise ValueError(
            "Cantidad incorrecta de clasificaciones."
        )

    if (
        territorios.get(NO_ESPECIFICADO)
        != "No Especificado"
    ):

        raise ValueError(
            "Territorio especial incorrecto."
        )

    if registros_cero != CEROS_ESPERADOS:

        raise ValueError(
            "Cantidad incorrecta de registros en cero."
        )

    if dict(totales_por_anio) != TOTALES_ESPERADOS:

        raise ValueError(
            "Los totales anuales no coinciden "
            "con el CSV original."
        )

    # Validar la cobertura de cada año.
    for anio in TOTALES_ESPERADOS:

        esperado = (
            TERRITORIOS_ESPERADOS
            * CLASIFICACIONES_ESPERADAS
        )

        if filas_por_anio[anio] != esperado:

            raise ValueError(
                f"Cobertura incompleta durante {anio}."
            )

    # Comprobar que cada territorio y periodo
    # contenga las 98 clasificaciones esperadas.
    for clave_periodo, control in control_mensual.items():

        if control[0] != CLASIFICACIONES_ESPERADAS:

            raise ValueError(
                f"Cobertura incompleta: {clave_periodo}"
            )

    # =================================================
    # MOSTRAR RESULTADOS
    # =================================================

    print("\nValidación del CSV: CORRECTA")

    print(f"Filas originales: {filas:,}")

    print(f"Territorios: {len(territorios)}")

    print(
        f"Clasificaciones: "
        f"{len(clasificaciones)}"
    )

    print(
        f"Registros normalizados: {filas * 12:,}"
    )

    print(
        f"Registros con cantidad cero: "
        f"{registros_cero:,}"
    )

    print(
        f"Incidencia acumulada: "
        f"{sum(totales_por_anio.values()):,}"
    )

    print("\nTOTALES ANUALES")
    print("-" * 60)

    for anio, total in sorted(
        totales_por_anio.items()
    ):

        print(f"{anio}: {total:,}")

    # Devolver la información necesaria
    # para las siguientes fases del ETL.
    return {

        "territorios": territorios,

        "clasificaciones": clasificaciones,

        "totales_por_anio": totales_por_anio,

        "control_mensual": control_mensual,
    }


# =====================================================
# 5. IDENTIFICAR LA FUENTE EXISTENTE
# =====================================================

def obtener_fuente(db):
    """
    Obtiene el identificador de la fuente SESNSP.

    No utilizamos directamente el ID 14 porque
    puede variar en otras instalaciones de SIMPD.
    """

    consulta = (
        select(FUENTES.c.id_fuente)
        .where(
            FUENTES.c.nombre == NOMBRE_FUENTE
        )
        .with_for_update()
    )

    # Exigir que exista exactamente una fuente SESNSP.
    #
    # El bloqueo evita que dos ejecuciones de este ETL
    # importen simultáneamente la misma fuente.
    id_fuente = (
        db.execute(consulta)
        .scalar_one()
    )

    print(
        f"Fuente SESNSP encontrada. "
        f"ID: {id_fuente}"
    )

    return id_fuente


# =====================================================
# 6. IMPORTAR TERRITORIOS HISTÓRICOS
# =====================================================

def importar_territorios(db, territorios):
    """
    Importa los 126 territorios históricos.

    Relaciona los municipios históricos con los
    municipios operativos existentes en SIMPD.

    No crea ni modifica municipios operativos.
    """

    # Consultar los municipios registrados actualmente.
    consulta = (
        select(
            Municipio.id_municipio,
            Municipio.nombre,
        )
        .where(
            Municipio.estado == "Jalisco"
        )
    )

    municipios_operativos = {}

    for id_municipio, nombre in db.execute(consulta):

        nombre = nombre.strip()

        # Evitar asociaciones ambiguas.
        if nombre in municipios_operativos:

            raise ValueError(
                f"Municipio operativo duplicado: {nombre}"
            )

        municipios_operativos[nombre] = id_municipio

    registros = []

    vinculados = 0

    # Recorrer el catálogo extraído del CSV.
    for clave, nombre in sorted(
        territorios.items()
    ):

        # Determinar si corresponde a un municipio.
        es_municipio = (
            clave != NO_ESPECIFICADO
        )

        # Buscar coincidencias exactas por nombre.
        #
        # Si el municipio todavía no está registrado
        # en SIMPD, conservamos la relación como NULL.
        id_municipio = (
            municipios_operativos.get(nombre)
            if es_municipio
            else None
        )

        if id_municipio is not None:

            vinculados += 1

        registros.append({

            "clave_territorial": clave,

            "clave_entidad": CLAVE_JALISCO,

            "nombre": nombre,

            "es_municipio": es_municipio,

            "id_municipio": id_municipio,
        })

    # Preparar la inserción.
    sentencia = insert(
        TERRITORIOS
    ).values(registros)

    # UPSERT:
    #
    # Si el territorio existe, actualizar sus datos.
    # Si no existe, crear el registro.
    sentencia = sentencia.on_conflict_do_update(

        index_elements=[
            TERRITORIOS.c.clave_territorial,
        ],

        set_={

            "nombre":
                sentencia.excluded.nombre,

            "es_municipio":
                sentencia.excluded.es_municipio,

            "id_municipio":
                sentencia.excluded.id_municipio,
        },

        # Evitar actualizar un territorio que esté
        # registrado con una entidad incompatible.
        where=(
            TERRITORIOS.c.clave_entidad
            == sentencia.excluded.clave_entidad
        ),
    )

    db.execute(sentencia)

    # Comprobar que todos los territorios correspondan
    # a la entidad federativa esperada.
    cantidad_guardada = db.execute(

        select(func.count())

        .select_from(TERRITORIOS)

        .where(
            TERRITORIOS.c.clave_entidad
            == CLAVE_JALISCO
        )

        .where(
            TERRITORIOS.c.clave_territorial.in_(
                territorios.keys()
            )
        )

    ).scalar_one()

    if cantidad_guardada != len(territorios):

        raise ValueError(
            "Conflicto en el catálogo territorial."
        )

    print(
        f"Territorios procesados: {len(registros)}"
    )

    print(
        f"Municipios operativos vinculados: "
        f"{vinculados}"
    )


# =====================================================
# 7. IMPORTAR CLASIFICACIONES OFICIALES
# =====================================================

def importar_clasificaciones(db, clasificaciones):
    """
    Guarda las 98 clasificaciones oficiales.

    Devuelve un diccionario que relaciona cada
    clasificación con su identificador interno.
    """

    registros = []

    for (
        bien_juridico,
        tipo_delito,
        subtipo_delito,
        modalidad,
    ) in sorted(clasificaciones):

        registros.append({

            "metodologia": METODOLOGIA,

            "bien_juridico": bien_juridico,

            "tipo_delito": tipo_delito,

            "subtipo_delito": subtipo_delito,

            "modalidad": modalidad,
        })

    # Preparar inserción.
    sentencia = insert(
        CLASIFICACIONES
    ).values(registros)

    # Si la clasificación ya existe,
    # no insertar nuevamente.
    sentencia = sentencia.on_conflict_do_nothing(

        constraint="uq_clasificacion_incidencia"

    )

    db.execute(sentencia)

    # Recuperar las clasificaciones almacenadas.
    consulta = (

        select(

            CLASIFICACIONES.c.id_clasificacion,

            CLASIFICACIONES.c.bien_juridico,

            CLASIFICACIONES.c.tipo_delito,

            CLASIFICACIONES.c.subtipo_delito,

            CLASIFICACIONES.c.modalidad,

        )

        .where(
            CLASIFICACIONES.c.metodologia
            == METODOLOGIA
        )
    )

    # Diccionario para buscar IDs rápidamente.
    #
    # Esto evita hacer una consulta por cada
    # uno de los registros históricos.
    catalogo = {}

    for (
        id_clasificacion,
        bien,
        tipo,
        subtipo,
        modalidad,
    ) in db.execute(consulta):

        clave = (
            bien,
            tipo,
            subtipo,
            modalidad,
        )

        catalogo[clave] = id_clasificacion

    # Comprobar que todas las clasificaciones
    # del CSV existan dentro de PostgreSQL.
    if not clasificaciones.issubset(
        catalogo.keys()
    ):

        raise ValueError(
            "No se pudieron registrar todas "
            "las clasificaciones."
        )

    print(
        f"Clasificaciones procesadas: "
        f"{len(registros)}"
    )

    return catalogo


# =====================================================
# 8. INSERTAR REGISTROS POR LOTES
# =====================================================

def guardar_lote(db, lote):
    """
    Inserta un conjunto de registros históricos.

    Si el registro existe, actualiza su cantidad
    únicamente cuando sea diferente.
    """

    if not lote:
        return

    sentencia = insert(
        INCIDENCIA
    ).values(lote)

    # La clave primaria compuesta evita duplicados.
    #
    # Identificamos cada registro por:
    #
    # - Fuente.
    # - Territorio.
    # - Clasificación.
    # - Periodo mensual.
    sentencia = sentencia.on_conflict_do_update(

        index_elements=[

            INCIDENCIA.c.id_fuente,

            INCIDENCIA.c.clave_territorial,

            INCIDENCIA.c.id_clasificacion,

            INCIDENCIA.c.periodo,
        ],

        set_={

            "cantidad":
                sentencia.excluded.cantidad,

            "fecha_importacion":
                func.now(),
        },

        # Evitar escrituras innecesarias cuando
        # la cantidad almacenada es idéntica.
        where=(

            INCIDENCIA.c.cantidad
            != sentencia.excluded.cantidad

        ),
    )

    db.execute(sentencia)

    # No ejecutar commit aquí.
    #
    # Toda la importación pertenece a una sola
    # transacción que se confirma al final.


# =====================================================
# 9. IMPORTAR LOS REGISTROS MENSUALES
# =====================================================

def importar_incidencia(
    db,
    ruta: Path,
    id_fuente: int,
    catalogo,
):
    """
    Convierte las columnas mensuales del CSV
    en registros individuales de PostgreSQL.

    Utiliza lotes para limitar el consumo de RAM.
    """

    lote = []

    procesados = 0

    print("\nIMPORTACIÓN DE INCIDENCIA HISTÓRICA")
    print("-" * 60)

    for (
        clave,
        nombre,
        anio,
        clasificacion,
        cantidades,
    ) in leer_filas_jalisco(ruta):

        # Buscar el ID de la clasificación
        # dentro del catálogo en memoria.
        id_clasificacion = catalogo[
            clasificacion
        ]

        # Transformar los doce meses.
        for mes, cantidad in enumerate(
            cantidades,
            start=1,
        ):

            # Cada periodo representa el primer
            # día del mes correspondiente.
            periodo = date(anio, mes, 1)

            registro = {

                "id_fuente": id_fuente,

                "clave_territorial": clave,

                "id_clasificacion":
                    id_clasificacion,

                "periodo": periodo,

                "cantidad": cantidad,
            }

            # Agregar registro al lote actual.
            lote.append(registro)

            procesados += 1

            # Guardar cuando el lote alcanza
            # el tamaño máximo configurado.
            if len(lote) >= TAMANIO_LOTE:

                guardar_lote(db, lote)

                lote.clear()

            # Mostrar el progreso.
            if procesados % 100000 == 0:

                porcentaje = (

                    procesados
                    / REGISTROS_ESPERADOS
                    * 100

                )

                print(

                    f"Procesados: "
                    f"{procesados:,} / "
                    f"{REGISTROS_ESPERADOS:,} "
                    f"({porcentaje:.2f}%)",

                    flush=True,
                )

    # Guardar los registros restantes.
    if lote:

        guardar_lote(db, lote)

        lote.clear()

    # Comprobar el número total procesado.
    if procesados != REGISTROS_ESPERADOS:

        raise ValueError(

            f"Registros procesados incorrectos: "
            f"{procesados:,}"

        )

    print(
        f"Registros mensuales procesados: "
        f"{procesados:,}"
    )


# =====================================================
# 10. VALIDAR LOS DATOS DE POSTGRESQL
# =====================================================

def validar_importacion(
    db,
    id_fuente: int,
    analisis,
):
    """
    Compara la información almacenada en PostgreSQL
    contra los controles obtenidos del CSV original.

    La validación ocurre antes del COMMIT.

    Si existe una diferencia, se cancela
    la transacción completa.
    """

    print("\nVALIDACIÓN DE POSTGRESQL")
    print("-" * 60)

    # Relacionar los registros históricos
    # con sus catálogos.
    tablas = (

        INCIDENCIA.join(

            CLASIFICACIONES,

            INCIDENCIA.c.id_clasificacion
            == CLASIFICACIONES.c.id_clasificacion,

        )

        .join(

            TERRITORIOS,

            INCIDENCIA.c.clave_territorial
            == TERRITORIOS.c.clave_territorial,

        )
    )

    # Agrupar registros por municipio y mes.
    consulta = (

        select(

            INCIDENCIA.c.clave_territorial,

            INCIDENCIA.c.periodo,

            # Cantidad de filas almacenadas.
            func.count(),

            # Suma de incidencia registrada.
            func.sum(INCIDENCIA.c.cantidad),

            # Número de registros con cantidad cero.
            func.count().filter(
                INCIDENCIA.c.cantidad == 0
            ),

        )

        .select_from(tablas)

        # Limitar a la fuente SESNSP.
        .where(
            INCIDENCIA.c.id_fuente == id_fuente
        )

        # No mezclar metodologías.
        .where(
            CLASIFICACIONES.c.metodologia
            == METODOLOGIA
        )

        # Limitar exclusivamente a Jalisco.
        .where(
            TERRITORIOS.c.clave_entidad
            == CLAVE_JALISCO
        )

        .group_by(

            INCIDENCIA.c.clave_territorial,

            INCIDENCIA.c.periodo,

        )
    )

    # Controles obtenidos directamente de PostgreSQL.
    controles_db = {}

    # Contadores generales de verificación.
    total_registros = 0

    total_incidencia = 0

    total_ceros = 0

    totales_anuales_db = Counter()

    for (
        clave,
        periodo,
        registros,
        cantidad,
        ceros,
    ) in db.execute(consulta):

        # Guardar el resultado agrupado.
        controles_db[
            (clave, periodo)
        ] = [

            int(registros),

            int(cantidad),

            int(ceros),
        ]

        # Actualizar contadores.
        total_registros += int(registros)

        total_incidencia += int(cantidad)

        total_ceros += int(ceros)

        totales_anuales_db[
            periodo.year
        ] += int(cantidad)

    # =================================================
    # COMPARAR CONTRA EL CSV
    # =================================================

    if total_registros != REGISTROS_ESPERADOS:

        raise ValueError(
            "El número de registros de PostgreSQL "
            "no coincide con el CSV."
        )

    if total_incidencia != INCIDENCIA_ESPERADA:

        raise ValueError(
            "La incidencia acumulada no coincide."
        )

    if total_ceros != CEROS_ESPERADOS:

        raise ValueError(
            "La cantidad de registros en cero "
            "no coincide."
        )

    if dict(totales_anuales_db) != TOTALES_ESPERADOS:

        raise ValueError(
            "Los totales anuales de PostgreSQL "
            "no coinciden con el CSV."
        )

    # Validación por cada combinación
    # de territorio y periodo mensual.
    if controles_db != analisis["control_mensual"]:

        raise ValueError(
            "Existen diferencias en los controles "
            "mensuales por territorio."
        )

    print(
        f"Registros en PostgreSQL: "
        f"{total_registros:,}"
    )

    print(
        f"Incidencia acumulada: "
        f"{total_incidencia:,}"
    )

    print(
        f"Registros en cero: "
        f"{total_ceros:,}"
    )

    print(
        "Validación anual: CORRECTA"
    )

    print(
        "Validación mensual por territorio: CORRECTA"
    )

    print(
        "Validación general: CORRECTA"
    )


# =====================================================
# 11. ACTIVAR LA FUENTE SESNSP
# =====================================================

def activar_fuente(db, id_fuente: int):
    """
    Actualiza el estado de la fuente SESNSP.

    Se ejecuta únicamente después de que todos
    los controles de integridad sean correctos.
    """

    descripcion = (

        "Fuente oficial de incidencia delictiva "

        "municipal de Jalisco. "

        "Metodología SESNSP 2015-2025. "

        "Versión del dataset: octubre de 2026. "

        f"Archivo: {NOMBRE_ARCHIVO}. "

        f"SHA-256: {SHA256_ESPERADO}."
    )

    sentencia = (

        update(FUENTES)

        .where(
            FUENTES.c.id_fuente == id_fuente
        )

        .values(

            activa=True,

            descripcion=descripcion,

        )
    )

    db.execute(sentencia)

    print(
        "Fuente SESNSP activada correctamente."
    )


# =====================================================
# 12. EJECUTAR EL ETL COMPLETO
# =====================================================

def ejecutar_etl(
    ruta: Path,
    importar: bool,
):
    """
    Coordina todas las fases del proceso ETL.
    """

    print("=" * 60)

    print("SIMPD - ETL DE INCIDENCIA HISTÓRICA")

    print("=" * 60)

    # Primera fase:
    # verificar la integridad del archivo.
    verificar_archivo(ruta)

    # Segunda fase:
    # analizar el dataset sin modificar PostgreSQL.
    analisis = analizar_dataset(ruta)

    # Si solamente estamos validando,
    # finalizar sin abrir una transacción.
    if not importar:

        print("\n" + "=" * 60)

        print("VALIDACIÓN FINALIZADA")

        print(
            "No se realizaron modificaciones "
            "en PostgreSQL."
        )

        print("=" * 60)

        return

    # Tercera fase:
    # importar los datos dentro de una transacción.
    try:

        # SessionLocal.begin confirma automáticamente
        # la transacción cuando todo termina bien.
        #
        # Si ocurre una excepción, realiza rollback.
        with SessionLocal.begin() as db:

            # Identificar y bloquear la fuente.
            id_fuente = obtener_fuente(db)

            # Importar los territorios.
            importar_territorios(

                db,

                analisis["territorios"],

            )

            # Importar las clasificaciones.
            catalogo = importar_clasificaciones(

                db,

                analisis["clasificaciones"],

            )

            # Importar los datos mensuales.
            importar_incidencia(

                db,

                ruta,

                id_fuente,

                catalogo,

            )

            # Comprobar que el CSV no haya cambiado
            # durante el proceso de importación.
            if calcular_sha256(ruta) != SHA256_ESPERADO:

                raise ValueError(
                    "El archivo cambió durante "
                    "la importación."
                )

            # Comparar PostgreSQL contra el CSV.
            validar_importacion(

                db,

                id_fuente,

                analisis,

            )

            # Activar la fuente después de validar.
            activar_fuente(

                db,

                id_fuente,

            )

        # Al salir correctamente del bloque anterior
        # SQLAlchemy ya realizó el COMMIT.
        print("\n" + "=" * 60)

        print("IMPORTACIÓN COMPLETADA CORRECTAMENTE")

        print("Transacción confirmada: COMMIT")

        print("=" * 60)

    except Exception as error:

        # Si ocurrió un error dentro de la transacción,
        # SQLAlchemy habrá realizado el rollback.
        print("\n" + "=" * 60)

        print("ERROR DURANTE LA IMPORTACIÓN")

        print(f"Detalle: {error}")

        print(
            "La importación no pudo confirmarse. "
            "Revisa el error antes de continuar."
        )

        print("=" * 60)

        # Propagar el error para que el proceso
        # termine con un código distinto de cero.
        raise


# =====================================================
# 13. ARGUMENTOS DE TERMINAL
# =====================================================

def main():
    """
    Punto de entrada del programa.

    Permite seleccionar el modo de ejecución
    y opcionalmente una ruta diferente al CSV.
    """

    parser = argparse.ArgumentParser(

        description=(
            "ETL de incidencia delictiva histórica "
            "de SIMPD."
        )

    )

    # La validación y la importación son
    # modos mutuamente excluyentes.
    modos = parser.add_mutually_exclusive_group(
        required=True
    )

    # Modo de análisis sin escritura.
    modos.add_argument(

        "--validar",

        action="store_true",

        help="Validar el CSV sin modificar PostgreSQL.",

    )

    # Modo de importación completa.
    modos.add_argument(

        "--importar",

        action="store_true",

        help="Importar los registros a PostgreSQL.",

    )

    # Permitir especificar otra ubicación del archivo.
    parser.add_argument(

        "--archivo",

        type=Path,

        default=RUTA_CSV,

        help="Ruta del archivo CSV original.",

    )

    # Obtener los argumentos de terminal.
    args = parser.parse_args()

    # Ejecutar el proceso correspondiente.
    ejecutar_etl(

        ruta=args.archivo,

        importar=args.importar,

    )

if __name__ == "__main__":

    main()