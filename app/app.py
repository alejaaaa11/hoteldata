"""
app.py - Punto de entrada de la API REST de HotelData (Flask).

Arranque:   python app/app.py      ->  http://localhost:5000
La interfaz web (carpeta static/) se sirve en la misma dirección y consume
la API con fetch(); nunca se conecta directamente a la base de datos (R9).
"""
from datetime import date, datetime
from decimal import Decimal

from dotenv import load_dotenv
from flask import Flask, send_from_directory
from flask.json.provider import DefaultJSONProvider

load_dotenv()   # lee DB_HOST, DB_NAME, DB_USER... del archivo .env

from db import cerrar_conexion                         # noqa: E402
from errores import registrar_manejadores              # noqa: E402
from rutas.entidades import BLUEPRINTS                 # noqa: E402
from rutas import reservas, consumos, reportes         # noqa: E402


def a_json(valor):
    """Convierte los tipos que devuelve PostgreSQL a algo que JSON entienda."""
    if isinstance(valor, (date, datetime)):
        return valor.isoformat()          # 2026-12-01 / 2026-12-01T10:30:00
    if isinstance(valor, Decimal):
        return float(valor)               # NUMERIC -> número
    raise TypeError(f"Tipo no serializable: {type(valor).__name__}")


class ProveedorJson(DefaultJSONProvider):
    default = staticmethod(a_json)
    ensure_ascii = False                  # tildes y ñ sin escapar
    sort_keys = False                     # respeta el orden de las columnas


def crear_app():
    app = Flask(__name__, static_folder="static", static_url_path="/static")
    app.json = ProveedorJson(app)

    # Rutas de la API
    for blueprint in BLUEPRINTS:          # CRUD de las 6 tablas
        app.register_blueprint(blueprint)
    app.register_blueprint(reservas.bp)   # caso de uso principal y procedimientos
    app.register_blueprint(consumos.bp)
    app.register_blueprint(reportes.bp)

    # Errores -> JSON con el código HTTP correcto
    registrar_manejadores(app)

    # Cerrar la conexión a la base al terminar cada petición
    app.teardown_appcontext(cerrar_conexion)

    @app.get("/")
    def interfaz():
        return send_from_directory(app.static_folder, "index.html")

    return app


app = crear_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
