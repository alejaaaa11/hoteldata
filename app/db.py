"""
db.py - Conexión a PostgreSQL y funciones para ejecutar SQL.

Cada petición HTTP abre UNA conexión (se guarda en flask.g) y la cierra al
terminar. La conexión trabaja en modo autocommit: cada sentencia, incluido
un CALL a un procedimiento, es su propia transacción. Por eso un CALL es
"todo o nada": si el procedimiento lanza RAISE EXCEPTION, PostgreSQL deshace
todo lo que alcanzó a hacer.

Los valores SIEMPRE se pasan como parámetros (%s) y nunca se concatenan en
el SQL; así se evita la inyección SQL.
"""
import os

import psycopg2
from psycopg2.extras import RealDictCursor
from flask import g


def obtener_conexion():
    """Devuelve la conexión de la petición actual (la crea la primera vez)."""
    if "conexion" not in g:
        g.conexion = psycopg2.connect(
            host=os.getenv("DB_HOST", "localhost"),
            port=os.getenv("DB_PORT", "5432"),
            dbname=os.getenv("DB_NAME", "hoteldata"),
            user=os.getenv("DB_USER", "postgres"),
            password=os.getenv("DB_PASSWORD", ""),
        )
        g.conexion.autocommit = True   # cada sentencia = una transacción
    return g.conexion


def cerrar_conexion(_error=None):
    """Se registra en app.teardown_appcontext: cierra la conexión al final."""
    conexion = g.pop("conexion", None)
    if conexion is not None:
        conexion.close()


def consultar(sql, parametros=None):
    """Ejecuta un SELECT (o algo con RETURNING) y devuelve una lista de dicts."""
    with obtener_conexion().cursor(cursor_factory=RealDictCursor) as cursor:
        cursor.execute(sql, parametros)
        return [dict(fila) for fila in cursor.fetchall()]


def consultar_uno(sql, parametros=None):
    """Igual que consultar(), pero devuelve solo la primera fila o None."""
    filas = consultar(sql, parametros)
    return filas[0] if filas else None


def ejecutar(sql, parametros=None):
    """Ejecuta INSERT/UPDATE/DELETE/CALL sin resultado. Devuelve filas afectadas."""
    with obtener_conexion().cursor() as cursor:
        cursor.execute(sql, parametros)
        return cursor.rowcount
