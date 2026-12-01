"""
reservas.py - Reservas: caso de uso principal y procedimientos (R3, R6, R8).

    GET  /api/reservas                    lista desde la VISTA vw_reservas_detalle (R6)
    GET  /api/reservas/<id>               detalle de una reserva
    POST /api/reservas                    CASO DE USO PRINCIPAL: CALL pr_crear_reserva_grupal (R8)
    PUT  /api/reservas/<id>/cancelar      CALL pr_cancelar_reserva
    PUT  /api/reservas/<id>/check-in      CALL pr_cambiar_estadia(.., 'check-in')
    PUT  /api/reservas/<id>/check-out     CALL pr_cambiar_estadia(.., 'check-out')
    GET  /api/reservas/<id>/historial     auditoría que llena el trigger trg_auditar_estado
    GET  /api/disponibilidad              habitaciones libres en un rango (SUBCONSULTA, R5)

Las reservas no tienen DELETE: una reserva se cancela, no se borra, para
conservar la trazabilidad.
"""
from flask import Blueprint, jsonify, request

from db import consultar, consultar_uno, ejecutar
from errores import ErrorApi
from rutas.crud import leer_json

bp = Blueprint("reservas", __name__)


def reserva_o_404(id_reserva):
    """Busca la reserva en la vista; si no existe responde 404."""
    fila = consultar_uno("SELECT * FROM vw_reservas_detalle WHERE id_reserva = %s", [id_reserva])
    if fila is None:
        raise ErrorApi(404, f"La reserva {id_reserva} no existe")
    return fila


@bp.get("/api/reservas")
def listar_reservas():
    # La vista ya trae el JOIN con clientes y habitaciones y el total de
    # consumos; aquí solo se agregan los filtros opcionales.
    condiciones, valores = [], []
    if request.args.get("estado"):
        condiciones.append("estado = %s")
        valores.append(request.args["estado"])
    if request.args.get("id_cliente"):
        condiciones.append("id_cliente = %s")
        valores.append(request.args["id_cliente"])
    if request.args.get("buscar"):
        condiciones.append("(cliente ILIKE %s OR habitacion ILIKE %s OR documento_cliente ILIKE %s)")
        patron = f"%{request.args['buscar']}%"
        valores += [patron, patron, patron]
    where = f"WHERE {' AND '.join(condiciones)}" if condiciones else ""
    filas = consultar(f"SELECT * FROM vw_reservas_detalle {where} ORDER BY id_reserva DESC", valores)
    return jsonify(filas), 200


@bp.get("/api/reservas/<int:id_reserva>")
def obtener_reserva(id_reserva):
    return jsonify(reserva_o_404(id_reserva)), 200


@bp.post("/api/reservas")
def crear_reserva():
    """
    CASO DE USO PRINCIPAL (RF-05): reserva una o varias habitaciones para un
    cliente en las mismas fechas, como UNA SOLA TRANSACCIÓN.

    Cuerpo: {"id_cliente": 1, "habitaciones": [3, 4], "fecha_entrada": "2026-12-20",
             "fecha_salida": "2026-12-23"}

    Se ejecuta con un único CALL. En autocommit, el CALL es una transacción:
    si una de las habitaciones falla (ocupada, en mantenimiento...), el
    procedimiento lanza RAISE EXCEPTION y PostgreSQL deshace también las
    reservas que ya había insertado. Respuestas: 201 creada, 400 error de
    negocio (con el mensaje del RAISE), 409 violación de restricción.
    """
    datos = leer_json()
    faltantes = [c for c in ("id_cliente", "habitaciones", "fecha_entrada", "fecha_salida")
                 if datos.get(c) is None]
    if faltantes:
        raise ErrorApi(400, "Faltan campos obligatorios: " + ", ".join(faltantes))

    habitaciones = datos["habitaciones"]
    if not isinstance(habitaciones, list) or not habitaciones:
        raise ErrorApi(400, "Debe seleccionar al menos una habitacion")
    try:
        habitaciones = [int(h) for h in habitaciones]
        id_cliente = int(datos["id_cliente"])
    except (TypeError, ValueError):
        raise ErrorApi(400, "El cliente y las habitaciones deben ser numeros")

    # La transacción completa ocurre aquí: un solo CALL.
    ejecutar("CALL pr_crear_reserva_grupal(%s, %s::bigint[], %s, %s)",
             [id_cliente, habitaciones, datos["fecha_entrada"], datos["fecha_salida"]])

    # Si llegamos aquí, el CALL terminó con COMMIT: se consultan las reservas creadas.
    creadas = consultar(
        """SELECT * FROM vw_reservas_detalle
            WHERE id_cliente = %s AND fecha_entrada = %s AND fecha_salida = %s
              AND id_habitacion = ANY(%s::bigint[]) AND estado = 'confirmada'
            ORDER BY id_reserva""",
        [id_cliente, datos["fecha_entrada"], datos["fecha_salida"], habitaciones])
    return jsonify({"mensaje": f"Se crearon {len(creadas)} reserva(s)", "reservas": creadas}), 201


@bp.put("/api/reservas/<int:id_reserva>/cancelar")
def cancelar_reserva(id_reserva):
    reserva_o_404(id_reserva)
    ejecutar("CALL pr_cancelar_reserva(%s)", [id_reserva])   # dispara trg_auditar_estado
    return jsonify(reserva_o_404(id_reserva)), 200


@bp.put("/api/reservas/<int:id_reserva>/check-in")
def check_in(id_reserva):
    reserva_o_404(id_reserva)
    ejecutar("CALL pr_cambiar_estadia(%s, 'check-in')", [id_reserva])   # trigger -> habitación ocupada
    return jsonify(reserva_o_404(id_reserva)), 200


@bp.put("/api/reservas/<int:id_reserva>/check-out")
def check_out(id_reserva):
    reserva_o_404(id_reserva)
    ejecutar("CALL pr_cambiar_estadia(%s, 'check-out')", [id_reserva])  # trigger -> habitación disponible
    return jsonify(reserva_o_404(id_reserva)), 200


@bp.get("/api/reservas/<int:id_reserva>/historial")
def historial_reserva(id_reserva):
    reserva_o_404(id_reserva)
    filas = consultar("""SELECT * FROM historial_estado_reserva
                          WHERE id_reserva = %s ORDER BY fecha_cambio, id_historial""", [id_reserva])
    return jsonify(filas), 200


@bp.get("/api/disponibilidad")
def disponibilidad():
    """
    RF-09: habitaciones disponibles entre dos fechas (y de un tipo, opcional).
    SUBCONSULTA (R5): NOT EXISTS descarta las habitaciones que tienen alguna
    reserva no cancelada cuyas fechas se cruzan con las pedidas.
    """
    entrada, salida = request.args.get("entrada"), request.args.get("salida")
    if not entrada or not salida:
        raise ErrorApi(400, "Indique las fechas de entrada y salida")

    sql = """
        SELECT h.*
          FROM habitaciones h
         WHERE h.estado <> 'mantenimiento'
           AND (%s IS NULL OR h.tipo = %s)
           -- Subconsulta correlacionada: ¿hay una reserva activa que se cruce?
           AND NOT EXISTS (SELECT 1
                             FROM reservas r
                            WHERE r.id_habitacion = h.id_habitacion
                              AND r.estado <> 'cancelada'
                              AND daterange(r.fecha_entrada, r.fecha_salida, '[)')
                                  && daterange(%s::date, %s::date, '[)'))
         ORDER BY h.numero"""
    tipo = request.args.get("tipo") or None
    return jsonify(consultar(sql, [tipo, tipo, entrada, salida])), 200
