"""
reportes.py - Panel del analista y consultas de historial (R5, R6).

    GET /api/reportes/resumen                    indicadores del panel (subconsultas escalares)
    GET /api/reportes/ocupacion?inicio=&fin=     función fn_ocupacion_por_tipo (RF-11)
    GET /api/reportes/ingresos                   vista vw_ingresos_mensuales (RF-12)
    GET /api/reportes/servicios                  vista vw_servicios_mas_consumidos (RF-13)
    GET /api/reportes/reservas-sobre-promedio    SUBCONSULTA en WHERE (P-07)
    GET /api/reportes/empleados-sin-servicios    SUBCONSULTA NOT EXISTS (P-08)
    GET /api/reportes/habitaciones-sin-reservas  SUBCONSULTA NOT EXISTS (P-03)
    GET /api/clientes/<id>/historial             reservas y consumos de un cliente (RF-10)
    GET /api/habitaciones/<id>/historial-precios auditoría de tarifas (RF-16, trigger)
"""
from datetime import date, timedelta

from flask import Blueprint, jsonify, request

from db import consultar, consultar_uno
from errores import ErrorApi

bp = Blueprint("reportes", __name__)


@bp.get("/api/reportes/resumen")
def resumen():
    # Una sola consulta con SUBCONSULTAS ESCALARES en el SELECT: cada
    # paréntesis calcula un indicador distinto del panel principal.
    fila = consultar_uno("""
        SELECT (SELECT COUNT(*) FROM habitaciones)                                AS habitaciones,
               (SELECT COUNT(*) FROM habitaciones WHERE estado = 'ocupada')       AS ocupadas,
               (SELECT COUNT(*) FROM habitaciones WHERE estado = 'disponible')    AS disponibles,
               (SELECT COUNT(*) FROM habitaciones WHERE estado = 'mantenimiento') AS mantenimiento,
               (SELECT COUNT(*) FROM reservas WHERE estado = 'en curso')          AS huespedes_alojados,
               (SELECT COUNT(*) FROM reservas
                 WHERE estado = 'confirmada' AND fecha_entrada = CURRENT_DATE)    AS llegadas_hoy,
               (SELECT COUNT(*) FROM reservas WHERE estado IN ('pendiente','confirmada')
                   AND fecha_entrada >= CURRENT_DATE)                             AS reservas_futuras,
               (SELECT COUNT(*) FROM clientes)                                    AS clientes,
               (SELECT COALESCE(SUM(ingresos_totales), 0) FROM vw_ingresos_mensuales
                 WHERE mes = date_trunc('month', CURRENT_DATE)::date)             AS ingresos_mes
    """)
    return jsonify(fila), 200


@bp.get("/api/reportes/ocupacion")
def ocupacion():
    # Por defecto: los últimos 30 días.
    fin = request.args.get("fin") or date.today().isoformat()
    inicio = request.args.get("inicio") or (date.today() - timedelta(days=30)).isoformat()
    filas = consultar("SELECT * FROM fn_ocupacion_por_tipo(%s::date, %s::date)", [inicio, fin])
    return jsonify({"inicio": inicio, "fin": fin, "tipos": filas}), 200


@bp.get("/api/reportes/ingresos")
def ingresos():
    return jsonify(consultar("SELECT * FROM vw_ingresos_mensuales ORDER BY mes")), 200


@bp.get("/api/reportes/servicios")
def servicios_mas_consumidos():
    return jsonify(consultar(
        "SELECT * FROM vw_servicios_mas_consumidos ORDER BY ingresos DESC, servicio")), 200


@bp.get("/api/reportes/reservas-sobre-promedio")
def reservas_sobre_promedio():
    # P-07. SUBCONSULTA en el WHERE: se calcula una vez el promedio del
    # valor base de todas las reservas no canceladas y se comparan contra él.
    filas = consultar("""
        SELECT v.id_reserva, v.cliente, v.habitacion, v.tipo_habitacion,
               v.fecha_entrada, v.noches, v.estado, v.valor_base,
               (SELECT ROUND(AVG(valor_base), 2) FROM reservas
                 WHERE estado <> 'cancelada') AS promedio
          FROM vw_reservas_detalle v
         WHERE v.estado <> 'cancelada'
           AND v.valor_base > (SELECT AVG(valor_base) FROM reservas WHERE estado <> 'cancelada')
         ORDER BY v.valor_base DESC""")
    return jsonify(filas), 200


@bp.get("/api/reportes/empleados-sin-servicios")
def empleados_sin_servicios():
    # P-08. SUBCONSULTA correlacionada con NOT EXISTS: empleados que no
    # tienen ningún servicio asignado para prestar.
    filas = consultar("""
        SELECT e.id_empleado, e.nombres || ' ' || e.apellidos AS empleado, e.cargo, a.nombre AS area
          FROM empleados e
          JOIN areas a ON a.id_area = e.id_area
         WHERE NOT EXISTS (SELECT 1 FROM servicios s WHERE s.id_empleado = e.id_empleado)
         ORDER BY empleado""")
    return jsonify(filas), 200


@bp.get("/api/reportes/habitaciones-sin-reservas")
def habitaciones_sin_reservas():
    # P-03. SUBCONSULTA correlacionada con NOT EXISTS: habitaciones que
    # nunca han tenido una reserva.
    filas = consultar("""
        SELECT h.*
          FROM habitaciones h
         WHERE NOT EXISTS (SELECT 1 FROM reservas r WHERE r.id_habitacion = h.id_habitacion)
         ORDER BY h.numero""")
    return jsonify(filas), 200


@bp.get("/api/clientes/<int:id_cliente>/historial")
def historial_cliente(id_cliente):
    # RF-10: reservas (desde la vista) y consumos de un cliente.
    cliente = consultar_uno("SELECT * FROM clientes WHERE id_cliente = %s", [id_cliente])
    if cliente is None:
        raise ErrorApi(404, f"El cliente {id_cliente} no existe")
    reservas = consultar("""SELECT * FROM vw_reservas_detalle
                             WHERE id_cliente = %s ORDER BY fecha_entrada DESC""", [id_cliente])
    consumos = consultar("""
        SELECT c.*, s.nombre AS servicio, h.numero AS habitacion
          FROM consumos c
          JOIN servicios s    ON s.id_servicio = c.id_servicio
          JOIN reservas r     ON r.id_reserva  = c.id_reserva
          JOIN habitaciones h ON h.id_habitacion = r.id_habitacion
         WHERE r.id_cliente = %s
         ORDER BY c.fecha_consumo DESC""", [id_cliente])
    telefonos = consultar("SELECT * FROM telefonos_cliente WHERE id_cliente = %s ORDER BY id_telefono",
                          [id_cliente])
    return jsonify({"cliente": cliente, "telefonos": telefonos,
                    "reservas": reservas, "consumos": consumos}), 200


@bp.get("/api/habitaciones/<int:id_habitacion>/historial-precios")
def historial_precios(id_habitacion):
    # RF-16: cambios de tarifa que registra el trigger trg_historial_precio.
    if consultar_uno("SELECT 1 FROM habitaciones WHERE id_habitacion = %s", [id_habitacion]) is None:
        raise ErrorApi(404, f"La habitacion {id_habitacion} no existe")
    filas = consultar("""SELECT * FROM historial_precios_habitacion
                          WHERE id_habitacion = %s ORDER BY fecha_cambio DESC""", [id_habitacion])
    return jsonify(filas), 200
