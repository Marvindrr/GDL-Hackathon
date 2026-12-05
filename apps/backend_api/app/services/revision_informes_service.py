"""Reglas de revisión documental; no modifica el contenido del informe."""
from hmac import compare_digest
from pathlib import Path

ESTADOS = {'pendiente': 'Pendiente de revisión', 'aprobado': 'Aprobado', 'correcciones': 'Requiere correcciones'}
TRANSICIONES = {'pendiente': {'aprobado', 'correcciones'}, 'correcciones': {'pendiente'}, 'aprobado': set()}
CLAVE = Path(__file__).resolve().parents[2] / '.simpd-review-key'


def autorizacion(clave_recibida):
    """Clave local compartida: no acredita una identidad individual."""
    try:
        clave = CLAVE.read_text(encoding='utf-8').strip()
    except (OSError, UnicodeError):
        return 503
    if len(clave) < 32:
        return 503
    if not compare_digest(clave.encode('utf-8'), clave_recibida.encode('utf-8')):
        return 403
    return 200


def validar_revision(data):
    if not isinstance(data, dict):
        raise ValueError('Se requiere un objeto JSON.')
    estado = data.get('estado')
    nota = data.get('observaciones', '')
    version = data.get('version')
    if not isinstance(estado, str) or estado not in ESTADOS:
        raise ValueError('Estado inválido.')
    if not isinstance(nota, str) or len(nota) > 2000:
        raise ValueError('Observaciones: máximo 2000 caracteres.')
    if type(version) is not int or version < 0:
        raise ValueError('Versión de revisión inválida.')
    nota = nota.strip()
    if estado in ('correcciones', 'pendiente') and not nota:
        raise ValueError('Escribe el motivo de las correcciones o reapertura.')
    return estado, nota, version
