from datetime import date, datetime, time, timedelta
from sqlalchemy import func, case
from app.infrastructure.db.models.event_models import EventoSeguridad, AlertaSeguridad
from app.infrastructure.db.models.geo_models import Zona


def resumen(db, desde: date, hasta: date):
    """Cohorte por fecha de registro; fechas según reloj de la base de datos."""
    inicio = datetime.combine(desde, time.min)
    fin = datetime.combine(hasta + timedelta(days=1), time.min)
    E, A = EventoSeguridad, AlertaSeguridad
    filtro = (E.fecha_inicio >= inicio, E.fecha_inicio < fin)
    cerrado = func.lower(E.estado).in_(['resuelto', 'cerrado'])
    dia = func.date(E.fecha_inicio)
    filas = db.query(dia, func.count(E.id_evento), func.sum(case((cerrado, 1), else_=0))).filter(*filtro).group_by(dia).all()
    por_dia = {d: (int(n), int(c or 0)) for d, n, c in filas}
    serie = []
    for i in range((hasta - desde).days + 1):
        d = desde + timedelta(days=i)
        n, c = por_dia.get(d, (0, 0))
        serie.append({'day': d.isoformat(), 'registrados': n, 'resueltos': c})
    total = sum(r['registrados'] for r in serie)
    resueltos = sum(r['resueltos'] for r in serie)
    previo = db.query(func.count(E.id_evento)).filter(E.fecha_inicio >= inicio - (fin-inicio), E.fecha_inicio < inicio).scalar() or 0
    respuesta = db.query(func.avg(func.extract('epoch', A.fecha_atencion - A.fecha_alerta) / 60)).filter(A.fecha_alerta >= inicio, A.fecha_alerta < fin, A.fecha_atencion >= A.fecha_alerta).scalar()
    riesgo = db.query(func.avg(Zona.riesgo_base)).scalar()
    severidad = db.query(E.severidad, func.count(E.id_evento)).filter(*filtro).group_by(E.severidad).order_by(E.severidad).all()
    # No se presupone una escala clínica/operativa de severidad no documentada.
    colores = ['#22d3ee', '#4f46e5', '#a855f7', '#fb7185']
    distribucion = [{'name': f'Severidad {s}', 'value': n, 'color': colores[i % len(colores)]} for i, (s, n) in enumerate(severidad)]
    ranking = db.query(Zona.id_zona, Zona.nombre, func.count(E.id_evento)).join(E, E.id_zona == Zona.id_zona).filter(*filtro).group_by(Zona.id_zona, Zona.nombre).order_by(func.count(E.id_evento).desc(), Zona.id_zona).limit(10).all()
    # Ranking agregado por zona; no expone personas, cámaras ni ubicaciones precisas.
    maximo = max((n for _, _, n in ranking), default=1)
    zonas = [{'id': i, 'name': nombre, 'value': n, 'width': f'{100*n/maximo:.1f}%'} for i, nombre, n in ranking]
    return {'desde': desde.isoformat(), 'hasta': hasta.isoformat(), 'total': total, 'previo': previo, 'resueltos': resueltos, 'cambio_pct': round((total-previo)*100/previo, 1) if previo else None, 'respuesta_min': round(float(respuesta), 2) if respuesta is not None else None, 'riesgo_base_promedio': round(float(riesgo), 2) if riesgo is not None else None, 'resolucion_pct': round(resueltos*100/total, 1) if total else None, 'incidentData': serie, 'riskData': distribucion, 'zones': zonas}
