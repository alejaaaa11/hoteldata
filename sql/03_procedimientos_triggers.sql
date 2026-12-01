-- =====================================================================
-- 03_procedimientos_triggers.sql  |  HotelData
-- Lógica de negocio dentro de la base de datos:
--   * 5 procedimientos almacenados (casos de uso RF-05 a RF-08)
--   * 1 función de reporte (RF-11)
--   * 5 triggers (2 BEFORE que rechazan operaciones, 3 AFTER con efecto
--     en otra tabla)
-- Se ejecuta después de 01_create.sql y 02_datos.sql.
--
-- Los errores de negocio se lanzan con RAISE EXCEPTION (SQLSTATE P0001).
-- La API los convierte en HTTP 400 y muestra el mensaje tal cual.
-- =====================================================================


-- =====================================================================
-- PROCEDIMIENTO: pr_crear_reserva                         (RF-05)
-- Crea UNA reserva confirmada para un cliente y una habitación.
-- Se ejecuta con CALL desde pr_crear_reserva_grupal (caso de uso
-- principal) o directamente desde pgAdmin.
-- Valida fechas, cliente, habitación y disponibilidad, y calcula el
-- valor base como precio por noche x número de noches (RN-11).
-- =====================================================================
CREATE OR REPLACE PROCEDURE pr_crear_reserva(p_cliente BIGINT, p_habitacion BIGINT,
                                             p_entrada DATE, p_salida DATE)
LANGUAGE plpgsql AS $$
DECLARE
  v_precio NUMERIC(12,2);   -- precio por noche vigente de la habitación
  v_estado VARCHAR(20);     -- estado operativo de la habitación
  v_numero VARCHAR(10);     -- número visible de la habitación (para los mensajes)
BEGIN
  -- Bloque 1: validar las fechas (RN-03) y que no sean del pasado.
  IF p_entrada IS NULL OR p_salida IS NULL OR p_salida <= p_entrada THEN
    RAISE EXCEPTION 'La fecha de salida debe ser posterior a la de entrada';
  END IF;
  IF p_entrada < CURRENT_DATE THEN
    RAISE EXCEPTION 'No se permiten reservas con fecha de entrada anterior a hoy';
  END IF;

  -- Bloque 2: el cliente debe existir (RN-02). Se valida aquí para dar
  -- un mensaje claro en lugar del error técnico de la llave foránea.
  PERFORM 1 FROM clientes WHERE id_cliente = p_cliente;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El cliente % no existe', p_cliente;
  END IF;

  -- Bloque 3: leer y BLOQUEAR la habitación (FOR UPDATE). Si otra sesión
  -- está reservando la misma habitación, esta espera hasta su COMMIT o
  -- ROLLBACK. Así se evita la sobreventa (dos reservas cruzadas).
  SELECT precio_noche, estado, numero INTO v_precio, v_estado, v_numero
    FROM habitaciones
   WHERE id_habitacion = p_habitacion
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La habitacion % no existe', p_habitacion;
  END IF;
  IF v_estado = 'mantenimiento' THEN
    RAISE EXCEPTION 'La habitacion % esta en mantenimiento', v_numero;
  END IF;

  -- Bloque 4: subconsulta EXISTS que busca reservas activas cuyas fechas
  -- se crucen con las pedidas (RN-07). Como ya tenemos el bloqueo, esta
  -- lectura ve las reservas que otra sesión acabe de confirmar.
  IF EXISTS (SELECT 1
               FROM reservas
              WHERE id_habitacion = p_habitacion
                AND estado <> 'cancelada'
                AND daterange(fecha_entrada, fecha_salida, '[)')
                    && daterange(p_entrada, p_salida, '[)')) THEN
    RAISE EXCEPTION 'La habitacion % ya tiene una reserva en el periodo solicitado', v_numero;
  END IF;

  -- Bloque 5: insertar la reserva confirmada con el precio vigente y el
  -- valor base calculado (RN-11). El motor revalida CHECK, FK y EXCLUDE.
  INSERT INTO reservas(id_cliente, id_habitacion, fecha_entrada, fecha_salida,
                       estado, precio_noche_aplicado, valor_base)
  VALUES (p_cliente, p_habitacion, p_entrada, p_salida,
          'confirmada', v_precio, v_precio * (p_salida - p_entrada));
END; $$;


-- =====================================================================
-- PROCEDIMIENTO: pr_crear_reserva_grupal     (RF-05, CASO DE USO PRINCIPAL)
-- Reserva VARIAS habitaciones para el mismo cliente y las mismas fechas
-- (familias, grupos, empresas) como UNA SOLA TRANSACCIÓN: o se crean
-- todas las reservas o no queda ninguna.
-- Lo llama la API en POST /api/reservas con un único CALL; el CALL en
-- modo autocommit es una transacción completa.
-- Ejemplo: si se piden las habitaciones 3, 5 y 2, y la 5 está ocupada,
-- la reserva de la 3 (ya insertada) se deshace con el ROLLBACK.
-- =====================================================================
CREATE OR REPLACE PROCEDURE pr_crear_reserva_grupal(p_cliente BIGINT, p_habitaciones BIGINT[],
                                                    p_entrada DATE, p_salida DATE)
LANGUAGE plpgsql AS $$
DECLARE
  v_habitacion BIGINT;   -- habitación que se está reservando en cada vuelta
BEGIN
  -- Bloque 1: debe venir al menos una habitación.
  IF p_habitaciones IS NULL OR cardinality(p_habitaciones) = 0 THEN
    RAISE EXCEPTION 'Debe seleccionar al menos una habitacion';
  END IF;

  -- Bloque 2: no se permite repetir una habitación en la misma solicitud.
  IF cardinality(p_habitaciones) <> (SELECT COUNT(DISTINCT h) FROM unnest(p_habitaciones) AS h) THEN
    RAISE EXCEPTION 'La solicitud tiene habitaciones repetidas';
  END IF;

  -- Bloque 3: reservar cada habitación EN ORDEN ASCENDENTE de id. Cada
  -- llamada bloquea su habitación con FOR UPDATE; tomar los bloqueos
  -- siempre en el mismo orden evita interbloqueos (deadlocks) entre dos
  -- reservas grupales que pidan habitaciones en común.
  -- Si cualquier habitación falla, la excepción revierte TODO lo anterior.
  FOR v_habitacion IN SELECT h FROM unnest(p_habitaciones) AS h ORDER BY h LOOP
    CALL pr_crear_reserva(p_cliente, v_habitacion, p_entrada, p_salida);
  END LOOP;
END; $$;


-- =====================================================================
-- PROCEDIMIENTO: pr_cancelar_reserva                      (RF-06)
-- Cancela una reserva pendiente o confirmada con al menos 48 horas de
-- anticipación al ingreso. La habitación queda libre para esas fechas
-- porque la restricción EXCLUDE ignora las reservas canceladas.
-- Al cambiar el estado se disparan trg_auditar_estado (RN-10) y
-- trg_estado_habitacion (RN-09). Lo llama PUT /api/reservas/<id>/cancelar.
-- =====================================================================
CREATE OR REPLACE PROCEDURE pr_cancelar_reserva(p_reserva BIGINT)
LANGUAGE plpgsql AS $$
DECLARE
  v_reserva reservas%ROWTYPE;
BEGIN
  -- Bloque 1: leer y bloquear la reserva para que nadie la modifique
  -- mientras se valida.
  SELECT * INTO v_reserva FROM reservas WHERE id_reserva = p_reserva FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reserva % no existe', p_reserva;
  END IF;

  -- Bloque 2: solo se cancelan reservas que aún no han empezado.
  IF v_reserva.estado NOT IN ('pendiente','confirmada') THEN
    RAISE EXCEPTION 'La reserva % no se puede cancelar porque esta %', p_reserva, v_reserva.estado;
  END IF;

  -- Bloque 3: plazo máximo de cancelación (48 horas antes del ingreso).
  IF v_reserva.fecha_entrada::timestamp < LOCALTIMESTAMP + INTERVAL '48 hours' THEN
    RAISE EXCEPTION 'La reserva % debe cancelarse al menos 48 horas antes del ingreso', p_reserva;
  END IF;

  -- Bloque 4: cambiar el estado (dispara los triggers AFTER).
  UPDATE reservas SET estado = 'cancelada' WHERE id_reserva = p_reserva;
END; $$;


-- =====================================================================
-- PROCEDIMIENTO: pr_cambiar_estadia                       (RF-07)
-- Registra el check-in ('check-in') o el check-out ('check-out') de una
-- reserva. El estado de la habitación lo actualiza el trigger
-- trg_estado_habitacion (RN-09) y la auditoría trg_auditar_estado (RN-10).
-- Lo llaman PUT /api/reservas/<id>/check-in y /check-out.
-- =====================================================================
CREATE OR REPLACE PROCEDURE pr_cambiar_estadia(p_reserva BIGINT, p_operacion TEXT)
LANGUAGE plpgsql AS $$
DECLARE
  v reservas%ROWTYPE;
BEGIN
  -- Bloque 1: leer y bloquear la reserva.
  SELECT * INTO v FROM reservas WHERE id_reserva = p_reserva FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reserva % no existe', p_reserva;
  END IF;

  IF p_operacion = 'check-in' THEN
    -- Bloque 2: check-in solo de reservas confirmadas y dentro de sus fechas.
    IF v.estado <> 'confirmada' THEN
      RAISE EXCEPTION 'Check-in no permitido: estado actual %', v.estado;
    END IF;
    IF CURRENT_DATE < v.fecha_entrada OR CURRENT_DATE >= v.fecha_salida THEN
      RAISE EXCEPTION 'Check-in fuera del periodo de la reserva %', p_reserva;
    END IF;
    UPDATE reservas SET estado = 'en curso' WHERE id_reserva = p_reserva;

  ELSIF p_operacion = 'check-out' THEN
    -- Bloque 3: check-out solo de reservas en curso.
    IF v.estado <> 'en curso' THEN
      RAISE EXCEPTION 'Check-out no permitido: estado actual %', v.estado;
    END IF;
    UPDATE reservas SET estado = 'finalizada' WHERE id_reserva = p_reserva;

  ELSE
    RAISE EXCEPTION 'Operacion invalida: usar check-in o check-out';
  END IF;
END; $$;


-- =====================================================================
-- PROCEDIMIENTO: pr_registrar_consumo                     (RF-08)
-- Registra el consumo de un servicio durante una reserva en curso y
-- copia el costo vigente del servicio en costo_unitario (precio
-- histórico). Lo llama POST /api/consumos.
-- =====================================================================
CREATE OR REPLACE PROCEDURE pr_registrar_consumo(p_reserva BIGINT, p_servicio BIGINT,
                                                 p_cantidad INTEGER)
LANGUAGE plpgsql AS $$
DECLARE
  v_estado  TEXT;
  v_entrada DATE;
  v_salida  DATE;
  v_costo   NUMERIC(12,2);
BEGIN
  -- Bloque 1: la cantidad debe ser positiva.
  IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
    RAISE EXCEPTION 'La cantidad debe ser positiva';
  END IF;

  -- Bloque 2: la reserva debe existir y estar en curso hoy (RN-08).
  SELECT estado, fecha_entrada, fecha_salida INTO v_estado, v_entrada, v_salida
    FROM reservas WHERE id_reserva = p_reserva FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reserva % no existe', p_reserva;
  END IF;
  IF v_estado <> 'en curso' OR CURRENT_DATE < v_entrada OR CURRENT_DATE >= v_salida THEN
    RAISE EXCEPTION 'La reserva % no esta habilitada para consumir servicios', p_reserva;
  END IF;

  -- Bloque 3: el servicio debe existir y estar activo; se toma su costo.
  SELECT costo INTO v_costo FROM servicios WHERE id_servicio = p_servicio AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El servicio % no existe o esta inactivo', p_servicio;
  END IF;

  -- Bloque 4: insertar el consumo (el trigger BEFORE trg_validar_consumo
  -- vuelve a validar RN-08 como segunda línea de defensa).
  INSERT INTO consumos(id_reserva, id_servicio, cantidad, costo_unitario)
  VALUES (p_reserva, p_servicio, p_cantidad, v_costo);
END; $$;


-- =====================================================================
-- FUNCIÓN: fn_ocupacion_por_tipo(inicio, fin)              (RF-11)
-- Reporte de ocupación por tipo de habitación en un período:
-- porcentaje = noches ocupadas / noches disponibles x 100.
-- Se ejecuta desde GET /api/reportes/ocupacion?inicio=...&fin=...
-- Usa dos subconsultas en el FROM (tablas derivadas).
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_ocupacion_por_tipo(p_inicio DATE, p_fin DATE)
RETURNS TABLE (tipo VARCHAR, habitaciones BIGINT, noches_ocupadas BIGINT,
               noches_disponibles BIGINT, porcentaje_ocupacion NUMERIC)
LANGUAGE plpgsql AS $$
BEGIN
  -- Bloque 1: validar el período.
  IF p_inicio IS NULL OR p_fin IS NULL OR p_fin <= p_inicio THEN
    RAISE EXCEPTION 'El fin del periodo debe ser posterior al inicio';
  END IF;

  -- Bloque 2: armar el reporte.
  RETURN QUERY
  SELECT t.tipo,
         t.cantidad,
         COALESCE(o.noches, 0)::BIGINT,
         (t.cantidad * (p_fin - p_inicio))::BIGINT,
         ROUND(100.0 * COALESCE(o.noches, 0) / (t.cantidad * (p_fin - p_inicio)), 1)
    -- Subconsulta t: cuántas habitaciones hay de cada tipo.
    FROM (SELECT h.tipo, COUNT(*) AS cantidad
            FROM habitaciones h
           GROUP BY h.tipo) AS t
    -- Subconsulta o: noches ocupadas por tipo. Para cada reserva no
    -- cancelada que toca el período, cuenta solo las noches que caen
    -- dentro de él (intersección de rangos con LEAST y GREATEST).
    LEFT JOIN (SELECT h.tipo,
                      SUM(LEAST(r.fecha_salida, p_fin) - GREATEST(r.fecha_entrada, p_inicio)) AS noches
                 FROM reservas r
                 JOIN habitaciones h ON h.id_habitacion = r.id_habitacion
                WHERE r.estado <> 'cancelada'
                  AND r.fecha_entrada < p_fin
                  AND r.fecha_salida  > p_inicio
                GROUP BY h.tipo) AS o
           ON o.tipo = t.tipo
   ORDER BY t.tipo;
END; $$;


-- =====================================================================
-- TRIGGER: trg_validar_consumo           (RN-08, BEFORE INSERT/UPDATE)
-- Se dispara ANTES de insertar o modificar una fila de consumos.
-- Rechaza el consumo si la reserva no está en curso o si la fecha del
-- consumo queda fuera de la estadía. Protege incluso los INSERT directos
-- que no pasan por pr_registrar_consumo.
-- Es trigger y no CHECK porque necesita consultar otra tabla (reservas).
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_validar_consumo() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_estado TEXT; v_ini DATE; v_fin DATE;
BEGIN
  -- Leer la reserva del consumo que se quiere guardar.
  SELECT estado, fecha_entrada, fecha_salida INTO v_estado, v_ini, v_fin
    FROM reservas WHERE id_reserva = NEW.id_reserva FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La reserva % no existe', NEW.id_reserva;
  END IF;

  -- Rechazar si la reserva no está en curso o la fecha está fuera de rango.
  IF v_estado <> 'en curso'
     OR NEW.fecha_consumo::date < v_ini
     OR NEW.fecha_consumo::date >= v_fin THEN
    RAISE EXCEPTION 'La reserva % no esta vigente o en curso para el consumo', NEW.id_reserva;
  END IF;

  RETURN NEW;   -- BEFORE: devolver NEW deja continuar la operación
END; $$;

DROP TRIGGER IF EXISTS trg_validar_consumo ON consumos;
CREATE TRIGGER trg_validar_consumo
BEFORE INSERT OR UPDATE OF id_reserva, fecha_consumo ON consumos
FOR EACH ROW EXECUTE FUNCTION fn_validar_consumo();


-- =====================================================================
-- TRIGGER: trg_validar_habitacion        (RN-13, BEFORE UPDATE)
-- Se dispara ANTES de cambiar el estado de una habitación, por ejemplo
-- desde PUT /api/habitaciones/<id> en la interfaz de administración.
-- Mantiene el estado coherente con las reservas:
--   * no se puede marcar 'ocupada' si no hay una reserva en curso;
--   * no se puede marcar 'disponible' ni 'mantenimiento' si hay un
--     huésped alojado (reserva en curso).
-- El check-in y el check-out pasan sin problema porque, cuando el
-- trigger AFTER trg_estado_habitacion cambia la habitación, la reserva
-- ya tiene su estado nuevo.
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_validar_habitacion() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  v_hay_huesped BOOLEAN;
BEGIN
  -- Subconsulta EXISTS: ¿hay una reserva en curso en esta habitación?
  v_hay_huesped := EXISTS (SELECT 1 FROM reservas
                            WHERE id_habitacion = NEW.id_habitacion
                              AND estado = 'en curso');

  IF NEW.estado = 'ocupada' AND NOT v_hay_huesped THEN
    RAISE EXCEPTION 'La habitacion % no puede marcarse ocupada: no tiene una reserva en curso (use el check-in)',
                    NEW.numero;
  END IF;

  IF NEW.estado IN ('disponible','mantenimiento') AND v_hay_huesped THEN
    RAISE EXCEPTION 'La habitacion % tiene un huesped alojado: registre el check-out antes de cambiarla a %',
                    NEW.numero, NEW.estado;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_validar_habitacion ON habitaciones;
CREATE TRIGGER trg_validar_habitacion
BEFORE UPDATE OF estado ON habitaciones
FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado)
EXECUTE FUNCTION fn_validar_habitacion();


-- =====================================================================
-- TRIGGER: trg_estado_habitacion         (RN-09, AFTER UPDATE OF estado)
-- Se dispara DESPUÉS de cambiar el estado de una reserva.
-- Efecto en otra tabla (habitaciones):
--   * check-in  (-> 'en curso')                 : habitación 'ocupada'
--   * check-out o cancelación desde 'en curso'  : habitación 'disponible'
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_estado_habitacion() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado = 'en curso' THEN
    UPDATE habitaciones SET estado = 'ocupada' WHERE id_habitacion = NEW.id_habitacion;
  ELSIF OLD.estado = 'en curso' AND NEW.estado IN ('finalizada','cancelada') THEN
    UPDATE habitaciones SET estado = 'disponible' WHERE id_habitacion = NEW.id_habitacion;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_estado_habitacion ON reservas;
CREATE TRIGGER trg_estado_habitacion
AFTER UPDATE OF estado ON reservas
FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado)
EXECUTE FUNCTION fn_estado_habitacion();


-- =====================================================================
-- TRIGGER: trg_auditar_estado            (RN-10, AFTER UPDATE OF estado)
-- Se dispara DESPUÉS de cada cambio de estado de una reserva.
-- Efecto en otra tabla: inserta en historial_estado_reserva el estado
-- anterior, el nuevo, la fecha y el usuario de la base (RF-15, RNF-06).
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_auditar_estado() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO historial_estado_reserva(id_reserva, estado_anterior, estado_nuevo)
  VALUES (NEW.id_reserva, OLD.estado, NEW.estado);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_auditar_estado ON reservas;
CREATE TRIGGER trg_auditar_estado
AFTER UPDATE OF estado ON reservas
FOR EACH ROW WHEN (OLD.estado IS DISTINCT FROM NEW.estado)
EXECUTE FUNCTION fn_auditar_estado();


-- =====================================================================
-- TRIGGER: trg_historial_precio          (RF-16, AFTER UPDATE OF precio_noche)
-- Se dispara DESPUÉS de cambiar la tarifa de una habitación, por
-- ejemplo desde PUT /api/habitaciones/<id>.
-- Efecto en otra tabla: guarda el precio anterior y el nuevo en
-- historial_precios_habitacion. Las reservas ya hechas no cambian,
-- porque guardan su propio precio_noche_aplicado.
-- =====================================================================
CREATE OR REPLACE FUNCTION fn_historial_precio() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO historial_precios_habitacion(id_habitacion, precio_anterior, precio_nuevo)
  VALUES (NEW.id_habitacion, OLD.precio_noche, NEW.precio_noche);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_historial_precio ON habitaciones;
CREATE TRIGGER trg_historial_precio
AFTER UPDATE OF precio_noche ON habitaciones
FOR EACH ROW WHEN (OLD.precio_noche IS DISTINCT FROM NEW.precio_noche)
EXECUTE FUNCTION fn_historial_precio();
