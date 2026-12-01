/* =====================================================================
   reservas.js - Recepción: reservas (caso de uso principal) y consumos.
   ===================================================================== */

/* ---------- Lista de reservas (GET /api/reservas -> vista vw_reservas_detalle) ---------- */

async function vistaReservas() {
  document.getElementById("subtitulo").textContent = "Reservas, check-in, check-out y cancelaciones";
  document.getElementById("vista").innerHTML = `
    <div class="tarjeta">
      <div class="tarjeta-cab">
        <div class="filtros">
          <div class="campo"><label>Estado</label>
            <select id="f-estado">
              <option value="">Todos</option>
              ${["pendiente", "confirmada", "en curso", "finalizada", "cancelada"].map((e) => `<option>${e}</option>`).join("")}
            </select>
          </div>
          <div class="campo"><label>Buscar cliente, documento o habitación</label>
            <input id="f-buscar" placeholder="Ej. Laura, 1023…, 201" style="width:260px">
          </div>
        </div>
        <button class="btn acento" onclick="nuevaReserva()">+ Nueva reserva</button>
      </div>
      <div class="tabla-caja"><table>
        <thead><tr><th>#</th><th>Cliente</th><th>Habitación</th><th>Estadía</th><th>Estado</th>
          <th class="num">Total</th><th></th></tr></thead>
        <tbody id="cuerpo-reservas"><tr><td class="vacio" colspan="7">Cargando…</td></tr></tbody>
      </table></div>
    </div>`;

  let espera;
  document.getElementById("f-estado").onchange = cargarReservas;
  document.getElementById("f-buscar").oninput = () => { clearTimeout(espera); espera = setTimeout(cargarReservas, 300); };
  await cargarReservas();
}

async function cargarReservas() {
  const parametros = new URLSearchParams();
  const estado = document.getElementById("f-estado").value;
  const buscar = document.getElementById("f-buscar").value.trim();
  if (estado) parametros.set("estado", estado);
  if (buscar) parametros.set("buscar", buscar);

  try {
    const filas = await api("GET", "/api/reservas?" + parametros);
    document.getElementById("cuerpo-reservas").innerHTML = filas.length ? filas.map((r) => `
      <tr>
        <td class="tenue">${r.id_reserva}</td>
        <td><div class="fuerte">${esc(r.cliente)}</div><div class="tenue">${esc(r.documento_cliente)}</div></td>
        <td><div class="fuerte">${esc(r.habitacion)}</div><div class="tenue" style="text-transform:capitalize">${esc(r.tipo_habitacion)}</div></td>
        <td>${fecha(r.fecha_entrada)} → ${fecha(r.fecha_salida)}<div class="tenue">${r.noches} noche(s) · ${pesos(r.precio_noche_aplicado)}/noche</div></td>
        <td>${badge(r.estado)}</td>
        <td class="num"><div class="fuerte">${pesos(r.total_a_pagar)}</div>
          ${Number(r.total_consumos) ? `<div class="tenue">incl. ${pesos(r.total_consumos)} en consumos</div>` : ""}</td>
        <td><div class="acciones" style="justify-content:flex-end">
          ${r.estado === "confirmada" ? `<button class="btn chico" onclick="accionReserva(${r.id_reserva}, 'check-in')">Check-in</button>` : ""}
          ${r.estado === "en curso" ? `<button class="btn chico" onclick="accionReserva(${r.id_reserva}, 'check-out')">Check-out</button>` : ""}
          ${["pendiente", "confirmada"].includes(r.estado) ? `<button class="btn chico peligro" onclick="accionReserva(${r.id_reserva}, 'cancelar')">Cancelar</button>` : ""}
          <button class="btn chico" onclick="historialReserva(${r.id_reserva})">Historial</button>
        </div></td>
      </tr>`).join("") : `<tr><td class="vacio" colspan="7">No hay reservas con ese filtro</td></tr>`;
  } catch (e) {
    errorGeneral(e);
  }
}

/** PUT /api/reservas/<id>/check-in | check-out | cancelar  (procedimientos con CALL) */
async function accionReserva(id, accion) {
  const textos = { "check-in": "Check-in registrado", "check-out": "Check-out registrado", cancelar: "Reserva cancelada" };
  if (accion === "cancelar" && !confirm(`¿Cancelar la reserva ${id}?`)) return;
  try {
    await api("PUT", `/api/reservas/${id}/${accion}`);
    ocultarError(document.getElementById("error-general"));
    aviso(`${textos[accion]} (reserva ${id})`);
    cargarReservas();
  } catch (e) {
    errorGeneral(e);       // muestra el mensaje del RAISE EXCEPTION
  }
}

/** Auditoría de estados que llena el trigger trg_auditar_estado. */
async function historialReserva(id) {
  try {
    const filas = await api("GET", `/api/reservas/${id}/historial`);
    abrirModal(`Historial de la reserva ${id}`, filas.length
      ? `<ul class="linea-tiempo">${filas.map((h) => `<li>
          <div>${badge(h.estado_anterior)} → ${badge(h.estado_nuevo)}</div>
          <div class="tenue" style="margin-top:4px">${fecha(h.fecha_cambio, true)} · usuario ${esc(h.usuario_bd)}</div></li>`).join("")}</ul>`
      : `<p class="tenue">La reserva aún no ha cambiado de estado.</p>`);
  } catch (e) {
    errorGeneral(e);
  }
}

/* ---------- Nueva reserva: CASO DE USO PRINCIPAL (POST /api/reservas) ---------- */

const nueva = { habitaciones: [], libres: new Set(), elegidas: new Set() };

async function nuevaReserva() {
  try {
    const [clientes, habitaciones] = await Promise.all([api("GET", "/api/clientes"), api("GET", "/api/habitaciones")]);
    nueva.habitaciones = habitaciones;
    nueva.elegidas = new Set();

    abrirModal("Nueva reserva", `
      <div class="form-rejilla">
        <div class="campo ancho"><label>Cliente <span class="req">*</span></label>
          <select id="r-cliente">${clientes.map((c) =>
            `<option value="${c.id_cliente}">${esc(c.nombres)} ${esc(c.apellidos)} — ${esc(c.tipo_documento)} ${esc(c.numero_documento)}</option>`).join("")}
          </select></div>
        <div class="campo"><label>Entrada <span class="req">*</span></label><input type="date" id="r-entrada" value="${fechaISO(7)}"></div>
        <div class="campo"><label>Salida <span class="req">*</span></label><input type="date" id="r-salida" value="${fechaISO(10)}"></div>
      </div>
      <h4 style="margin:20px 0 4px">Habitaciones</h4>
      <p class="ayuda" style="margin:0 0 12px">Seleccione una o varias. Todas se reservan en <b>una sola transacción</b>:
        si una falla (ocupada en esas fechas, en mantenimiento…), la base de datos deshace todo y no se crea ninguna.</p>
      <div class="habitaciones-opciones" id="r-habitaciones"></div>
      <div class="resumen-reserva">
        <span id="r-detalle" class="tenue">Ninguna habitación seleccionada</span>
        <strong id="r-total">${pesos(0)}</strong>
      </div>`,
      [{ texto: "Confirmar reserva", clase: "acento", accion: confirmarReserva }], true);

    document.getElementById("r-entrada").onchange = revisarDisponibilidad;
    document.getElementById("r-salida").onchange = revisarDisponibilidad;
    await revisarDisponibilidad();
  } catch (e) {
    errorGeneral(e);
  }
}

/** GET /api/disponibilidad (subconsulta NOT EXISTS) para marcar las libres. */
async function revisarDisponibilidad() {
  const entrada = document.getElementById("r-entrada").value;
  const salida = document.getElementById("r-salida").value;
  nueva.libres = new Set();
  if (entrada && salida && salida > entrada) {
    try {
      const libres = await api("GET", `/api/disponibilidad?entrada=${entrada}&salida=${salida}`);
      nueva.libres = new Set(libres.map((h) => h.id_habitacion));
    } catch (e) {
      mostrarError(document.getElementById("modal-error"), e);
    }
  }
  pintarHabitaciones();
}

function pintarHabitaciones() {
  document.getElementById("r-habitaciones").innerHTML = nueva.habitaciones.map((h) => {
    const libre = nueva.libres.has(h.id_habitacion);
    const etiqueta = h.estado === "mantenimiento" ? badge("mantenimiento") : libre ? badge("disponible") : badge("no disponible");
    return `<div class="hab ${nueva.elegidas.has(h.id_habitacion) ? "elegida" : ""} ${libre ? "" : "no-libre"}"
                 onclick="alternarHabitacion(${h.id_habitacion})">
      <div class="hab-marca">${etiqueta}</div>
      <div class="hab-num">${esc(h.numero)}</div>
      <div class="hab-tipo">${esc(h.tipo)} · ${h.capacidad} pers.</div>
      <div class="hab-precio">${pesos(h.precio_noche)}</div>
    </div>`;
  }).join("");
  actualizarResumen();
}

function alternarHabitacion(id) {
  if (nueva.elegidas.has(id)) nueva.elegidas.delete(id);
  else nueva.elegidas.add(id);
  pintarHabitaciones();
}

function actualizarResumen() {
  const entrada = new Date(document.getElementById("r-entrada").value);
  const salida = new Date(document.getElementById("r-salida").value);
  const noches = Math.max(0, Math.round((salida - entrada) / 86400000));
  const elegidas = nueva.habitaciones.filter((h) => nueva.elegidas.has(h.id_habitacion));
  const total = elegidas.reduce((s, h) => s + Number(h.precio_noche) * noches, 0);
  document.getElementById("r-detalle").textContent = elegidas.length
    ? `${elegidas.map((h) => h.numero).join(", ")} · ${noches} noche(s)`
    : "Ninguna habitación seleccionada";
  document.getElementById("r-total").textContent = pesos(total);
}

/** Envía la reserva. Si la API responde 400/409, abrirModal muestra el mensaje. */
async function confirmarReserva() {
  const cuerpo = {
    id_cliente: Number(document.getElementById("r-cliente").value),
    habitaciones: [...nueva.elegidas],
    fecha_entrada: document.getElementById("r-entrada").value,
    fecha_salida: document.getElementById("r-salida").value,
  };
  const respuesta = await api("POST", "/api/reservas", cuerpo);
  cerrarModal();
  aviso(respuesta.mensaje);
  if (document.getElementById("cuerpo-reservas")) cargarReservas();
  else mostrarVista("reservas");
}

/* ---------- Consumos (POST /api/consumos -> pr_registrar_consumo) ---------- */

async function vistaConsumos() {
  document.getElementById("subtitulo").textContent = "Servicios consumidos por los huéspedes alojados";
  const [enCurso, confirmadas, servicios] = await Promise.all([
    api("GET", "/api/reservas?estado=en curso"),
    api("GET", "/api/reservas?estado=confirmada"),
    api("GET", "/api/servicios?activo=true"),
  ]);
  const opcion = (r) => `<option value="${r.id_reserva}">#${r.id_reserva} · Hab. ${esc(r.habitacion)} · ${esc(r.cliente)}</option>`;

  document.getElementById("vista").innerHTML = `
    <div class="tarjeta">
      <h2>Registrar consumo</h2>
      <p class="sub">Solo se aceptan consumos de reservas en curso. El procedimiento y el trigger BEFORE rechazan los demás.</p>
      <div class="error-api" id="error-consumo"></div>
      <div class="filtros">
        <div class="campo" style="flex:2;min-width:260px"><label>Reserva</label>
          <select id="c-reserva">
            <optgroup label="En curso (huéspedes alojados)">${enCurso.map(opcion).join("")}</optgroup>
            <optgroup label="Confirmadas, aún sin check-in (la API rechazará el consumo)">${confirmadas.map(opcion).join("")}</optgroup>
          </select></div>
        <div class="campo" style="flex:2;min-width:220px"><label>Servicio</label>
          <select id="c-servicio">${servicios.map((s) => `<option value="${s.id_servicio}">${esc(s.nombre)} — ${pesos(s.costo)}</option>`).join("")}</select></div>
        <div class="campo" style="width:110px"><label>Cantidad</label><input type="number" id="c-cantidad" value="1" min="1"></div>
        <button class="btn primario" id="c-registrar">Registrar</button>
      </div>
    </div>
    <div class="tarjeta">
      <h2>Últimos consumos</h2>
      <div class="tabla-caja" style="margin-top:12px"><table>
        <thead><tr><th>Fecha</th><th>Reserva</th><th>Cliente</th><th>Servicio</th><th class="num">Cant.</th><th class="num">Unitario</th><th class="num">Total</th></tr></thead>
        <tbody id="cuerpo-consumos"></tbody></table></div>
    </div>`;

  document.getElementById("c-registrar").onclick = registrarConsumo;
  await cargarConsumos();
}

async function cargarConsumos() {
  const filas = await api("GET", "/api/consumos");
  document.getElementById("cuerpo-consumos").innerHTML = filas.length ? filas.map((c) => `
    <tr><td>${fecha(c.fecha_consumo, true)}</td><td>#${c.id_reserva} · Hab. ${esc(c.habitacion)}</td><td>${esc(c.cliente)}</td>
      <td>${esc(c.servicio)}</td><td class="num">${c.cantidad}</td><td class="num">${pesos(c.costo_unitario)}</td>
      <td class="num fuerte">${pesos(c.total)}</td></tr>`).join("")
    : `<tr><td class="vacio" colspan="7">No hay consumos</td></tr>`;
}

async function registrarConsumo() {
  const caja = document.getElementById("error-consumo");
  ocultarError(caja);
  try {
    const c = await api("POST", "/api/consumos", {
      id_reserva: Number(document.getElementById("c-reserva").value),
      id_servicio: Number(document.getElementById("c-servicio").value),
      cantidad: Number(document.getElementById("c-cantidad").value),
    });
    aviso(`Consumo registrado: ${c.servicio} (${pesos(c.total)})`);
    cargarConsumos();
  } catch (e) {
    mostrarError(caja, e);
  }
}
