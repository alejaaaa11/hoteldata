"""
consumos.py - Consumo de servicios durante una reserva (RF-08, R3, R4).

    GET  /api/consumos?id_reserva=..   lista de consumos (con el nombre del servicio)
    POST /api/consumos                 CALL pr_registrar_consumo

Al insertar el consumo se dispara el trigger BEFORE trg_validar_consumo
(RN-08), que vuelve a comprobar que la reserva esté en curso.
"""
from flask import Blueprint, jsonify, request

from db import consultar, consultar_uno, ejecutar
from errores import ErrorApi
from rutas.crud import leer_json

bp = Blueprint("consumos", __name__)


@bp.get("/api/consumos")
def listar_consumos():
    valores = []
    where = ""
    if request.args.get("id_reserva"):
        where = "WHERE c.id_reserva = %s"
        valores.append(request.args["id_reserva"])
    filas = consultar(f"""
        SELECT c.*, s.nombre AS servicio, h.numero AS habitacion,
               cl.nombres || ' ' || cl.apellidos AS cliente
          FROM consumos c
          JOIN servicios s     ON s.id_servicio   = c.id_servicio
          JOIN reservas r      ON r.id_reserva    = c.id_reserva
          JOIN habitaciones h  ON h.id_habitacion = r.id_habitacion
          JOIN clientes cl     ON cl.id_cliente   = r.id_cliente
          {where}
         ORDER BY c.fecha_consumo DESC, c.id_consumo DESC""", valores)
    return jsonify(filas), 200


@bp.post("/api/consumos")
def registrar_consumo():
    datos = leer_json()
    faltantes = [c for c in ("id_reserva", "id_servicio") if datos.get(c) is None]
    if faltantes:
        raise ErrorApi(400, "Faltan campos obligatorios: " + ", ".join(faltantes))

    ejecutar("CALL pr_registrar_consumo(%s, %s, %s)",
             [datos["id_reserva"], datos["id_servicio"], datos.get("cantidad", 1)])

    # El consumo recién creado es el último de esa reserva.
    fila = consultar_uno("""SELECT c.*, s.nombre AS servicio
                              FROM consumos c JOIN servicios s USING (id_servicio)
                             WHERE c.id_reserva = %s
                             ORDER BY c.id_consumo DESC LIMIT 1""", [datos["id_reserva"]])
    return jsonify(fila), 201
