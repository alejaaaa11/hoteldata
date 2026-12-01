"""
errores.py - Traduce los errores a respuestas HTTP con un JSON claro.

Formato de toda respuesta de error:
    {"error": "mensaje para el usuario", "codigo": "P0001", "detalle": "..."}

Reglas (enunciado R2 y R8):
    * RAISE EXCEPTION de un procedimiento o trigger (SQLSTATE P0001)
      -> 400 Bad Request, con el mensaje del RAISE tal cual.
    * Violación de una restricción (SQLSTATE clase 23: UNIQUE, FK, CHECK,
      NOT NULL, EXCLUDE) -> 409 Conflict.
    * Dato con formato inválido (clase 22: fecha mal escrita, texto en un
      campo numérico...) -> 400.
    * Registro inexistente -> 404 (lo lanzan las rutas con ErrorApi).
"""
import psycopg2
from flask import jsonify, request
from werkzeug.exceptions import HTTPException


class ErrorApi(Exception):
    """Error controlado que lanzan las rutas: lleva su código HTTP."""

    def __init__(self, estado, mensaje):
        super().__init__(mensaje)
        self.estado = estado
        self.mensaje = mensaje


def respuesta_error(estado, mensaje, codigo=None, detalle=None):
    cuerpo = {"error": mensaje}
    if codigo:
        cuerpo["codigo"] = codigo
    if detalle:
        cuerpo["detalle"] = detalle
    return jsonify(cuerpo), estado


def mensaje_restriccion(error):
    """Mensaje entendible para cada tipo de violación de restricción (clase 23)."""
    codigo = error.pgcode
    restriccion = error.diag.constraint_name or ""
    if codigo == "23505":
        return f"Ya existe un registro con ese valor ({restriccion})"
    if codigo == "23503":
        if request.method == "DELETE":
            return "No se puede eliminar: hay otros registros que dependen de este"
        return "Se hace referencia a un registro que no existe"
    if codigo == "23514":
        return f"Un valor no cumple la regla del sistema ({restriccion})"
    if codigo == "23502":
        return f"Falta el campo obligatorio {error.diag.column_name or ''}".strip()
    if codigo == "23P01":
        return "La habitacion ya tiene una reserva que se cruza con esas fechas"
    return "La operacion viola una restriccion de la base de datos"


def registrar_manejadores(app):
    """Conecta los manejadores de error a la aplicación Flask."""

    @app.errorhandler(ErrorApi)
    def manejar_error_api(error):
        return respuesta_error(error.estado, error.mensaje)

    @app.errorhandler(psycopg2.Error)
    def manejar_error_bd(error):
        # Sin conexión con la base de datos (servidor apagado, clave mala...)
        if isinstance(error, psycopg2.OperationalError) and error.pgcode is None:
            return respuesta_error(503, "No se pudo conectar a la base de datos", detalle=str(error).strip())

        codigo = error.pgcode or ""
        mensaje_bd = error.diag.message_primary or str(error).strip()
        detalle = error.diag.message_detail

        if codigo == "P0001":                     # RAISE EXCEPTION (negocio)
            return respuesta_error(400, mensaje_bd, codigo)
        if codigo.startswith("23"):               # restricciones
            return respuesta_error(409, mensaje_restriccion(error), codigo, detalle or mensaje_bd)
        if codigo.startswith("22"):               # dato inválido
            return respuesta_error(400, f"Dato invalido: {mensaje_bd}", codigo)
        if codigo in ("40P01", "40001", "55P03"):  # interbloqueo / bloqueo
            return respuesta_error(409, "La operacion choco con otra simultanea, intente de nuevo", codigo)
        return respuesta_error(500, "Error en la base de datos", codigo, mensaje_bd)

    @app.errorhandler(HTTPException)
    def manejar_http(error):
        # 404 de una URL que no existe, 405 de un método no permitido, etc.
        mensajes = {404: "La ruta solicitada no existe",
                    405: "Metodo HTTP no permitido para esta ruta"}
        return respuesta_error(error.code, mensajes.get(error.code, error.description))
