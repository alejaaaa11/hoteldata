-- =====================================================================
-- 05_pruebas.sql  |  HotelData - pruebas desde pgAdmin (opcional)
-- Ejecutar sentencia por sentencia DESPUÉS de 01 a 04. Las marcadas con
-- "DEBE FALLAR" deben mostrar el error indicado.
-- Las mismas operaciones se pueden hacer desde la API y la interfaz.
-- =====================================================================

-- ############ Restricciones (R1) ############

-- [CHECK RN-04] DEBE FALLAR: precio negativo
INSERT INTO habitaciones(numero,tipo,capacidad,precio_noche) VALUES ('999','individual',1,-50000);

-- [UNIQUE] DEBE FALLAR: la habitación 101 ya existe
INSERT INTO habitaciones(numero,tipo,capacidad,precio_noche) VALUES ('101','doble',2,250000);

-- [EXCLUDE RN-07] DEBE FALLAR: la habitación 1 ya tiene la reserva 1 en esas fechas
INSERT INTO reservas(id_cliente,id_habitacion,fecha_entrada,fecha_salida,precio_noche_aplicado,valor_base)
VALUES (2,1,CURRENT_DATE,CURRENT_DATE+2,185000,370000);


-- ############ CASO DE USO PRINCIPAL: reserva grupal (R8) ############

-- Antes: cuántas reservas hay
SELECT COUNT(*) AS reservas_antes FROM reservas;

-- Éxito: el cliente 1 reserva las habitaciones 5 y 6 (301 y 302) por 3 noches
CALL pr_crear_reserva_grupal(1, ARRAY[5,6], CURRENT_DATE+100, CURRENT_DATE+103);
SELECT id_reserva, habitacion, fecha_entrada, fecha_salida, estado, valor_base
FROM vw_reservas_detalle WHERE fecha_entrada = CURRENT_DATE+100 ORDER BY id_reserva;

-- DEBE FALLAR A MITAD DE CAMINO: pide 3, 4 y 5. La 3 y la 4 se insertan,
-- pero la 5 ya quedó reservada en esas fechas -> ROLLBACK de todo.
SELECT COUNT(*) AS reservas_antes_del_fallo FROM reservas;
CALL pr_crear_reserva_grupal(2, ARRAY[3,4,5], CURRENT_DATE+101, CURRENT_DATE+104);
SELECT COUNT(*) AS reservas_despues_del_fallo FROM reservas;   -- el mismo número
SELECT * FROM reservas WHERE id_habitacion IN (3,4) AND fecha_entrada = CURRENT_DATE+101; -- 0 filas

-- DEBE FALLAR: habitación en mantenimiento (402 = id 10)
CALL pr_crear_reserva_grupal(1, ARRAY[10], CURRENT_DATE+5, CURRENT_DATE+7);

-- DEBE FALLAR: habitaciones repetidas
CALL pr_crear_reserva_grupal(1, ARRAY[7,7], CURRENT_DATE+5, CURRENT_DATE+7);


-- ############ RF-06 cancelar (+ trigger AFTER RN-10) ############

-- Éxito: cancelar la reserva de la habitación 5 creada arriba
DO $$
DECLARE v BIGINT;
BEGIN
  SELECT id_reserva INTO v FROM reservas WHERE id_habitacion = 5 AND fecha_entrada = CURRENT_DATE+100;
  CALL pr_cancelar_reserva(v);
END $$;
SELECT * FROM historial_estado_reserva ORDER BY id_historial DESC LIMIT 1;

-- DEBE FALLAR: la reserva 1 ingresa hoy (menos de 48 horas)
CALL pr_cancelar_reserva(1);


-- ############ RF-07 check-in / check-out (+ triggers RN-09 y RN-10) ############

CALL pr_cambiar_estadia(1,'check-in');
SELECT r.estado, h.numero, h.estado AS estado_habitacion
FROM reservas r JOIN habitaciones h USING (id_habitacion) WHERE r.id_reserva = 1;

-- DEBE FALLAR: segundo check-in
CALL pr_cambiar_estadia(1,'check-in');


-- ############ RF-08 consumo (+ trigger BEFORE RN-08) ############

CALL pr_registrar_consumo(1,1,2);

-- DEBE FALLAR (procedimiento): la reserva 14 es futura
CALL pr_registrar_consumo(14,1,1);

-- DEBE FALLAR (trigger BEFORE trg_validar_consumo): INSERT directo
INSERT INTO consumos(id_reserva,id_servicio,cantidad,costo_unitario) VALUES (14,1,1,120000);


-- ############ Trigger BEFORE trg_validar_habitacion (RN-13) ############

-- DEBE FALLAR: la habitación 102 (id 2) tiene un huésped alojado
UPDATE habitaciones SET estado = 'mantenimiento' WHERE id_habitacion = 2;

-- DEBE FALLAR: no se puede marcar ocupada a mano una habitación sin reserva en curso
UPDATE habitaciones SET estado = 'ocupada' WHERE id_habitacion = 9;

-- Éxito: la 402 (id 10) sale de mantenimiento
UPDATE habitaciones SET estado = 'disponible' WHERE id_habitacion = 10;


-- ############ Trigger AFTER trg_historial_precio (RF-16) ############

UPDATE habitaciones SET precio_noche = 300000 WHERE id_habitacion = 2;
SELECT * FROM historial_precios_habitacion WHERE id_habitacion = 2;


-- ############ Check-out: cierra el ciclo de la reserva 1 ############

CALL pr_cambiar_estadia(1,'check-out');
SELECT * FROM historial_estado_reserva WHERE id_reserva = 1 ORDER BY id_historial;


-- ############ Función de reporte RF-11 y vistas ############

SELECT * FROM fn_ocupacion_por_tipo(CURRENT_DATE - 30, CURRENT_DATE);
SELECT * FROM vw_servicios_mas_consumidos ORDER BY ingresos DESC;
SELECT * FROM vw_ingresos_mensuales ORDER BY mes;


-- ############ Concurrencia (dos pestañas de Query Tool) ############
-- Pestaña A:  BEGIN;
--             CALL pr_crear_reserva(3,2,CURRENT_DATE+400,CURRENT_DATE+403);
-- Pestaña B:  CALL pr_crear_reserva(4,2,CURRENT_DATE+401,CURRENT_DATE+404);  -- queda esperando
-- Pestaña A:  COMMIT;
-- Pestaña B termina con: "La habitacion 102 ya tiene una reserva en el periodo solicitado"
