from datetime import date, timedelta
from io import BytesIO
from xml.sax.saxutils import escape
from flask import Blueprint, current_app, jsonify, request, send_file
from sqlalchemy import func
from sqlalchemy.exc import SQLAlchemyError
from app.infrastructure.db.session import SessionLocal
from app.infrastructure.db.models import InformeOperativo
from app.services.estadisticas_service import resumen

bp = Blueprint('estadisticas_reportes', __name__, url_prefix='/api')
TIPOS = ('Resumen ejecutivo', 'Eventos por zona')


def fechas(data, hoy):
    try:
        desde, hasta = date.fromisoformat(data['desde']), date.fromisoformat(data['hasta'])
    except (KeyError, TypeError, ValueError):
        raise ValueError('Indica desde y hasta en formato YYYY-MM-DD.')
    if desde > hasta or (hasta-desde).days >= 366 or hasta > hoy:
        raise ValueError('Periodo inválido: máximo 366 días y sin fechas futuras.')
    return desde, hasta


@bp.errorhandler(ValueError)
def invalid(error):
    return jsonify(error=str(error)), 400


@bp.errorhandler(SQLAlchemyError)
def db_error(error):
    current_app.logger.exception('Error en estadísticas/reportes')
    return jsonify(error='No se pudo consultar o guardar en la base de datos.'), 503


@bp.get('/estadisticas/resumen')
def estadisticas():
    try:
        dias = int(request.args.get('dias', '30'))
    except ValueError:
        raise ValueError('dias debe ser 7, 30 o 90.')
    if dias not in (7, 30, 90):
        raise ValueError('dias debe ser 7, 30 o 90.')
    with SessionLocal() as db:
        hoy = db.query(func.current_date()).scalar()
        return jsonify(resumen(db, hoy-timedelta(days=dias-1), hoy))


def serializar(r):
    return {'id': r.id, 'name': r.tipo, 'type': r.tipo, 'period': f'{r.desde.isoformat()} — {r.hasta.isoformat()}', 'status': 'Listo', 'author': 'Sistema', 'initials': 'SI', 'created_at': r.created_at.isoformat()}


@bp.get('/reportes')
def listar():
    with SessionLocal() as db:
        q = db.query(InformeOperativo)
        hoy = db.query(func.current_date()).scalar()
        inicio_mes = hoy.replace(day=1)
        inicio_anterior = (inicio_mes - timedelta(days=1)).replace(day=1)
        inicio_siguiente = (inicio_mes + timedelta(days=32)).replace(day=1)
        mes = q.filter(
            InformeOperativo.created_at >= inicio_mes,
            InformeOperativo.created_at < inicio_siguiente,
        ).count()
        anterior = q.filter(
            InformeOperativo.created_at >= inicio_anterior,
            InformeOperativo.created_at < inicio_mes,
        ).count()
        rows = q.order_by(InformeOperativo.id.desc()).limit(200).all()
        # Estos indicadores requieren flujos de revisión, programación y
        # criterios de cumplimiento que aún no existen en el módulo.
        return jsonify(
            reportes=[serializar(r) for r in rows], total=q.count(),
            este_mes=mes, mes_anterior=anterior,
            pendientes_revision=None, programados=None,
            cumplimiento_documental_pct=None,
        )


@bp.post('/reportes')
def generar():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ValueError('Se requiere un objeto JSON.')
    tipo = data.get('tipo')
    if tipo not in TIPOS:
        raise ValueError('Tipo de informe no soportado.')
    with SessionLocal() as db:
        desde, hasta = fechas(data, db.query(func.current_date()).scalar())
        r = InformeOperativo(tipo=tipo, desde=desde, hasta=hasta, contenido=resumen(db, desde, hasta))
        db.add(r)
        db.commit()
        db.refresh(r)
        return jsonify(serializar(r)), 201


@bp.get('/reportes/<int:id>/pdf')
def pdf(id):
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
    from reportlab.lib import colors
    with SessionLocal() as db:
        r = db.get(InformeOperativo, id)
        if r is None:
            return jsonify(error='Informe no encontrado.'), 404
        d = r.contenido
        buf = BytesIO()
        styles = getSampleStyleSheet()
        story = [Paragraph('SIMPD | Informe operativo', styles['Title']), Paragraph(escape(r.tipo), styles['Heading2']), Paragraph(f'Periodo: {d["desde"]} a {d["hasta"]} | ID: {id}', styles['Normal']), Spacer(1, 12)]
        story += [Paragraph(f'Eventos registrados: {d["total"]} | Cerrados/resueltos: {d["resueltos"]}', styles['Normal']), Paragraph('Tiempo medio de atención de alertas: ' + (str(d['respuesta_min'])+' min' if d['respuesta_min'] is not None else 'Sin datos'), styles['Normal']), Paragraph('Eventos registrados no equivalen a delitos confirmados. Informe sin firma digital.', styles['Normal']), Spacer(1, 12)]
        if r.tipo == 'Resumen ejecutivo':
            story.append(Paragraph('Riesgo base medio de zonas: ' + (str(d['riesgo_base_promedio']) + ' /100' if d['riesgo_base_promedio'] is not None else 'Sin datos'), styles['Normal']))
            story.append(Paragraph('Distribución de severidad: ' + escape(', '.join(f"{x['name']}: {x['value']}" for x in d['riskData']) or 'Sin eventos'), styles['Normal']))
            story.append(Paragraph('Eventos por fecha de registro', styles['Heading2']))
            rows = [['Fecha', 'Registrados', 'Cerrados/resueltos']] + [[x['day'], x['registrados'], x['resueltos']] for x in d['incidentData']]
        else:
            story.append(Paragraph('Zonas con más eventos registrados', styles['Heading2']))
            rows = [['Zona', 'Eventos']] + [[Paragraph(escape(x['name']), styles['Normal']), x['value']] for x in d['zones']]
        table = Table(rows, repeatRows=1, hAlign='LEFT', colWidths=[300, 100] if r.tipo != 'Resumen ejecutivo' else [140, 120, 140])
        table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#e2e8f0')), ('GRID',(0,0),(-1,-1),0.25,colors.grey), ('VALIGN',(0,0),(-1,-1),'TOP')]))
        story.append(table)
        SimpleDocTemplate(buf, pagesize=letter).build(story)
        buf.seek(0)
        return send_file(buf, mimetype='application/pdf', as_attachment=True, download_name=f'SIMPD-{id}.pdf')
