-- =====================================================================
-- 02_datos.sql  |  HotelData - datos de prueba
-- Se ejecuta después de 01_create.sql y ANTES de 03 (los triggers aún no
-- existen, por eso el historial y los estados se cargan a mano y de forma
-- coherente).
-- Las fechas de las reservas son RELATIVAS a CURRENT_DATE: los datos y las
-- pruebas siguen siendo válidos sin importar el día en que se ejecute.
-- Respetan RN-08 (consumos solo en reservas en curso o finalizadas) y
-- RN-09 (habitaciones ocupadas = reservas en curso).
-- =====================================================================

INSERT INTO areas(nombre,descripcion) VALUES
('Recepción','Atención al huésped, check-in y check-out'),
('Administración','Gestión administrativa y financiera del hotel'),
('Bienestar','Spa, masajes y zona húmeda'),
('Gastronomía','Restaurante y servicio a la habitación'),
('Mantenimiento','Mantenimiento de habitaciones e instalaciones'),
('Eventos','Salones de reuniones y eventos corporativos');

INSERT INTO clientes(tipo_documento,numero_documento,nombres,apellidos,email,direccion) VALUES
('CC','1023456789','Laura','Gómez','laura.gomez@example.com','Calle 80 # 15-20'),
('CC','1012987654','Carlos','Rojas','carlos.rojas@example.com','Carrera 7 # 45-10'),
('CE','E2345678','Sofía','Martínez','sofia.martinez@example.com','Calle 116 # 20-35'),
('CC','1002345678','Andrés','Pérez','andres.perez@example.com','Carrera 30 # 26-40'),
('PA','P3487652','Camila','Torres','camila.torres@example.com','Calle 63 # 13-72'),
('CC','1056123478','Daniel','Suárez','daniel.suarez@example.com','Avenida 68 # 74-12');

INSERT INTO telefonos_cliente(id_cliente,telefono) VALUES
(1,'3114567890'),
(1,'6015551234'),
(2,'3124567890'),
(3,'3134567890'),
(3,'3209876543'),
(4,'3144567890'),
(5,'3154567890'),
(6,'3164567890');

INSERT INTO empleados(id_area,nombres,apellidos,cargo,documento) VALUES
(1,'Mariana','Cruz','Recepcionista','1032456781'),
(2,'Julián','Castro','Administrador','1018765432'),
(3,'Paula','López','Terapeuta','1045678123'),
(4,'Felipe','Mora','Mesero','1076543219'),
(5,'Óscar','Vega','Técnico de mantenimiento','80456123'),
(6,'Valentina','Ruiz','Coordinadora de eventos','1098234567');

INSERT INTO habitaciones(numero,tipo,capacidad,precio_noche) VALUES
('101','individual',1,185000),
('102','doble',2,280000),
('201','suite',2,490000),
('202','familiar',4,410000),
('301','doble',2,300000),
('302','individual',1,195000),
('303','suite',3,550000),
('304','familiar',5,450000);

INSERT INTO servicios(id_empleado,nombre,detalle,costo) VALUES
(3,'Masaje relajante','Sesión de 60 minutos',120000),
(4,'Desayuno a la habitación','Menú completo',38000),
(4,'Cena especial','Menú de tres tiempos',85000),
(6,'Salón de reuniones','Uso por dos horas',160000),
(3,'Circuito de spa','Acceso a zona húmeda',95000),
(4,'Servicio de lavandería','Lavado de ropa por pieza',18000);

-- ---------------------------------------------------------------------
-- 24 reservas. ini/fin = dias de desplazamiento respecto a hoy.
-- ord fija el orden de insercion, asi los id_reserva quedan 1..24.
--   1       confirmada con check-in habilitado hoy (la usa 04_pruebas.sql)
--   2, 13   en curso (huespedes alojados actualmente)
--   3..12   finalizadas (estancias pasadas)
--   14..18  confirmadas a futuro
--   19..22  pendientes
--   23, 24  canceladas (la 23 coincide en fechas con la 14: el EXCLUDE
--           ignora las canceladas, RN-07)
-- ---------------------------------------------------------------------
INSERT INTO reservas(id_cliente,id_habitacion,fecha_entrada,fecha_salida,estado,precio_noche_aplicado,valor_base)
SELECT v.cli, h.id_habitacion, CURRENT_DATE + v.ini, CURRENT_DATE + v.fin, v.est,
       h.precio_noche, h.precio_noche * (v.fin - v.ini)
FROM (VALUES
 ( 1, 1,'101',  -1,   3,'confirmada'),
 ( 2, 2,'102',  -2,   2,'en curso'),
 ( 3, 3,'201', -40, -36,'finalizada'),
 ( 4, 4,'202', -35, -32,'finalizada'),
 ( 5, 5,'301', -30, -27,'finalizada'),
 ( 6, 6,'302', -28, -25,'finalizada'),
 ( 7, 1,'303', -20, -17,'finalizada'),
 ( 8, 2,'304', -15, -12,'finalizada'),
 ( 9, 3,'101', -45, -41,'finalizada'),
 (10, 4,'102', -30, -26,'finalizada'),
 (11, 5,'201', -10,  -7,'finalizada'),
 (12, 6,'202',  -9,  -5,'finalizada'),
 (13, 3,'303',  -1,   2,'en curso'),
 (14, 4,'201',  10,  14,'confirmada'),
 (15, 5,'202',  20,  23,'confirmada'),
 (16, 6,'301',  15,  19,'confirmada'),
 (17, 1,'302',  30,  33,'confirmada'),
 (18, 2,'101',  45,  49,'confirmada'),
 (19, 3,'102',  12,  15,'pendiente'),
 (20, 4,'304',  25,  28,'pendiente'),
 (21, 5,'303',  18,  22,'pendiente'),
 (22, 6,'301',  40,  44,'pendiente'),
 (23, 1,'201',  10,  13,'cancelada'),
 (24, 2,'304',  60,  63,'cancelada')
) AS v(ord,cli,num,ini,fin,est)
JOIN habitaciones h ON h.numero = v.num
ORDER BY v.ord;

-- Habitaciones con reserva en curso quedan ocupadas (RN-09, ya que los
-- triggers aun no existen al cargar los datos).
UPDATE habitaciones SET estado='ocupada' WHERE numero IN ('102','303');

-- ---------------------------------------------------------------------
-- Consumos: solo sobre reservas en curso o finalizadas, dentro del periodo
-- de la estancia (RN-08). El costo unitario se copia del servicio.
-- dia = dias despues de la fecha de entrada.
-- ---------------------------------------------------------------------
INSERT INTO consumos(id_reserva,id_servicio,fecha_consumo,cantidad,costo_unitario)
SELECT c.id_reserva, c.id_servicio,
       (r.fecha_entrada + c.dia)::timestamp + INTERVAL '12 hours 30 minutes',
       c.cantidad, s.costo
FROM (VALUES
 ( 2,2,0,2),( 2,1,1,1),
 (13,3,0,2),
 ( 3,1,1,1),( 3,3,2,2),
 ( 4,5,0,2),
 ( 5,2,1,3),
 ( 6,6,0,4),( 6,5,1,1),
 ( 7,3,1,2),
 ( 8,2,0,2),( 8,1,2,1),
 ( 9,6,1,5),
 (10,4,0,1),
 (11,5,1,2),
 (12,3,2,2),(12,2,1,3)
) AS c(id_reserva,id_servicio,dia,cantidad)
JOIN reservas r ON r.id_reserva = c.id_reserva
JOIN servicios s ON s.id_servicio = c.id_servicio;

-- ---------------------------------------------------------------------
-- Historial coherente con el estado actual de cada reserva.
-- ---------------------------------------------------------------------
-- pendiente -> confirmada (toda reserva que ya paso de pendiente)
INSERT INTO historial_estado_reserva(id_reserva,estado_anterior,estado_nuevo,fecha_cambio)
SELECT id_reserva,'pendiente','confirmada',
       LEAST(fecha_entrada - 10, CURRENT_DATE - 2)::timestamp + INTERVAL '10 hours'
FROM reservas WHERE estado IN ('confirmada','en curso','finalizada','cancelada');

-- confirmada -> en curso (check-in)
INSERT INTO historial_estado_reserva(id_reserva,estado_anterior,estado_nuevo,fecha_cambio)
SELECT id_reserva,'confirmada','en curso', fecha_entrada::timestamp + INTERVAL '14 hours'
FROM reservas WHERE estado IN ('en curso','finalizada');

-- en curso -> finalizada (check-out)
INSERT INTO historial_estado_reserva(id_reserva,estado_anterior,estado_nuevo,fecha_cambio)
SELECT id_reserva,'en curso','finalizada', fecha_salida::timestamp + INTERVAL '11 hours'
FROM reservas WHERE estado = 'finalizada';

-- confirmada -> cancelada
INSERT INTO historial_estado_reserva(id_reserva,estado_anterior,estado_nuevo,fecha_cambio)
SELECT id_reserva,'confirmada','cancelada', (CURRENT_DATE - 1)::timestamp + INTERVAL '9 hours'
FROM reservas WHERE estado = 'cancelada';

-- ---------------------------------------------------------------------
-- Habitaciones adicionales (entrega final):
--   401: nunca ha tenido reservas (reporte "habitaciones sin reservas").
--   402: en mantenimiento (sirve para probar los errores de
--        pr_crear_reserva y del trigger trg_validar_habitacion).
-- ---------------------------------------------------------------------
INSERT INTO habitaciones(numero,tipo,capacidad,precio_noche,estado) VALUES
('401','suite',2,620000,'disponible'),
('402','doble',2,290000,'mantenimiento');

-- ---------------------------------------------------------------------
-- Historial de precios (tabla 10). Cambios de tarifa anteriores a la
-- creación del trigger trg_historial_precio, cargados a mano.
-- ---------------------------------------------------------------------
INSERT INTO historial_precios_habitacion(id_habitacion,precio_anterior,precio_nuevo,fecha_cambio)
SELECT id_habitacion, v.ant, v.nue, (CURRENT_DATE - v.dias)::timestamp + INTERVAL '8 hours'
FROM (VALUES
 ('101',170000,185000,90),
 ('201',450000,470000,120),
 ('201',470000,490000,60),
 ('303',520000,550000,75)
) AS v(num,ant,nue,dias)
JOIN habitaciones h ON h.numero = v.num;
