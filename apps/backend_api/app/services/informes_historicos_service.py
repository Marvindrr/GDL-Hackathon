"""
Generación de informes históricos de SIMPD.

Utiliza información agregada del SESNSP y almacena
una instantánea de las estadísticas en PostgreSQL.
"""

from calendar import monthrange
from dataclasses import replace
from io import BytesIO
from xml.sax.saxutils import escape

from app.infrastructure.db.models.informe_models import (
    InformeOperativo,
)

from app.services.estadisticas_historicas_service import (
    PERIODO_MINIMO,
    PERIODO_MAXIMO,
    construir_filtros,
    obtener_comparativa,
    obtener_serie_mensual,
    obtener_serie_anual,
    obtener_distribucion,
    obtener_metadatos,
    obtener_municipios,
)


# Identificador del nuevo tipo de informe.
TIPO_HISTORICO = "Incidencia histórica SESNSP"


#  GENERAR Y ALMACENAR EL INFORME
def crear_informe_historico(db, data):
    """
    Consulta PostgreSQL y guarda una instantánea
    de los resultados históricos.

    El commit será responsabilidad del endpoint.
    """

    # Validar la estructura recibida.
    if not isinstance(data, dict):
        raise ValueError("Se requiere un objeto JSON.")

    if set(data) - {"anio", "municipio", "tipo_delito"}:
        raise ValueError(
            "Parámetros de informe histórico no admitidos."
        )

    anio = data.get("anio")

    if type(anio) not in (int, str):
        raise ValueError("Indica un año válido.")

    argumentos = {
        "anio": str(anio),
    }

    # Validar los filtros opcionales.
    for campo in ("municipio", "tipo_delito"):

        valor = data.get(campo)

        if valor is not None:

            if not isinstance(valor, str):
                raise ValueError(
                    f"El campo {campo} debe ser texto."
                )

            argumentos[campo] = valor

    # Reutilizar las validaciones del servicio histórico.
    filtros = construir_filtros(db, argumentos)

    # Obtener resumen y comparación anual.
    comparativa = obtener_comparativa(db, filtros)

    if comparativa["actual"]["sin_datos"]:
        raise ValueError(
            "No hay información para generar el informe."
        )

    # Resolver el nombre del territorio.
    territorio = (
        "Todo Jalisco "
        "(incluye municipio no especificado)"
    )

    if filtros.municipio:

        territorio = next(
            t["nombre"]
            for t in obtener_municipios(db)["municipios"]
            if t["clave_territorial"] == filtros.municipio
        )

    # La gráfica anual utiliza toda la cobertura, conservando los filtros de municipio y delito.
    filtros_anuales = replace(
        filtros,
        desde=PERIODO_MINIMO,
        hasta=PERIODO_MAXIMO,
    )

    # Guardar una instantánea completa de los datos.
    contenido = {

        "version_snapshot": 1,

        "fuente": obtener_metadatos(db),

        "filtros": filtros.serializar(),

        "territorio": territorio,

        "comparativa": comparativa,

        "mensual": obtener_serie_mensual(
            db, filtros
        )["serie"],

        "anual": obtener_serie_anual(
            db, filtros_anuales
        )["serie"],

        "distribucion": obtener_distribucion(
            db, filtros
        )["distribucion"],

    }

    # Obtener el último día del mes seleccionado.
    hasta = filtros.hasta.replace(
        day=monthrange(
            filtros.hasta.year,
            filtros.hasta.month,
        )[1]
    )

    # Reutilizar el modelo existente de informes.
    informe = InformeOperativo(

        tipo=TIPO_HISTORICO,

        desde=filtros.desde,

        hasta=hasta,

        contenido=contenido,

        estado_revision="pendiente",

        version_revision=0,

    )

    db.add(informe)

    # Obtener el ID generado por PostgreSQL.
    db.flush()

    return informe


# GENERAR EL DOCUMENTO PDF
def generar_pdf_historico(informe):
    """
    Genera el PDF utilizando exclusivamente
    la instantánea almacenada.

    No vuelve a consultar las estadísticas originales.
    """

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import getSampleStyleSheet

    from reportlab.platypus import (
        SimpleDocTemplate,
        Paragraph,
        Spacer,
        Table,
        TableStyle,
        PageBreak,
    )

    from reportlab.graphics.shapes import (
        Drawing,
        Rect,
        String,
        Line,
    )

    # Recuperar el contenido almacenado.
    d = informe.contenido

    c = d["comparativa"]

    r = c["actual"]

    f = d["filtros"]

    fuente = d["fuente"]

    styles = getSampleStyleSheet()

    buf = BytesIO()

    story = []

    # FUNCIONES AUXILIARES DEL PDF
    def num(v):
        """Formatear cantidades y valores decimales."""

        if v is None:
            return "Sin datos"

        if isinstance(v, float):
            return f"{v:,.2f}".rstrip("0").rstrip(".")

        return f"{v:,}"

    def pct(v):
        """Formatear porcentajes."""

        return (
            "Sin datos"
            if v is None
            else f"{v:+.2f}%"
        )

    def par(valor, estilo="Normal"):
        """Crear un párrafo con texto protegido."""

        return Paragraph(
            escape(str(valor)),
            styles[estilo],
        )

    def tabla(filas, anchos):
        """Crear tablas con un diseño uniforme."""

        t = Table(
            filas,
            colWidths=anchos,
            repeatRows=1,
            hAlign="LEFT",
        )

        t.setStyle(TableStyle([

            (
                "BACKGROUND",
                (0, 0), (-1, 0),
                colors.HexColor("#E2E8F0"),
            ),

            (
                "FONTNAME",
                (0, 0), (-1, 0),
                "Helvetica-Bold",
            ),

            (
                "FONTSIZE",
                (0, 0), (-1, -1),
                9,
            ),

            (
                "BOTTOMPADDING",
                (0, 0), (-1, -1),
                5,
            ),

            (
                "VALIGN",
                (0, 0), (-1, -1),
                "TOP",
            ),

            (
                "ROWBACKGROUNDS",
                (0, 1), (-1, -1),
                [
                    colors.white,
                    colors.HexColor("#F8FAFC"),
                ],
            ),

            (
                "LINEBELOW",
                (0, 0), (-1, 0),
                0.5,
                colors.HexColor("#94A3B8"),
            ),

        ]))

        return t

    def grafica(datos, campo):
        """
        Dibujar una gráfica de barras directamente
        mediante ReportLab.

        No requiere instalar Matplotlib.
        """

        if not datos:
            return par("Sin información disponible.")

        dibujo = Drawing(500, 146)

        maximo = max(
            1,
            max(x["cantidad"] for x in datos),
        )

        base = 24
        alto = 100
        izquierda = 66
        ancho = 420

        paso = ancho / len(datos)

        # Dibujar líneas de referencia.
        for fraccion in (0, 0.5, 1):

            y = base + alto * fraccion

            dibujo.add(
                Line(
                    izquierda,
                    y,
                    izquierda + ancho,
                    y,
                    strokeColor=colors.HexColor("#CBD5E1"),
                )
            )

            dibujo.add(
                String(
                    izquierda - 5,
                    y - 3,
                    f"{maximo * fraccion:,.0f}",
                    fontSize=8,
                    textAnchor="end",
                )
            )

        # Dibujar las barras de los datos almacenados.
        for i, item in enumerate(datos):

            x = izquierda + i * paso + paso * 0.2

            h = alto * item["cantidad"] / maximo

            dibujo.add(
                Rect(
                    x,
                    base,
                    paso * 0.6,
                    h,
                    fillColor=colors.HexColor("#4F46E5"),
                    strokeColor=None,
                )
            )

            dibujo.add(
                String(
                    x + paso * 0.3,
                    10,
                    str(item[campo]),
                    fontSize=8,
                    textAnchor="middle",
                )
            )

        return dibujo

    # PRIMERA SECCIÓN: RESUMEN HISTÓRICO
    story.extend([

        par(
            "SIMPD | Informe histórico",
            "Title",
        ),

        par(
            d["territorio"],
            "Heading2",
        ),

        par(
            f"Informe #{informe.id} | "
            f"Periodo: {f['desde']} a {f['hasta']}"
        ),

        par(
            f"Categoría: "
            f"{f['tipo_delito'] or 'Todas las categorías'}"
        ),

        par(
            f"Fuente: {fuente['fuente']} | "
            f"Metodología: {fuente['metodologia']}"
        ),

        par(fuente["limitaciones"]),

        Spacer(1, 10),

        tabla(
            [
                ["Indicador", "Valor"],

                [
                    "Incidencia registrada",
                    num(r["incidencia_total"]),
                ],

                [
                    "Promedio mensual",
                    num(r["promedio_mensual"]),
                ],

                [
                    "Variación respecto al año anterior",
                    pct(c["variacion_pct"]),
                ],

                [
                    "Meses disponibles",
                    f"{r['meses_disponibles']} / "
                    f"{r['meses_solicitados']}",
                ],
            ],
            [320, 180],
        ),

        par(c["motivo"])
        if c.get("motivo")
        else Spacer(1, 4),

        # EVOLUCIÓN MENSUAL
        par(
            "Evolución mensual",
            "Heading2",
        ),

        grafica(
            d["mensual"],
            "nombre_mes",
        ),

        tabla(

            [
                ["Periodo", "Incidencia registrada"]
            ]

            + [

                [
                    x["periodo"],
                    num(x["cantidad"]),
                ]

                for x in d["mensual"]

            ],

            [250, 250],

        ),

        PageBreak(),

        # EVOLUCIÓN ANUAL
        par(
            "Evolución anual del historial disponible",
            "Heading2",
        ),

        grafica(
            d["anual"],
            "anio",
        ),

        par(
            "Las series conservan los filtros de territorio "
            "y categoría. Los años parciales no equivalen "
            "a años completos."
        ),

        tabla(

            [
                ["Año", "Incidencia", "Meses disponibles"]
            ]

            + [

                [
                    x["anio"],
                    num(x["cantidad"]),
                    x["meses"],
                ]

                for x in d["anual"]

            ],

            [130, 185, 185],

        ),

        # DISTRIBUCIÓN POR CATEGORÍAS
        par(
            "Distribución por tipo de delito",
            "Heading2",
        ),

        tabla(

            [
                ["Categoría", "Cantidad", "Participación"]
            ]

            + [

                [
                    par(x["tipo_delito"]),

                    num(x["cantidad"]),

                    "—"
                    if x["porcentaje"] is None
                    else f"{x['porcentaje']:.2f}%",
                ]

                for x in d["distribucion"]

            ],

            [300, 100, 100],

        ),

        Spacer(1, 12),

        par(
            f"Archivo de origen: "
            f"{fuente['archivo_origen']}"
        ),

        par(
            "Informe generado a partir de una instantánea "
            "almacenada. Sin firma digital."
        ),

    ])

    # CONSTRUIR EL DOCUMENTO FINAL
    SimpleDocTemplate(

        buf,

        pagesize=letter,

        leftMargin=46,

        rightMargin=46,

        topMargin=40,

        bottomMargin=40,

        title="SIMPD | Informe histórico",

    ).build(story)

    # Regresar al inicio del archivo.
    buf.seek(0)

    return buf