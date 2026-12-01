"""
entidades.py - CRUD de las entidades principales (R2).

Cada línea crea los 5 endpoints REST de una tabla con crear_crud().
Las reglas de negocio no se repiten aquí: las garantiza PostgreSQL con sus
restricciones y triggers (por ejemplo, al hacer PUT a una habitación se
disparan trg_validar_habitacion y trg_historial_precio).
"""
from rutas.crud import crear_crud

areas = crear_crud(
    recurso="areas", tabla="areas", id_columna="id_area",
    columnas=["nombre", "descripcion"],
    obligatorias=["nombre"],
    orden="nombre",
)

empleados = crear_crud(
    recurso="empleados", tabla="empleados", id_columna="id_empleado",
    columnas=["id_area", "nombres", "apellidos", "cargo", "documento", "activo"],
    obligatorias=["id_area", "nombres", "apellidos", "cargo", "documento"],
    filtros=["id_area", "activo"],
)

clientes = crear_crud(
    recurso="clientes", tabla="clientes", id_columna="id_cliente",
    columnas=["tipo_documento", "numero_documento", "nombres", "apellidos", "email", "direccion"],
    obligatorias=["tipo_documento", "numero_documento", "nombres", "apellidos", "direccion"],
    orden="apellidos, nombres",
)

telefonos = crear_crud(
    recurso="telefonos", tabla="telefonos_cliente", id_columna="id_telefono",
    columnas=["id_cliente", "telefono"],
    obligatorias=["id_cliente", "telefono"],
    filtros=["id_cliente"],
)

habitaciones = crear_crud(
    recurso="habitaciones", tabla="habitaciones", id_columna="id_habitacion",
    columnas=["numero", "tipo", "capacidad", "precio_noche", "estado"],
    obligatorias=["numero", "tipo", "capacidad", "precio_noche"],
    filtros=["tipo", "estado"],
    orden="numero",
)

servicios = crear_crud(
    recurso="servicios", tabla="servicios", id_columna="id_servicio",
    columnas=["id_empleado", "nombre", "detalle", "costo", "activo"],
    obligatorias=["id_empleado", "nombre", "costo"],
    filtros=["activo"],
    orden="nombre",
)

# Lista que app.py registra en la aplicación.
BLUEPRINTS = [areas, empleados, clientes, telefonos, habitaciones, servicios]
