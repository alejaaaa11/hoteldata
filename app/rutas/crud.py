"""
crud.py - Genera los endpoints CRUD de una tabla (R2).

crear_crud() recibe la descripción de una tabla y devuelve un Blueprint con:
    GET    /api/<recurso>          -> 200 lista (acepta filtros ?columna=valor)
    GET    /api/<recurso>/<id>     -> 200 registro | 404
    POST   /api/<recurso>          -> 201 registro creado | 400 | 409
    PUT    /api/<recurso>/<id>     -> 200 registro actualizado | 400 | 404 | 409
    DELETE /api/<recurso>/<id>     -> 204 sin contenido | 404 | 409

Los nombres de tabla y columnas salen de la configuración escrita en el
código (entidades.py), nunca de lo que envía el usuario: de lo que llega en
la petición solo se usan las columnas que están en la lista permitida, y los
VALORES siempre van como parámetros %s.
"""
from flask import Blueprint, jsonify, request

from db import consultar, consultar_uno
from errores import ErrorApi


def leer_json():
    """Lee el cuerpo JSON de la petición o responde 400 si no es válido."""
    datos = request.get_json(silent=True)
    if not isinstance(datos, dict):
        raise ErrorApi(400, "El cuerpo de la peticion debe ser un objeto JSON")
    # Un texto vacío en un campo opcional se guarda como NULL.
    return {clave: (None if valor == "" else valor) for clave, valor in datos.items()}


def crear_crud(recurso, tabla, id_columna, columnas, obligatorias, filtros=(), orden=None):
    """
    recurso      : nombre en la URL (/api/<recurso>)
    tabla        : tabla de PostgreSQL
    id_columna   : llave primaria
    columnas     : columnas que el usuario puede enviar en POST y PUT
    obligatorias : columnas que deben venir en el POST
    filtros      : columnas por las que se puede filtrar el GET de la lista
    """
    bp = Blueprint(recurso, __name__, url_prefix=f"/api/{recurso}")
    orden = orden or id_columna

    @bp.get("")
    def listar():
        # Filtros opcionales: /api/empleados?id_area=3
        condiciones, valores = [], []
        for columna in filtros:
            if request.args.get(columna) not in (None, ""):
                condiciones.append(f"{columna} = %s")
                valores.append(request.args[columna])
        where = f"WHERE {' AND '.join(condiciones)}" if condiciones else ""
        filas = consultar(f"SELECT * FROM {tabla} {where} ORDER BY {orden}", valores)
        return jsonify(filas), 200

    @bp.get("/<int:id_registro>")
    def obtener(id_registro):
        fila = consultar_uno(f"SELECT * FROM {tabla} WHERE {id_columna} = %s", [id_registro])
        if fila is None:
            raise ErrorApi(404, f"No existe el registro {id_registro} en {recurso}")
        return jsonify(fila), 200

    @bp.post("")
    def crear():
        datos = leer_json()
        faltantes = [c for c in obligatorias if datos.get(c) is None]
        if faltantes:
            raise ErrorApi(400, "Faltan campos obligatorios: " + ", ".join(faltantes))

        campos = [c for c in columnas if c in datos]
        marcadores = ", ".join(["%s"] * len(campos))
        sql = (f"INSERT INTO {tabla} ({', '.join(campos)}) "
               f"VALUES ({marcadores}) RETURNING *")
        fila = consultar_uno(sql, [datos[c] for c in campos])
        return jsonify(fila), 201

    @bp.put("/<int:id_registro>")
    def actualizar(id_registro):
        datos = leer_json()
        campos = [c for c in columnas if c in datos]
        if not campos:
            raise ErrorApi(400, "No se envio ningun campo para actualizar")
        for c in obligatorias:
            if c in datos and datos[c] is None:
                raise ErrorApi(400, f"El campo {c} no puede quedar vacio")

        asignaciones = ", ".join(f"{c} = %s" for c in campos)
        sql = f"UPDATE {tabla} SET {asignaciones} WHERE {id_columna} = %s RETURNING *"
        fila = consultar_uno(sql, [datos[c] for c in campos] + [id_registro])
        if fila is None:
            raise ErrorApi(404, f"No existe el registro {id_registro} en {recurso}")
        return jsonify(fila), 200

    @bp.delete("/<int:id_registro>")
    def eliminar(id_registro):
        # Si otras tablas dependen del registro, la FK lanza 23503 -> 409.
        fila = consultar_uno(f"DELETE FROM {tabla} WHERE {id_columna} = %s RETURNING {id_columna}",
                             [id_registro])
        if fila is None:
            raise ErrorApi(404, f"No existe el registro {id_registro} en {recurso}")
        return "", 204

    return bp
