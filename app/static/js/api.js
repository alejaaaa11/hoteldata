/* =====================================================================
   api.js - Comunicación con la API REST y utilidades de la interfaz.
   La interfaz NUNCA se conecta a PostgreSQL: todo pasa por fetch() a /api.
   ===================================================================== */

/** Error que devuelve la API: guarda el código HTTP y el JSON {error, codigo, detalle}. */
class ErrorApi extends Error {
  constructor(estado, cuerpo) {
    super((cuerpo && cuerpo.error) || `Error HTTP ${estado}`);
    this.estado = estado;
    this.codigo = cuerpo && cuerpo.codigo;
    this.detalle = cuerpo && cuerpo.detalle;
  }
}

/**
 * Llama a la API. Si la respuesta no es 2xx lanza ErrorApi con el mensaje
 * exacto que envió el servidor (por ejemplo, el texto de un RAISE EXCEPTION).
 */
async function api(metodo, url, cuerpo) {
  const opciones = { method: metodo, headers: {} };
  if (cuerpo !== undefined) {
    opciones.headers["Content-Type"] = "application/json";
    opciones.body = JSON.stringify(cuerpo);
  }
  let respuesta;
  try {
    respuesta = await fetch(url, opciones);
  } catch (e) {
    throw new ErrorApi(0, { error: "No hay conexión con la API. ¿Está corriendo python app/app.py?" });
  }
  if (respuesta.status === 204) return null;            // DELETE exitoso
  const datos = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new ErrorApi(respuesta.status, datos);
  return datos;
}

/* ---------- Mostrar errores al usuario (R9) ---------- */

/** Pinta el error de la API dentro de un contenedor .error-api */
function mostrarError(contenedor, error) {
  const estado = error.estado ? `HTTP ${error.estado}` : "Sin conexión";
  const codigo = error.codigo ? ` · ${esc(error.codigo)}` : "";
  contenedor.innerHTML = `
    <div class="icono">!</div>
    <div>
      <div><span class="codigo">${estado}${codigo}</span>${esc(error.message)}</div>
      ${error.detalle ? `<div class="detalle">${esc(error.detalle)}</div>` : ""}
    </div>`;
  contenedor.classList.add("visible");
}

function ocultarError(contenedor) {
  contenedor.classList.remove("visible");
  contenedor.innerHTML = "";
}

/** Error fuera de un formulario: arriba de la página y como aviso. */
function errorGeneral(error) {
  mostrarError(document.getElementById("error-general"), error);
  aviso(error.message, true);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/** Aviso flotante (verde = éxito, rojo = error). */
function aviso(texto, esError = false) {
  const div = document.createElement("div");
  div.className = "aviso" + (esError ? " mal" : "");
  div.textContent = texto;
  document.getElementById("avisos").appendChild(div);
  setTimeout(() => div.remove(), 4500);
}

/* ---------- Formatos ---------- */

const formatoPesos = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const pesos = (v) => formatoPesos.format(Number(v || 0));

function fecha(valor, conHora = false) {
  if (!valor) return "—";
  const d = new Date(valor.length === 10 ? valor + "T00:00:00" : valor);
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  let texto = `${String(d.getDate()).padStart(2, "0")} ${meses[d.getMonth()]} ${d.getFullYear()}`;
  if (conHora) texto += ` · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return texto;
}

/** Primera letra en mayúscula: "suite" -> "Suite". */
const capital = (t) => String(t ?? "").charAt(0).toUpperCase() + String(t ?? "").slice(1);

/** Fecha de hoy + n días en formato AAAA-MM-DD (para los <input type="date">). */
function fechaISO(diasDesdeHoy = 0) {
  const d = new Date();
  d.setDate(d.getDate() + diasDesdeHoy);
  return d.toLocaleDateString("en-CA");
}

/** Escapa texto antes de meterlo en HTML. */
function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Etiqueta de color según el estado (confirmada, en curso, ocupada...). */
function badge(estado) {
  return `<span class="badge ${esc(String(estado).replace(" ", "-"))}">${esc(estado)}</span>`;
}

/* ---------- Ventana modal ---------- */

/**
 * Abre la modal. botones = [{texto, clase, accion}] ; accion es async y
 * recibe el contenedor de error de la modal para mostrar fallos de la API.
 */
function abrirModal(titulo, html, botones = [], ancha = false) {
  document.getElementById("modal-titulo").textContent = titulo;
  document.getElementById("modal-contenido").innerHTML = html;
  document.getElementById("modal").classList.toggle("ancho", ancha);
  const cajaError = document.getElementById("modal-error");
  ocultarError(cajaError);

  const pie = document.getElementById("modal-pie");
  pie.innerHTML = "";
  const todos = [{ texto: botones.length ? "Cancelar" : "Cerrar", clase: "", accion: cerrarModal }, ...botones];
  todos.forEach((b) => {
    const boton = document.createElement("button");
    boton.className = "btn " + (b.clase || "");
    boton.textContent = b.texto;
    boton.onclick = async () => {
      ocultarError(cajaError);
      boton.disabled = true;
      try {
        await b.accion(cajaError);
      } catch (e) {
        mostrarError(cajaError, e);          // el error de la API se ve en la modal
      } finally {
        boton.disabled = false;
      }
    };
    pie.appendChild(boton);
  });
  pie.classList.toggle("oculto", todos.length === 0);
  document.getElementById("fondo-modal").classList.add("abierto");
}

function cerrarModal() {
  document.getElementById("fondo-modal").classList.remove("abierto");
}

/** Lee los campos de un formulario de la modal como objeto {name: valor}. */
function leerFormulario(selector = "#modal-contenido") {
  const datos = {};
  document.querySelectorAll(`${selector} [name]`).forEach((el) => {
    if (el.type === "checkbox") datos[el.name] = el.checked;
    else datos[el.name] = el.value.trim();
  });
  return datos;
}
