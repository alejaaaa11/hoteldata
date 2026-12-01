/* =====================================================================
   crud.js - Pantallas de administración (listar, crear, editar, eliminar)
   para clientes, habitaciones, servicios, empleados y áreas.
   Cada entidad se describe en ENTIDADES; la misma función dibuja todas.
   ===================================================================== */

const ENTIDADES = {
  clientes: {
    titulo: "Clientes", singular: "cliente", nuevo: "Nuevo cliente", url: "/api/clientes", id: "id_cliente",
    subtitulo: "Huéspedes registrados por recepción",
    campos: [
      { campo: "tipo_documento", etiqueta: "Tipo doc.", tipo: "select", opciones: ["CC", "CE", "PA", "TI"], req: true },
      { campo: "numero_documento", etiqueta: "Documento", req: true },
      { campo: "nombres", etiqueta: "Nombres", req: true },
      { campo: "apellidos", etiqueta: "Apellidos", req: true },
      { campo: "email", etiqueta: "Correo", tipo: "email" },
      { campo: "direccion", etiqueta: "Dirección", req: true, ancho: true },
    ],
    columnas: [
      { titulo: "Cliente", ver: (f) => `<div class="fuerte">${esc(f.nombres)} ${esc(f.apellidos)}</div><div class="tenue">${esc(f.email || "sin correo")}</div>` },
      { titulo: "Documento", ver: (f) => `${esc(f.tipo_documento)} ${esc(f.numero_documento)}` },
      { titulo: "Dirección", ver: (f) => esc(f.direccion) },
      { titulo: "Registro", ver: (f) => fecha(f.fecha_registro) },
    ],
    extra: (f) => `<button class="btn chico" onclick="verHistorialCliente(${f.id_cliente})">Historial</button>`,
  },

  habitaciones: {
    titulo: "Habitaciones", singular: "habitación", nuevo: "Nueva habitación", url: "/api/habitaciones", id: "id_habitacion",
    subtitulo: "Inventario, tarifas y estado operativo. Cambiar el estado o el precio dispara triggers.",
    campos: [
      { campo: "numero", etiqueta: "Número", req: true },
      { campo: "tipo", etiqueta: "Tipo", tipo: "select", opciones: ["individual", "doble", "suite", "familiar"], req: true },
      { campo: "capacidad", etiqueta: "Capacidad", tipo: "number", req: true },
      { campo: "precio_noche", etiqueta: "Precio por noche", tipo: "number", req: true },
      { campo: "estado", etiqueta: "Estado", tipo: "select", opciones: ["disponible", "ocupada", "mantenimiento"] },
    ],
    columnas: [
      { titulo: "Número", ver: (f) => `<span class="fuerte">${esc(f.numero)}</span>` },
      { titulo: "Tipo", ver: (f) => `<span style="text-transform:capitalize">${esc(f.tipo)}</span>` },
      { titulo: "Capacidad", ver: (f) => `${f.capacidad} pers.` },
      { titulo: "Precio / noche", clase: "num", ver: (f) => pesos(f.precio_noche) },
      { titulo: "Estado", ver: (f) => badge(f.estado) },
    ],
    extra: (f) => `<button class="btn chico" onclick="verHistorialPrecios(${f.id_habitacion}, '${esc(f.numero)}')">Tarifas</button>`,
  },

  servicios: {
    titulo: "Servicios", singular: "servicio", nuevo: "Nuevo servicio", url: "/api/servicios", id: "id_servicio",
    subtitulo: "Servicios que el hotel ofrece y el empleado que los presta",
    campos: [
      { campo: "nombre", etiqueta: "Nombre", req: true },
      { campo: "costo", etiqueta: "Costo", tipo: "number", req: true },
      { campo: "id_empleado", etiqueta: "Empleado que lo presta", tipo: "ref", ref: "/api/empleados", refId: "id_empleado",
        refTexto: (e) => `${e.nombres} ${e.apellidos} — ${e.cargo}`, req: true },
      { campo: "activo", etiqueta: "Activo", tipo: "checkbox" },
      { campo: "detalle", etiqueta: "Detalle", tipo: "textarea", ancho: true },
    ],
    columnas: [
      { titulo: "Servicio", ver: (f) => `<div class="fuerte">${esc(f.nombre)}</div><div class="tenue">${esc(f.detalle || "")}</div>` },
      { titulo: "Costo", clase: "num", ver: (f) => pesos(f.costo) },
      { titulo: "Empleado", ver: (f, ref) => esc(ref.empleados?.[f.id_empleado] || f.id_empleado) },
      { titulo: "Estado", ver: (f) => badge(f.activo ? "activo" : "inactivo") },
    ],
    referencias: { empleados: ["/api/empleados", "id_empleado", (e) => `${e.nombres} ${e.apellidos}`] },
  },

  empleados: {
    titulo: "Empleados", singular: "empleado", nuevo: "Nuevo empleado", url: "/api/empleados", id: "id_empleado",
    subtitulo: "Personal del hotel y su área",
    campos: [
      { campo: "nombres", etiqueta: "Nombres", req: true },
      { campo: "apellidos", etiqueta: "Apellidos", req: true },
      { campo: "documento", etiqueta: "Documento", req: true },
      { campo: "cargo", etiqueta: "Cargo", req: true },
      { campo: "id_area", etiqueta: "Área", tipo: "ref", ref: "/api/areas", refId: "id_area", refTexto: (a) => a.nombre, req: true },
      { campo: "activo", etiqueta: "Activo", tipo: "checkbox" },
    ],
    columnas: [
      { titulo: "Empleado", ver: (f) => `<div class="fuerte">${esc(f.nombres)} ${esc(f.apellidos)}</div><div class="tenue">Doc. ${esc(f.documento)}</div>` },
      { titulo: "Cargo", ver: (f) => esc(f.cargo) },
      { titulo: "Área", ver: (f, ref) => esc(ref.areas?.[f.id_area] || f.id_area) },
      { titulo: "Estado", ver: (f) => badge(f.activo ? "activo" : "inactivo") },
    ],
    referencias: { areas: ["/api/areas", "id_area", (a) => a.nombre] },
  },

  areas: {
    titulo: "Áreas", singular: "área", nuevo: "Nueva área", url: "/api/areas", id: "id_area",
    subtitulo: "Áreas del hotel. Un área con empleados no se puede eliminar (409).",
    campos: [
      { campo: "nombre", etiqueta: "Nombre", req: true, ancho: true },
      { campo: "descripcion", etiqueta: "Descripción", tipo: "textarea", ancho: true },
    ],
    columnas: [
      { titulo: "Área", ver: (f) => `<span class="fuerte">${esc(f.nombre)}</span>` },
      { titulo: "Descripción", ver: (f) => esc(f.descripcion || "—") },
    ],
  },
};

/** Dibuja la pantalla de una entidad: buscador, botón Nuevo y tabla. */
async function vistaCrud(nombre) {
  const cfg = ENTIDADES[nombre];
  document.getElementById("subtitulo").textContent = cfg.subtitulo;
  document.getElementById("vista").innerHTML = `
    <div class="tarjeta">
      <div class="tarjeta-cab">
        <div class="filtros">
          <div class="campo"><label>Buscar</label><input id="buscar" placeholder="Escriba para filtrar…" style="width:260px"></div>
        </div>
        <button class="btn primario" id="nuevo">+ ${cfg.nuevo}</button>
      </div>
      <div class="tabla-caja"><table><thead><tr>
        ${cfg.columnas.map((c) => `<th class="${c.clase || ""}">${c.titulo}</th>`).join("")}<th></th>
      </tr></thead><tbody id="cuerpo"><tr><td class="vacio" colspan="9">Cargando…</td></tr></tbody></table></div>
    </div>`;

  document.getElementById("nuevo").onclick = () => formularioCrud(nombre, null);

  // Datos de la tabla + tablas relacionadas para mostrar nombres en vez de ids.
  const filas = await api("GET", cfg.url);
  const ref = {};
  for (const [clave, [url, id, texto]] of Object.entries(cfg.referencias || {})) {
    ref[clave] = Object.fromEntries((await api("GET", url)).map((r) => [r[id], texto(r)]));
  }

  const pintar = () => {
    const filtro = document.getElementById("buscar").value.toLowerCase();
    const visibles = filas.filter((f) => JSON.stringify(f).toLowerCase().includes(filtro));
    document.getElementById("cuerpo").innerHTML = visibles.length
      ? visibles.map((f) => `<tr>
          ${cfg.columnas.map((c) => `<td class="${c.clase || ""}">${c.ver(f, ref)}</td>`).join("")}
          <td><div class="acciones" style="justify-content:flex-end">
            ${cfg.extra ? cfg.extra(f) : ""}
            <button class="btn chico" onclick="formularioCrud('${nombre}', ${f[cfg.id]})">Editar</button>
            <button class="btn chico peligro" onclick="eliminarCrud('${nombre}', ${f[cfg.id]})">Eliminar</button>
          </div></td></tr>`).join("")
      : `<tr><td class="vacio" colspan="9">No hay registros</td></tr>`;
  };
  document.getElementById("buscar").oninput = pintar;
  pintar();
}

/** Crea el HTML de un campo del formulario. */
async function htmlCampo(c, valor) {
  const req = c.req ? ' <span class="req">*</span>' : "";
  const clase = c.ancho ? "campo ancho" : "campo";
  if (c.tipo === "checkbox") {
    return `<div class="${clase}"><label>&nbsp;</label><label class="check"><input type="checkbox" name="${c.campo}" ${(valor ?? true) ? "checked" : ""}> ${c.etiqueta}</label></div>`;
  }
  if (c.tipo === "select" || c.tipo === "ref") {
    let opciones = (c.opciones || []).map((o) => [o, o]);
    if (c.tipo === "ref") opciones = (await api("GET", c.ref)).map((r) => [r[c.refId], c.refTexto(r)]);
    return `<div class="${clase}"><label>${c.etiqueta}${req}</label><select name="${c.campo}">
      ${c.req ? "" : '<option value="">—</option>'}
      ${opciones.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(valor) ? "selected" : ""}>${esc(t)}</option>`).join("")}
    </select></div>`;
  }
  if (c.tipo === "textarea") {
    return `<div class="${clase}"><label>${c.etiqueta}${req}</label><textarea name="${c.campo}">${esc(valor)}</textarea></div>`;
  }
  return `<div class="${clase}"><label>${c.etiqueta}${req}</label>
    <input name="${c.campo}" type="${c.tipo || "text"}" value="${esc(valor)}" ${c.tipo === "number" ? 'step="any"' : ""}></div>`;
}

/** Formulario de crear (id = null) o editar. Envía POST o PUT a la API. */
async function formularioCrud(nombre, id) {
  const cfg = ENTIDADES[nombre];
  try {
    const actual = id ? await api("GET", `${cfg.url}/${id}`) : {};
    const campos = await Promise.all(cfg.campos.map((c) => htmlCampo(c, actual[c.campo])));
    abrirModal(id ? `Editar ${cfg.singular}` : cfg.nuevo,
      `<div class="form-rejilla">${campos.join("")}</div>`,
      [{
        texto: id ? "Guardar cambios" : "Crear", clase: "primario",
        accion: async () => {
          const datos = leerFormulario();
          cfg.campos.filter((c) => c.tipo === "number" && datos[c.campo] !== "")
            .forEach((c) => (datos[c.campo] = Number(datos[c.campo])));
          if (id) await api("PUT", `${cfg.url}/${id}`, datos);
          else await api("POST", cfg.url, datos);
          cerrarModal();
          aviso(id ? "Cambios guardados" : "Registro creado");
          vistaCrud(nombre);
        },
      }]);
  } catch (e) {
    errorGeneral(e);
  }
}

/** DELETE: 204 si se borra, 409 si otros registros dependen de este. */
async function eliminarCrud(nombre, id) {
  const cfg = ENTIDADES[nombre];
  if (!confirm(`¿Eliminar el registro ${id} de ${cfg.titulo.toLowerCase()}?`)) return;
  try {
    await api("DELETE", `${cfg.url}/${id}`);
    aviso("Registro eliminado");
    vistaCrud(nombre);
  } catch (e) {
    errorGeneral(e);
  }
}

/* ---------- Detalles propios de clientes y habitaciones ---------- */

/** RF-10: historial de reservas y consumos de un cliente, y sus teléfonos. */
async function verHistorialCliente(id) {
  try {
    const h = await api("GET", `/api/clientes/${id}/historial`);
    const c = h.cliente;
    abrirModal(`${c.nombres} ${c.apellidos}`, `
      <p class="tenue" style="margin-top:0">${esc(c.tipo_documento)} ${esc(c.numero_documento)} · ${esc(c.email || "sin correo")} · ${esc(c.direccion)}</p>
      <h4 style="margin:16px 0 8px">Teléfonos</h4>
      <div class="acciones" id="telefonos">
        ${h.telefonos.map((t) => `<span class="badge">${esc(t.telefono)}
          <a href="#" onclick="borrarTelefono(${t.id_telefono}, ${id}); return false" title="Quitar" style="color:inherit;margin-left:4px">×</a></span>`).join("") || '<span class="tenue">Sin teléfonos</span>'}
      </div>
      <div class="filtros" style="margin-top:10px">
        <input id="nuevo-telefono" placeholder="Nuevo teléfono">
        <button class="btn chico" onclick="agregarTelefono(${id})">Agregar</button>
      </div>
      <h4 style="margin:20px 0 8px">Reservas (${h.reservas.length})</h4>
      <div class="tabla-caja"><table><thead><tr><th>#</th><th>Hab.</th><th>Fechas</th><th>Estado</th><th class="num">Total</th></tr></thead><tbody>
        ${h.reservas.map((r) => `<tr><td>${r.id_reserva}</td><td>${esc(r.habitacion)}</td>
          <td>${fecha(r.fecha_entrada)} → ${fecha(r.fecha_salida)}</td><td>${badge(r.estado)}</td>
          <td class="num">${pesos(r.total_a_pagar)}</td></tr>`).join("") || '<tr><td class="vacio" colspan="5">Sin reservas</td></tr>'}
      </tbody></table></div>
      <h4 style="margin:20px 0 8px">Consumos (${h.consumos.length})</h4>
      <div class="tabla-caja"><table><thead><tr><th>Fecha</th><th>Servicio</th><th>Hab.</th><th class="num">Cant.</th><th class="num">Total</th></tr></thead><tbody>
        ${h.consumos.map((x) => `<tr><td>${fecha(x.fecha_consumo, true)}</td><td>${esc(x.servicio)}</td><td>${esc(x.habitacion)}</td>
          <td class="num">${x.cantidad}</td><td class="num">${pesos(x.total)}</td></tr>`).join("") || '<tr><td class="vacio" colspan="5">Sin consumos</td></tr>'}
      </tbody></table></div>`, [], true);
  } catch (e) {
    errorGeneral(e);
  }
}

async function agregarTelefono(idCliente) {
  try {
    await api("POST", "/api/telefonos", { id_cliente: idCliente, telefono: document.getElementById("nuevo-telefono").value.trim() });
    aviso("Teléfono agregado");
    verHistorialCliente(idCliente);
  } catch (e) {
    mostrarError(document.getElementById("modal-error"), e);
  }
}

async function borrarTelefono(idTelefono, idCliente) {
  try {
    await api("DELETE", `/api/telefonos/${idTelefono}`);
    verHistorialCliente(idCliente);
  } catch (e) {
    mostrarError(document.getElementById("modal-error"), e);
  }
}

/** RF-16: cambios de tarifa registrados por el trigger trg_historial_precio. */
async function verHistorialPrecios(id, numero) {
  try {
    const filas = await api("GET", `/api/habitaciones/${id}/historial-precios`);
    abrirModal(`Tarifas de la habitación ${numero}`, filas.length
      ? `<ul class="linea-tiempo">${filas.map((f) => `<li>
          <div class="fuerte">${pesos(f.precio_anterior)} → ${pesos(f.precio_nuevo)}</div>
          <div class="tenue">${fecha(f.fecha_cambio, true)} · usuario ${esc(f.usuario_bd)}</div></li>`).join("")}</ul>`
      : '<p class="tenue">Esta habitación no ha cambiado de precio. Edite el precio y el trigger registrará el cambio aquí.</p>');
  } catch (e) {
    errorGeneral(e);
  }
}
