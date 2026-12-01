-- =====================================================================
-- 04_vistas_indices.sql  |  HotelData
-- Vistas que simplifican consultas con JOIN (usadas por la API) e
-- índices sobre las columnas que más se consultan.
-- Se ejecuta después de 03_procedimientos_triggers.sql.
-- =====================================================================


-- =====================================================================
-- VISTA: vw_reservas_detalle                     (R6, RF-10, interfaz)
-- Une reservas con clientes y habitaciones, y suma los consumos de cada
-- reserva. La usa GET /api/reservas para la tabla principal de la
-- interfaz, así la API no repite el JOIN en cada consulta.
-- =====================================================================
CREATE OR REPLACE VIEW vw_reservas_detalle AS
SELECT r.id_reserva,
       r.id_cliente,
       c.nombres || ' ' || c.apellidos             AS cliente,
       c.numero_documento                          AS documento_cliente,
       r.id_habitacion,
       h.numero                                    AS habitacion,
       h.tipo                                      AS tipo_habitacion,
       r.fecha_entrada,
       r.fecha_salida,
       (r.fecha_salida - r.fecha_entrada)          AS noches,
       r.estado,
       r.precio_noche_aplicado,
       r.valor_base,
       COALESCE(cs.total_consumos, 0)              AS total_consumos,
       r.valor_base + COALESCE(cs.total_consumos, 0) AS total_a_pagar,
       r.fecha_creacion
  FROM reservas r
  JOIN clientes c     ON c.id_cliente    = r.id_cliente
  JOIN habitaciones h ON h.id_habitacion = r.id_habitacion
  -- Subconsulta en el FROM: total de consumos por reserva.
  LEFT JOIN (SELECT id_reserva, SUM(total) AS total_consumos
               FROM consumos
              GROUP BY id_reserva) cs
         ON cs.id_reserva = r.id_reserva;


-- =====================================================================
-- VISTA: vw_servicios_mas_consumidos              (RF-13, P-04)
-- Por cada servicio: veces consumido, unidades, ingresos y el empleado y
-- área que lo prestan. La usa GET /api/reportes/servicios.
-- =====================================================================
CREATE OR REPLACE VIEW vw_servicios_mas_consumidos AS
SELECT s.id_servicio,
       s.nombre                                AS servicio,
       a.nombre                                AS area,
       e.nombres || ' ' || e.apellidos         AS empleado,
       COUNT(co.id_consumo)                    AS veces_consumido,
       COALESCE(SUM(co.cantidad), 0)           AS unidades,
       COALESCE(SUM(co.total), 0)              AS ingresos
  FROM servicios s
  JOIN empleados e      ON e.id_empleado = s.id_empleado
  JOIN areas a          ON a.id_area     = e.id_area
  LEFT JOIN consumos co ON co.id_servicio = s.id_servicio
 GROUP BY s.id_servicio, s.nombre, a.nombre, e.nombres, e.apellidos;


-- =====================================================================
-- VISTA: vw_ingresos_mensuales                    (RF-12, P-05)
-- Ingresos por mes: valor de las reservas no canceladas (por mes de
-- entrada) y valor de los consumos (por mes del consumo).
-- La usa GET /api/reportes/ingresos y el panel principal.
-- =====================================================================
CREATE OR REPLACE VIEW vw_ingresos_mensuales AS
SELECT m.mes,
       COALESCE(rv.ingresos_reservas, 0)                              AS ingresos_reservas,
       COALESCE(cv.ingresos_servicios, 0)                             AS ingresos_servicios,
       COALESCE(rv.ingresos_reservas, 0) + COALESCE(cv.ingresos_servicios, 0) AS ingresos_totales
  -- Subconsulta m: todos los meses que tienen reservas o consumos.
  FROM (SELECT date_trunc('month', fecha_entrada)::date AS mes FROM reservas WHERE estado <> 'cancelada'
        UNION
        SELECT date_trunc('month', fecha_consumo)::date FROM consumos) m
  LEFT JOIN (SELECT date_trunc('month', fecha_entrada)::date AS mes, SUM(valor_base) AS ingresos_reservas
               FROM reservas WHERE estado <> 'cancelada'
              GROUP BY 1) rv ON rv.mes = m.mes
  LEFT JOIN (SELECT date_trunc('month', fecha_consumo)::date AS mes, SUM(total) AS ingresos_servicios
               FROM consumos
              GROUP BY 1) cv ON cv.mes = m.mes;


-- =====================================================================
-- ÍNDICES                                                          (R7)
-- =====================================================================

-- idx_reservas_cliente: el historial de un cliente (RF-10) filtra
-- reservas por id_cliente, y la vista vw_reservas_detalle hace JOIN por
-- esa columna. PostgreSQL no crea índices sobre las llaves foráneas
-- automáticamente, solo sobre las primarias.
CREATE INDEX IF NOT EXISTS idx_reservas_cliente ON reservas(id_cliente);

-- idx_reservas_fechas: la búsqueda de disponibilidad (RF-09) y los
-- reportes por período (RF-11, RF-12) filtran por fecha de entrada y de
-- salida. Ayuda a cumplir RNF-04 (disponibilidad en menos de 2 s).
CREATE INDEX IF NOT EXISTS idx_reservas_fechas ON reservas(fecha_entrada, fecha_salida);

-- idx_consumos_reserva: la vista vw_reservas_detalle suma los consumos
-- de cada reserva y la pantalla de consumos los lista por reserva.
CREATE INDEX IF NOT EXISTS idx_consumos_reserva ON consumos(id_reserva);

-- idx_historial_reserva: el historial de estados (RF-15) se consulta
-- siempre filtrando por la reserva.
CREATE INDEX IF NOT EXISTS idx_historial_reserva ON historial_estado_reserva(id_reserva);
