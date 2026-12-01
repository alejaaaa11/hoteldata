/* =====================================================================
   app.js - Navegación entre pantallas y arranque de la interfaz.
   ===================================================================== */

const VISTAS = {
  panel:        { titulo: "Panel",        dibujar: vistaPanel },
  reservas:     { titulo: "Reservas",     dibujar: vistaReservas },
  consumos:     { titulo: "Consumos",     dibujar: vistaConsumos },
  clientes:     { titulo: "Clientes",     dibujar: () => vistaCrud("clientes") },
  habitaciones: { titulo: "Habitaciones", dibujar: () => vistaCrud("habitaciones") },
  servicios:    { titulo: "Servicios",    dibujar: () => vistaCrud("servicios") },
  empleados:    { titulo: "Empleados",    dibujar: () => vistaCrud("empleados") },
  areas:        { titulo: "Áreas",        dibujar: () => vistaCrud("areas") },
  reportes:     { titulo: "Reportes",     dibujar: vistaReportes },
};

let vistaActual = null;

async function mostrarVista(nombre) {
  if (!VISTAS[nombre]) nombre = "panel";
  const vista = VISTAS[nombre];
  vistaActual = nombre;
  document.querySelectorAll("#menu button").forEach((b) => b.classList.toggle("activo", b.dataset.vista === nombre));
  document.getElementById("titulo").textContent = vista.titulo;
  ocultarError(document.getElementById("error-general"));
  document.getElementById("vista").innerHTML = '<div class="tarjeta vacio">Cargando…</div>';
  location.hash = nombre;
  try {
    await vista.dibujar();
  } catch (e) {
    errorGeneral(e);
    document.getElementById("vista").innerHTML = "";
  }
}

/** Indicador "API conectada" de la esquina superior. */
async function revisarApi() {
  const punto = document.getElementById("punto-api");
  const texto = document.getElementById("texto-api");
  try {
    await api("GET", "/api/reportes/resumen");
    punto.className = "punto ok";
    texto.textContent = "API conectada";
  } catch (e) {
    punto.className = "punto mal";
    texto.textContent = e.estado === 503 ? "Sin base de datos" : "API sin conexión";
  }
}

// Menú lateral
document.querySelectorAll("#menu button").forEach((b) => (b.onclick = () => mostrarVista(b.dataset.vista)));

// Cerrar la modal con la X, con Escape o haciendo clic fuera
document.getElementById("modal-cerrar").onclick = cerrarModal;
document.getElementById("fondo-modal").onclick = (e) => { if (e.target.id === "fondo-modal") cerrarModal(); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });

// Botones Atrás/Adelante del navegador (cambian el #)
window.addEventListener("hashchange", () => {
  const nombre = location.hash.slice(1);
  if (nombre !== vistaActual) mostrarVista(nombre);
});

// Arranque
revisarApi();
mostrarVista(location.hash.slice(1) || "panel");
