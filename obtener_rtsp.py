
"""
Obtiene la información de una cámara IP mediante ONVIF
y consulta la URL de su flujo RTSP.
"""

import os
from onvif import ONVIFClient

# Configuración de la cámara Steren CCTV-219.
# Se utilizan variables de entorno para no guardar contraseñas en el código.

HOST = os.getenv("CAMERA_HOST", "172.20.10.4")
PORT = int(os.getenv("CAMERA_ONVIF_PORT", "8000"))
USERNAME = os.getenv("CAMERA_USER", "admin")
PASSWORD = os.getenv("12345")

def obtener_rtsp():
    """Conecta con la cámara y obtiene su dirección de video."""

    if not all([HOST, USERNAME, PASSWORD]):
        raise ValueError("Faltan datos de conexión de la cámara.")

    # Inicializa el cliente ONVIF.
    cliente = ONVIFClient(HOST, PORT, USERNAME, PASSWORD)

    # Consulta información del dispositivo.
    dispositivo = cliente.devicemgmt()
    informacion = dispositivo.GetDeviceInformation()

    print("===== INFORMACIÓN DE LA CÁMARA =====")
    print(informacion)

    # Accede al servicio multimedia.
    media = cliente.media()

    # Obtiene los perfiles de video disponibles.
    perfiles = media.GetProfiles()

    if not perfiles:
        raise RuntimeError("La cámara no tiene perfiles de video.")

    # Selecciona el primer perfil disponible.
    perfil = perfiles[0]

    print("\n===== PERFIL SELECCIONADO =====")
    print(f"Nombre: {perfil.Name}")
    print(f"Token: {perfil.token}")

    # Solicita la dirección RTSP del perfil.
    stream = media.GetStreamUri(
        ProfileToken=perfil.token,
        StreamSetup={
            "Stream": "RTP-Unicast",
            "Transport": {
                "Protocol": "RTSP"
            }
        }
    )

    # Obtiene la URI devuelta por ONVIF.
    rtsp_url = getattr(stream, "Uri", None)

    if not rtsp_url and isinstance(stream, dict):
        rtsp_url = stream.get("Uri")

    if not rtsp_url:
        raise RuntimeError("ONVIF no devolvió una URL RTSP.")

    print("\n===== URL RTSP =====")
    print(rtsp_url)

    return rtsp_url


if __name__ == "__main__":
    obtener_rtsp()
