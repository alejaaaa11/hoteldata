# HotelData · Sistema de gestión de reservas hoteleras

Proyecto final de **Bases de Datos Avanzadas** · Grupo 020-82 · Universidad Distrital · 2026-3

HotelData centraliza la operación de un hotel: clientes, habitaciones, reservas, check-in y check-out, consumo de servicios y reportes de ocupación e ingresos. Lo usan los **recepcionistas** (reservas, estadías y consumos), el **administrador del hotel** (habitaciones, servicios, empleados y áreas) y el **analista de datos** (panel de reportes). Las reglas críticas viven en PostgreSQL: procedimientos almacenados, triggers, una restricción de exclusión que impide reservas cruzadas y transacciones que evitan dejar operaciones a medias.

📄 **Documentación completa:** [docs/Documentacion_HotelData.pdf](docs/Documentacion_HotelData.pdf)

**Tecnologías:** PostgreSQL 15+ · Python 3.10+ · Flask · psycopg2 · HTML, CSS y JavaScript (sin frameworks).

---

## Requerimientos funcionales implementados

| # | Funcionalidad | Dónde está |
|---|---|---|
| RF-01 | Registrar clientes con uno o más teléfonos | CRUD `/api/clientes`, `/api/telefonos` |
| RF-02 | Registrar empleados y asignarlos a un área | CRUD `/api/empleados`, `/api/areas` |
| RF-03 | Registrar y modificar habitaciones (tipo, precio, estado) | CRUD `/api/habitaciones` + trigger `trg_validar_habitacion` |
| RF-04 | Registrar servicios con su costo y el empleado que los presta | CRUD `/api/servicios` |
| **RF-05** | **Crear una reserva de una o varias habitaciones en una sola transacción (caso de uso principal)** | `POST /api/reservas` → `CALL pr_crear_reserva_grupal` |
| RF-06 | Cancelar una reserva con 48 horas de anticipación | `PUT /api/reservas/<id>/cancelar` → `pr_cancelar_reserva` |
| RF-07 | Check-in y check-out, actualizando la habitación | `PUT /api/reservas/<id>/check-in` y `/check-out` → `pr_cambiar_estadia` + trigger `trg_estado_habitacion` |
| RF-08 | Registrar consumos de servicios durante la estadía | `POST /api/consumos` → `pr_registrar_consumo` + trigger `trg_validar_consumo` |
| RF-09 | Consultar habitaciones disponibles en un rango de fechas | `GET /api/disponibilidad` (subconsulta `NOT EXISTS`) |
| RF-10 | Historial de reservas y consumos de un cliente | `GET /api/clientes/<id>/historial` |
| RF-11 | Reporte de ocupación por tipo de habitación en un período | `GET /api/reportes/ocupacion` → función `fn_ocupacion_por_tipo` |
| RF-12 | Reporte de ingresos por reservas y servicios por mes | `GET /api/reportes/ingresos` → vista `vw_ingresos_mensuales` |
| RF-13 | Servicios más consumidos y sus ingresos | `GET /api/reportes/servicios` → vista `vw_servicios_mas_consumidos` |
| RF-14 | Panel de indicadores para el analista | Pantalla *Panel* y *Reportes* de la interfaz |
| RF-15 | Historial de cambios de estado de una reserva | `GET /api/reservas/<id>/historial` (trigger `trg_auditar_estado`) |
| RF-16 | Historial de cambios de precio de una habitación | `GET /api/habitaciones/<id>/historial-precios` (trigger `trg_historial_precio`) |

### Cómo se cumplen los requerimientos técnicos

| Req. | Implementación |
|---|---|
| R1 · 10 tablas | `areas`, `empleados`, `clientes`, `telefonos_cliente`, `habitaciones`, `servicios`, `reservas`, `consumos`, `historial_estado_reserva`, `historial_precios_habitacion`. Usan FK, `CHECK`, `UNIQUE`, `NOT NULL` y `EXCLUDE USING gist`. |
| R2 · CRUD | 6 entidades con GET, POST, PUT y DELETE: 200, 201, 204, 400, 404 y 409. |
| R3 · Procedimientos | `pr_crear_reserva`, `pr_crear_reserva_grupal`, `pr_cancelar_reserva`, `pr_cambiar_estadia`, `pr_registrar_consumo`. Los 4 casos de uso se llaman desde la API, y el mensaje del `RAISE EXCEPTION` llega a la interfaz. |
| R4 · Triggers | BEFORE: `trg_validar_consumo`, `trg_validar_habitacion`. AFTER: `trg_estado_habitacion`, `trg_auditar_estado`, `trg_historial_precio`. Todos se disparan desde la API. |
| R5 · Subconsultas | `/api/disponibilidad` (`NOT EXISTS`), `/api/reportes/reservas-sobre-promedio` (en el `WHERE`), `/api/reportes/empleados-sin-servicios`, `/api/reportes/habitaciones-sin-reservas`, `/api/reportes/resumen` (escalares en el `SELECT`). |
| R6 · Vistas | `vw_reservas_detalle` (`GET /api/reservas`), `vw_servicios_mas_consumidos`, `vw_ingresos_mensuales`. |
| R7 · Índices | `idx_reservas_cliente`, `idx_reservas_fechas`, `idx_consumos_reserva`, `idx_historial_reserva`, con su justificación en `sql/04_vistas_indices.sql`. |
| R8 · Transacción | `POST /api/reservas` ejecuta un solo `CALL pr_crear_reserva_grupal(...)`: o se crean todas las reservas o ninguna. Los errores de negocio responden 400 y las restricciones 409. |
| R9 · Interfaz | Aplicación web en `app/static`, que usa solo la API. Lista reservas, ejecuta el caso de uso principal y muestra en rojo el mensaje y el código que devuelve la API. |

---

## Instalación y configuración

### 1. Crear la base de datos

En pgAdmin (o en `psql`), cree una base vacía llamada `hoteldata`. Luego abra el Query Tool sobre ella y ejecute **en este orden** los scripts de la carpeta `sql/`:

| Orden | Script | Qué hace |
|---|---|---|
| 1 | `01_create.sql` | Crea las 10 tablas con sus restricciones (y las borra si ya existían) |
| 2 | `02_datos.sql` | Carga los datos de prueba, con fechas relativas al día de hoy |
| 3 | `03_procedimientos_triggers.sql` | Procedimientos, función de reporte y triggers |
| 4 | `04_vistas_indices.sql` | Vistas e índices |
| 5 | `05_pruebas.sql` | *(Opcional)* pruebas para ejecutar sentencia por sentencia |

Con `psql`:

```bash
createdb -U postgres hoteldata
psql -U postgres -d hoteldata -f sql/01_create.sql
psql -U postgres -d hoteldata -f sql/02_datos.sql
psql -U postgres -d hoteldata -f sql/03_procedimientos_triggers.sql
psql -U postgres -d hoteldata -f sql/04_vistas_indices.sql
```

> Las fechas de los datos son relativas a `CURRENT_DATE`. Antes de una demostración, vuelva a ejecutar los scripts 01 a 04 para que la reserva 1 quede lista para hacer check-in ese día.

### 2. Configurar la conexión

```bash
cp .env.example .env        # en Windows: copy .env.example .env
```

Edite `.env` con los datos de su PostgreSQL:

```
DB_HOST=localhost
DB_PORT=5432
DB_NAME=hoteldata
DB_USER=postgres
DB_PASSWORD=su_clave
```

### 3. Instalar dependencias y arrancar

```bash
python -m venv venv
# Windows:      venv\Scripts\activate
# Linux / Mac:  source venv/bin/activate
pip install -r requirements.txt
python app/app.py
```

La API y la interfaz quedan en **http://localhost:5000**.

### Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| Arriba a la derecha dice "Sin base de datos" (HTTP 503) | PostgreSQL está apagado o los datos de `.env` no coinciden con los de su servidor. |
| `UnicodeDecodeError` al conectar (Windows) | Casi siempre es la clave o el usuario incorrectos en `.env`: PostgreSQL responde el error en otra codificación. |
| `relation "vw_reservas_detalle" does not exist` | Falta ejecutar `04_vistas_indices.sql`. |
| El check-in de la reserva 1 dice "fuera del periodo" | Los datos se cargaron otro día: vuelva a ejecutar los scripts 01 a 04. |

---

## Diagrama entidad-relación

![Diagrama ER](docs/diagrama_er.png)

<details>
<summary>Ver el diagrama como Mermaid (GitHub lo dibuja)</summary>

```mermaid
erDiagram
    areas ||--o{ empleados : "tiene"
    empleados ||--o{ servicios : "presta"
    clientes ||--o{ telefonos_cliente : "tiene"
    clientes ||--o{ reservas : "hace"
    habitaciones ||--o{ reservas : "se reserva en"
    reservas ||--o{ consumos : "registra"
    servicios ||--o{ consumos : "se consume en"
    reservas ||--o{ historial_estado_reserva : "audita"
    habitaciones ||--o{ historial_precios_habitacion : "audita"

    areas {
        bigint id_area PK
        varchar nombre UK
        text descripcion
    }
    empleados {
        bigint id_empleado PK
        bigint id_area FK
        varchar nombres
        varchar apellidos
        varchar cargo
        varchar documento UK
        boolean activo
    }
    clientes {
        bigint id_cliente PK
        varchar tipo_documento "CHECK CC CE PA TI"
        varchar numero_documento UK
        varchar nombres
        varchar apellidos
        varchar email UK
        varchar direccion
        timestamptz fecha_registro
    }
    telefonos_cliente {
        bigint id_telefono PK
        bigint id_cliente FK
        varchar telefono "UK con id_cliente"
    }
    habitaciones {
        bigint id_habitacion PK
        varchar numero UK
        varchar tipo "CHECK"
        int capacidad "CHECK >= 1"
        numeric precio_noche "CHECK > 0"
        varchar estado "CHECK"
    }
    servicios {
        bigint id_servicio PK
        bigint id_empleado FK
        varchar nombre UK
        text detalle
        numeric costo "CHECK >= 0"
        boolean activo
    }
    reservas {
        bigint id_reserva PK
        bigint id_cliente FK
        bigint id_habitacion FK
        date fecha_entrada
        date fecha_salida "CHECK > entrada"
        timestamptz fecha_creacion
        varchar estado "CHECK 5 estados"
        numeric precio_noche_aplicado
        numeric valor_base "CHECK = precio x noches"
    }
    consumos {
        bigint id_consumo PK
        bigint id_reserva FK
        bigint id_servicio FK
        timestamptz fecha_consumo
        int cantidad "CHECK > 0"
        numeric costo_unitario
        numeric total "generada"
    }
    historial_estado_reserva {
        bigint id_historial PK
        bigint id_reserva FK
        varchar estado_anterior
        varchar estado_nuevo
        timestamptz fecha_cambio
        text usuario_bd
    }
    historial_precios_habitacion {
        bigint id_historial_precio PK
        bigint id_habitacion FK
        numeric precio_anterior
        numeric precio_nuevo
        timestamptz fecha_cambio
        text usuario_bd
    }
```
</details>

Cardinalidades: todas las relaciones son **1:N**. La relación **N:M** entre `reservas` y `servicios` se resuelve con la tabla `consumos`.

---

## Endpoints principales

Todas las respuestas son JSON. Un error tiene esta forma: `{"error": "mensaje", "codigo": "SQLSTATE", "detalle": "..."}`.

### CRUD (R2)

Mismos 5 endpoints para `areas`, `empleados`, `clientes`, `telefonos`, `habitaciones` y `servicios`:

| Método | URL | Descripción | Respuestas |
|---|---|---|---|
| GET | `/api/<recurso>` | Lista (acepta filtros, p. ej. `/api/empleados?id_area=3`) | 200 |
| GET | `/api/<recurso>/<id>` | Un registro | 200, 404 |
| POST | `/api/<recurso>` | Crea | 201, 400, 409 |
| PUT | `/api/<recurso>/<id>` | Actualiza los campos enviados | 200, 400, 404, 409 |
| DELETE | `/api/<recurso>/<id>` | Elimina | 204, 404, 409 |

### Reservas y operación

| Método | URL | Descripción |
|---|---|---|
| GET | `/api/reservas` | Lista desde la vista `vw_reservas_detalle` (`?estado=`, `?id_cliente=`, `?buscar=`) |
| GET | `/api/reservas/<id>` | Detalle de una reserva |
| **POST** | **`/api/reservas`** | **Caso de uso principal:** `{"id_cliente":1,"habitaciones":[3,4],"fecha_entrada":"2026-12-20","fecha_salida":"2026-12-23"}` → 201, 400, 409 |
| PUT | `/api/reservas/<id>/cancelar` | Cancela (`pr_cancelar_reserva`) |
| PUT | `/api/reservas/<id>/check-in` | Check-in (`pr_cambiar_estadia`) |
| PUT | `/api/reservas/<id>/check-out` | Check-out (`pr_cambiar_estadia`) |
| GET | `/api/reservas/<id>/historial` | Auditoría de estados |
| GET | `/api/disponibilidad?entrada=&salida=&tipo=` | Habitaciones libres (subconsulta) |
| GET | `/api/consumos?id_reserva=` | Consumos |
| POST | `/api/consumos` | Registra un consumo (`pr_registrar_consumo`) |

### Reportes

| Método | URL | Descripción |
|---|---|---|
| GET | `/api/reportes/resumen` | Indicadores del panel (subconsultas escalares) |
| GET | `/api/reportes/ocupacion?inicio=&fin=` | Ocupación por tipo (`fn_ocupacion_por_tipo`) |
| GET | `/api/reportes/ingresos` | Ingresos por mes (vista) |
| GET | `/api/reportes/servicios` | Servicios más consumidos (vista) |
| GET | `/api/reportes/reservas-sobre-promedio` | Reservas con valor mayor al promedio (subconsulta) |
| GET | `/api/reportes/empleados-sin-servicios` | Empleados sin servicios (`NOT EXISTS`) |
| GET | `/api/reportes/habitaciones-sin-reservas` | Habitaciones sin reservas (`NOT EXISTS`) |
| GET | `/api/clientes/<id>/historial` | Reservas, consumos y teléfonos de un cliente |
| GET | `/api/habitaciones/<id>/historial-precios` | Cambios de tarifa |

---

## Caso de uso principal: reserva en una sola transacción

`POST /api/reservas` reserva una o varias habitaciones para el mismo cliente y las mismas fechas. Toda la operación es **un único `CALL pr_crear_reserva_grupal(...)`**. Como la conexión trabaja en autocommit, ese `CALL` es una transacción completa:

1. Las habitaciones se procesan en orden ascendente de `id`.
2. Para cada una, `pr_crear_reserva` la bloquea con `SELECT ... FOR UPDATE`, verifica que no tenga reservas cruzadas e inserta la reserva.
3. Si cualquier habitación falla (ocupada en esas fechas, en mantenimiento, cliente inexistente…), el `RAISE EXCEPTION` revierte **también las reservas que ya se habían insertado**.

Tomar los bloqueos siempre en el mismo orden evita los interbloqueos entre dos reservas grupales. La restricción `EXCLUDE` es la segunda línea de defensa contra la sobreventa.

**Para demostrarlo:** en *Reservas → Nueva reserva*, elija la 101 (disponible) y la 102 o la 201 (no disponibles en esas fechas). La API responde `400 · P0001` y en pgAdmin `SELECT COUNT(*) FROM reservas;` da el mismo número antes y después.

---

## Estructura del repositorio

```
hoteldata/
├── README.md
├── requirements.txt          dependencias de Python
├── .env.example              plantilla de la conexión a PostgreSQL
├── sql/                      scripts en orden de ejecución
│   ├── 01_create.sql
│   ├── 02_datos.sql
│   ├── 03_procedimientos_triggers.sql
│   ├── 04_vistas_indices.sql
│   └── 05_pruebas.sql
├── app/
│   ├── app.py                arranque de Flask y registro de rutas
│   ├── db.py                 conexión y funciones para ejecutar SQL
│   ├── errores.py            errores de PostgreSQL → códigos HTTP
│   ├── rutas/
│   │   ├── crud.py           generador de endpoints CRUD
│   │   ├── entidades.py      CRUD de las 6 entidades
│   │   ├── reservas.py       caso de uso principal y procedimientos
│   │   ├── consumos.py
│   │   └── reportes.py       vistas, subconsultas e historiales
│   └── static/               interfaz web (HTML, CSS, JS)
└── docs/
    ├── Documentacion_HotelData.pdf    documento final (descripción, casos de uso, ER, transacción)
    ├── Documentacion_HotelData.docx   versión editable
    ├── diagrama_er.png
    └── diagrama_er.mmd
```

---

## Integrantes del grupo

| Integrante | Código | Rol |
|---|---|---|
| Rosa Alejandra López Lizarazo | 20222020134 | Base de datos: modelo, scripts SQL, procedimientos, triggers, vistas e índices; documento final |
| Adrián Gustavo Espinosa Barreto | 20222020104 | API REST en Flask: conexión, manejo de errores, CRUD y llamadas a procedimientos |
| Andrés Nicolás Mendoza Silva | 20222020152 | Interfaz web y documentación (README) |
