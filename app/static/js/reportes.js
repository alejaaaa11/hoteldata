/* =====================================================================
   reportes.js - Panel principal y reportes del analista.
   ===================================================================== */

/** Barras horizontales: filas = [{nombre, valor, texto}] */
function barrasHorizontales(filas, maximo, claseColor = "") {
  return `<div class="barras">${filas.map((f) => `
    <div class="barra-fila">
      <span class="nombre">${esc(f.nombre)}</span>
      <div class="barra-pista"><div class="barra-relleno ${claseColor}" style="width:${maximo ? Math.min(100, (100 * f.valor) / maximo) : 0}%"></div></div>
      <span class="valor">${f.texto}</span>
    </div>`).join("")}</div>`;
}

/** Columnas apiladas de ingresos mensuales (reservas + servicios). */
function columnasIngresos(meses) {
  const max = Math.max(1, ...meses.map((m) => Number(m.ingresos_totales)));
  const nombreMes = (m) => new Date(m + "T00:00:00").toLocaleDateString("es-CO", { month: "short", year: "2-digit" });
  const millones = (v) => `$${(Number(v) / 1e6).toFixed(1)} M`;
  return `
    <div class="columnas">${meses.map((m) => `
      <div class="col">
        <span class="col-valor">${millones(m.ingresos_totales)}</span>
        <div class="col-pila" style="height:${(150 * Number(m.ingresos_totales)) / max}px">
          <div class="seg-r" style="flex:${Number(m.ingresos_reservas)}"></div>
          <div class="seg-s" style="flex:${Number(m.ingresos_servicios)}"></div>
        </div>
      </div>`).join("")}</div>
    <div style="display:flex;gap:14px;padding:0 4px">${meses.map((m) => `<div class="col-etiqueta" style="flex:1;text-align:center">${nombreMes(m.mes)}</div>`).join("")}</div>
    <div class="leyenda"><span class="r">Reservas</span><span class="s">Servicios</span></div>`;
}

/* ---------- Panel ---------- */

async function vistaPanel() {
  document.getElementById("subtitulo").textContent = "Resumen de la operación del hotel hoy";
  const [r, ocupacion, ingresos, enCurso] = await Promise.all([
    api("GET", "/api/reportes/resumen"),
    api("GET", "/api/reportes/ocupacion"),
    api("GET", "/api/reportes/ingresos"),
    api("GET", "/api/reservas?estado=en curso"),
  ]);

  document.getElementById("vista").innerHTML = `
    <div class="kpis">
      <div class="kpi verde"><div class="kpi-etiqueta">Ocupación hoy</div>
        <div class="kpi-valor">${r.habitaciones ? Math.round((100 * r.ocupadas) / r.habitaciones) : 0}%</div>
        <div class="kpi-nota">${r.ocupadas} de ${r.habitaciones} habitaciones</div></div>
      <div class="kpi azul"><div class="kpi-etiqueta">Huéspedes alojados</div>
        <div class="kpi-valor">${r.huespedes_alojados}</div><div class="kpi-nota">${r.llegadas_hoy} llegada(s) pendiente(s) hoy</div></div>
      <div class="kpi"><div class="kpi-etiqueta">Ingresos del mes</div>
        <div class="kpi-valor" style="font-size:25px">${pesos(r.ingresos_mes)}</div><div class="kpi-nota">reservas + servicios</div></div>
      <div class="kpi ambar"><div class="kpi-etiqueta">Reservas futuras</div>
        <div class="kpi-valor">${r.reservas_futuras}</div><div class="kpi-nota">${r.mantenimiento} habitación(es) en mantenimiento</div></div>
    </div>

    <div class="rejilla dos">
      <div class="tarjeta">
        <h2>Ocupación por tipo</h2>
        <p class="sub">Últimos 30 días · función fn_ocupacion_por_tipo</p>
        ${barrasHorizontales(ocupacion.tipos.map((t) => ({ nombre: capital(t.tipo), valor: Number(t.porcentaje_ocupacion), texto: `${t.porcentaje_ocupacion}%` })), 100)}
        <h2 style="margin-top:26px">Habitaciones hoy</h2>
        <p class="sub">Estado operativo que mantienen los triggers</p>
        ${barrasHorizontales([
          { nombre: "Disponibles", valor: r.disponibles, texto: r.disponibles },
          { nombre: "Ocupadas", valor: r.ocupadas, texto: r.ocupadas },
          { nombre: "Mantenimiento", valor: r.mantenimiento, texto: r.mantenimiento },
        ], r.habitaciones, "laton")}
      </div>
      <div class="tarjeta">
        <h2>Ingresos por mes</h2>
        <p class="sub">Vista vw_ingresos_mensuales</p>
        ${columnasIngresos(ingresos)}
      </div>
    </div>

    <div class="tarjeta">
      <div class="tarjeta-cab"><div><h2>Huéspedes alojados</h2><p class="sub" style="margin:0">Reservas en curso</p></div>
        <button class="btn acento" onclick="nuevaReserva()">+ Nueva reserva</button></div>
      <div class="tabla-caja"><table>
        <thead><tr><th>Habitación</th><th>Huésped</th><th>Salida</th><th class="num">Consumos</th><th class="num">Total</th><th></th></tr></thead>
        <tbody>${enCurso.map((x) => `<tr>
          <td class="fuerte">${esc(x.habitacion)}</td><td>${esc(x.cliente)}</td><td>${fecha(x.fecha_salida)}</td>
          <td class="num">${pesos(x.total_consumos)}</td><td class="num fuerte">${pesos(x.total_a_pagar)}</td>
          <td><div class="acciones" style="justify-content:flex-end">
            <button class="btn chico" onclick="checkOutPanel(${x.id_reserva})">Check-out</button></div></td>
        </tr>`).join("") || '<tr><td class="vacio" colspan="6">No hay huéspedes alojados</td></tr>'}</tbody>
      </table></div>
    </div>`;
}

async function checkOutPanel(id) {
  try {
    await api("PUT", `/api/reservas/${id}/check-out`);
    aviso(`Check-out registrado (reserva ${id})`);
    vistaPanel();
  } catch (e) {
    errorGeneral(e);
  }
}

/* ---------- Reportes del analista ---------- */

async function vistaReportes() {
  document.getElementById("subtitulo").textContent = "Consultas de análisis: vistas, función de ocupación y subconsultas";
  document.getElementById("vista").innerHTML = `
    <div class="tarjeta">
      <div class="tarjeta-cab">
        <div><h2>Ocupación por tipo de habitación</h2><p class="sub" style="margin:0">RF-11 · fn_ocupacion_por_tipo(inicio, fin)</p></div>
        <div class="filtros">
          <div class="campo"><label>Desde</label><input type="date" id="o-inicio" value="${fechaISO(-30)}"></div>
          <div class="campo"><label>Hasta</label><input type="date" id="o-fin" value="${fechaISO(0)}"></div>
          <button class="btn" id="o-consultar">Consultar</button>
        </div>
      </div>
      <div class="error-api" id="o-error"></div>
      <div id="o-resultado"></div>
    </div>
    <div class="rejilla dos">
      <div class="tarjeta"><h2>Ingresos mensuales</h2><p class="sub">RF-12 · vista vw_ingresos_mensuales</p><div id="rep-ingresos"></div></div>
      <div class="tarjeta"><h2>Servicios más consumidos</h2><p class="sub">RF-13 · vista vw_servicios_mas_consumidos</p><div id="rep-servicios"></div></div>
    </div>
    <div class="tarjeta"><h2>Reservas por encima del valor promedio</h2>
      <p class="sub">P-07 · subconsulta en el WHERE: valor_base &gt; (SELECT AVG(valor_base) …)</p><div id="rep-promedio"></div></div>
    <div class="rejilla dos">
      <div class="tarjeta"><h2>Empleados sin servicios asignados</h2><p class="sub">P-08 · subconsulta NOT EXISTS</p><div id="rep-empleados"></div></div>
      <div class="tarjeta"><h2>Habitaciones sin reservas</h2><p class="sub">P-03 · subconsulta NOT EXISTS</p><div id="rep-habitaciones"></div></div>
    </div>`;

  document.getElementById("o-consultar").onclick = cargarOcupacion;

  const [ingresos, servicios, promedio, empleados, habitaciones] = await Promise.all([
    api("GET", "/api/reportes/ingresos"),
    api("GET", "/api/reportes/servicios"),
    api("GET", "/api/reportes/reservas-sobre-promedio"),
    api("GET", "/api/reportes/empleados-sin-servicios"),
    api("GET", "/api/reportes/habitaciones-sin-reservas"),
  ]);

  document.getElementById("rep-ingresos").innerHTML = columnasIngresos(ingresos);

  const maxServicio = Math.max(1, ...servicios.map((s) => Number(s.ingresos)));
  document.getElementById("rep-servicios").innerHTML = barrasHorizontales(
    servicios.map((s) => ({ nombre: s.servicio, valor: Number(s.ingresos), texto: `${pesos(s.ingresos)}` })), maxServicio, "laton");


  document.getElementById("rep-promedio").innerHTML = `
    <p class="tenue" style="margin-top:0">Promedio actual: <b>${promedio.length ? pesos(promedio[0].promedio) : "—"}</b></p>
    <div class="tabla-caja"><table><thead><tr><th>#</th><th>Cliente</th><th>Habitación</th><th>Entrada</th><th>Noches</th><th>Estado</th><th class="num">Valor base</th></tr></thead>
    <tbody>${promedio.map((p) => `<tr><td class="tenue">${p.id_reserva}</td><td>${esc(p.cliente)}</td>
      <td>${esc(p.habitacion)} <span class="tenue" style="text-transform:capitalize">${esc(p.tipo_habitacion)}</span></td>
      <td>${fecha(p.fecha_entrada)}</td><td>${p.noches}</td><td>${badge(p.estado)}</td><td class="num fuerte">${pesos(p.valor_base)}</td></tr>`).join("")}</tbody></table></div>`;

  document.getElementById("rep-empleados").innerHTML = empleados.length
    ? `<div class="tabla-caja"><table><thead><tr><th>Empleado</th><th>Cargo</th><th>Área</th></tr></thead><tbody>
        ${empleados.map((e) => `<tr><td class="fuerte">${esc(e.empleado)}</td><td>${esc(e.cargo)}</td><td>${esc(e.area)}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="tenue">Todos los empleados tienen servicios.</p>';

  document.getElementById("rep-habitaciones").innerHTML = habitaciones.length
    ? `<div class="tabla-caja"><table><thead><tr><th>Habitación</th><th>Tipo</th><th class="num">Precio</th><th>Estado</th></tr></thead><tbody>
        ${habitaciones.map((h) => `<tr><td class="fuerte">${esc(h.numero)}</td><td style="text-transform:capitalize">${esc(h.tipo)}</td>
          <td class="num">${pesos(h.precio_noche)}</td><td>${badge(h.estado)}</td></tr>`).join("")}</tbody></table></div>`
    : '<p class="tenue">Todas las habitaciones han tenido reservas.</p>';

  await cargarOcupacion();
}

async function cargarOcupacion() {
  const caja = document.getElementById("o-error");
  ocultarError(caja);
  const inicio = document.getElementById("o-inicio").value;
  const fin = document.getElementById("o-fin").value;
  try {
    const r = await api("GET", `/api/reportes/ocupacion?inicio=${inicio}&fin=${fin}`);
    document.getElementById("o-resultado").innerHTML = `
      <div class="rejilla dos" style="align-items:start">
        ${barrasHorizontales(r.tipos.map((t) => ({ nombre: capital(t.tipo), valor: Number(t.porcentaje_ocupacion), texto: `${t.porcentaje_ocupacion}%` })), 100)}
        <div class="tabla-caja"><table><thead><tr><th>Tipo</th><th class="num">Hab.</th><th class="num">Noches ocupadas</th><th class="num">Disponibles</th></tr></thead>
          <tbody>${r.tipos.map((t) => `<tr><td style="text-transform:capitalize">${esc(t.tipo)}</td><td class="num">${t.habitaciones}</td>
            <td class="num">${t.noches_ocupadas}</td><td class="num">${t.noches_disponibles}</td></tr>`).join("")}</tbody></table></div>
      </div>`;
  } catch (e) {
    mostrarError(caja, e);     // p. ej. "El fin del periodo debe ser posterior al inicio"
  }
}
