'use strict';
/* Interfaz de la tesorería. Todo texto se escapa con la plantilla html``. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
class Crudo { constructor(t) { this.t = t; } toString() { return this.t; } }
const escapar = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const armar = (v) => (v instanceof Crudo ? v.t : Array.isArray(v) ? v.map(armar).join('') : v === false || v == null ? '' : escapar(v));
const html = (p, ...v) => new Crudo(p.reduce((s, x, i) => s + x + (i < v.length ? armar(v[i]) : ''), ''));

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pesos = (n) => (n < 0 ? '-$' : '$') + String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const fecha = (iso) => (iso ? iso.split('-').reverse().join('-') : '');
const mes = (m) => { const [a, n] = m.split('-'); return `${MESES[n - 1]} ${a}`; };
const momento = (iso) => new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const porcentaje = (n, d) => (d ? (Math.round((n * 1000) / d) / 10).toLocaleString('es-CL') + '%' : 'sin datos');
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const PERFILES = { tesorero: 'Tesorero: puede hacer todo', ayudante: 'Ayudante: solo registra movimientos', lectura: 'Lectura: solo consulta' };

let E = {}; // estado general
const soy = (...r) => r.includes(E.usuario?.rol);
const esTesorero = () => soy('tesorero');
const edita = (...r) => E.periodo?.estado !== 'cerrado' && soy(...r); // un año cerrado solo se consulta

// ---------- Comunicación ----------
// Año en que se está trabajando. Va en cada petición; al abrir de nuevo se parte por el año en curso.
// Curso abierto en esta ventana. Va en cada petición y enlace, para que nada se guarde en otro.
let CURSO = sessionStorage.curso ?? '';
const enCurso = (r) => (!CURSO || CURSO === '1' || /[?&]curso=/.test(r) ? r : `${r}${r.includes('?') ? '&' : '?'}curso=${CURSO}`);
function fijarCurso(n) { CURSO = String(n); if (n) sessionStorage.curso = CURSO; else delete sessionStorage.curso; delete sessionStorage.anio; ANIO = 0; F = {}; P = null; arrancar.desdeCero = false; ultimoCelular = null; }
let ANIO = Number(sessionStorage.anio) || 0;
const conAnio = (r, anio = ANIO) => (!anio || /[?&]anio=/.test(r) ? r : `${r}${r.includes('?') ? '&' : '?'}anio=${anio}`);
async function api(metodo, ruta, cuerpo, cabeceras = {}) {
  ruta = enCurso(conAnio(ruta));
  let r;
  const pedir = window.MOTOR?.fetch ?? fetch; // en la aplicación del celular responde el propio equipo
  try {
    const crudo = cuerpo instanceof Blob;
    r = await pedir('/api' + ruta, {
      method: metodo, headers: metodo === 'GET' ? {} : { 'X-Tesoreria': '1', 'Content-Type': crudo ? 'application/octet-stream' : 'application/json', ...cabeceras },
      body: metodo === 'GET' ? undefined : crudo ? cuerpo : JSON.stringify(cuerpo ?? {}),
    });
  } catch { throw new Error(E?.local === false ? 'Sin conexión con el computador. Revisa que esté encendido y que Tailscale esté conectado en este celular.' : 'La aplicación no responde. Ábrela de nuevo desde su ícono.'); }
  const d = await r.json().catch(() => ({}));
  if (r.ok) { if (d.periodo && ruta.startsWith('/estado')) ANIO = d.periodo.anio; return d; }
  if (r.status === 401 && E.usuario) { E.usuario = null; cerrar(); arrancar(); }
  throw Object.assign(new Error(d.error ?? 'Ocurrió un problema inesperado.'), d);
}
const leer = (r) => api('GET', r);
const fuente = (r) => new Crudo(`${window.MOTOR ? 'data-' : ''}src="${escapar(enCurso(r))}"`);
const cajaAviso = $('#aviso');
let relojAviso;
// El aviso va dentro del diálogo cuando hay uno abierto, para que no quede tapado.
function avisar(t) { const a = cajaAviso; ($('dialog[open]') ?? document.body).append(a); a.textContent = t; a.classList.add('ver'); clearTimeout(relojAviso); relojAviso = setTimeout(() => a.classList.remove('ver'), 4500); }

// ---------- Diálogos y formularios ----------
const dialogo = $('#dialogo');
function abrir(titulo, cuerpo, { ancho = false } = {}) {
  dialogo.className = ancho ? 'ancho' : '';
  dialogo.innerHTML = html`<div class="tope"><h2 id="dialogo-titulo">${titulo}</h2><button class="b chico" type="button" data-hacer="cerrar">Cerrar</button></div><div class="cuerpo">${cuerpo}</div>`;
  if (!dialogo.open) dialogo.showModal();
  dialogo.scrollTop = 0;
  prepararMontos(dialogo);
  return $('.cuerpo', dialogo);
}
function cerrar() { if (dialogo.open) dialogo.close(); document.body.append(cajaAviso, tip); }
const numeroDe = (t) => { const s = String(t).split(',')[0].replace(/\D/g, ''); return s ? Number(s) : 0; };
function prepararMontos(raiz) {
  for (const i of $$('input.monto, input[data-monto]', raiz)) {
    const f = () => { const n = numeroDe(i.value); i.value = i.value.trim() === '' ? '' : n.toLocaleString('es-CL', { useGrouping: 'always' }); };
    i.inputMode = 'numeric'; i.autocomplete = 'off'; i.maxLength = 15; i.addEventListener('input', f); f();
  }
}
const campo = (etiqueta, control, ayuda, clase = '') => html`<label class="campo ${clase}"><span>${etiqueta}</span>${control}${ayuda && html`<small>${ayuda}</small>`}</label>`;
const opciones = (l, sel) => l.map(([v, t]) => html`<option value="${v}" ${String(v) === String(sel ?? '') ? new Crudo('selected') : ''}>${t}</option>`);
const marcado = (v) => (v ? new Crudo('checked') : '');
const botones = (texto) => html`<p class="error" role="alert" hidden></p><div class="acciones"><button class="b" type="button" data-hacer="cerrar">Cancelar</button><button class="b p">${texto}</button></div>`;
function alEnviar(form, fn) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = $('button.p', form), err = $('.error', form);
    b.disabled = true; err.hidden = true;
    try { await fn(Object.fromEntries(new FormData(form)), form); } catch (e) { err.textContent = e.message; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); form.dispatchEvent(new CustomEvent('rechazo', { detail: e })); } finally { b.disabled = false; }
  });
}
function pedirMotivo(titulo, explicacion, boton, fn) {
  const c = abrir(titulo, html`<form class="cuerpo" style="padding:0"><p>${explicacion}</p>${campo('Motivo', html`<input name="motivo" required maxlength="300">`)}<div data-negativo></div>${botones(boton)}</form>`);
  permitirNegativo($('form', c));
  alEnviar($('form', c), fn);
}
// Muestra la autorización de saldo negativo cuando el servidor la pide.
function permitirNegativo(form) {
  // Si cambia el monto o la fecha, la autorización anterior deja de tener sentido.
  form.addEventListener('input', (e) => { if (['monto', 'fecha'].includes(e.target.name)) $('[data-negativo]', form).innerHTML = ''; });
  form.addEventListener('rechazo', ({ detail: e }) => {
    const z = $('[data-negativo]', form);
    if (!e.saldo_negativo || !e.puede_autorizar || z.innerHTML) return;
    z.innerHTML = html`<div class="archivos" style="display:grid;gap:.8rem"><label class="marca"><input type="checkbox" name="autorizar_negativo" value="1" required>Autorizo que el fondo quede con saldo negativo</label>${campo('Motivo de la autorización', html`<input name="negativo_motivo" required maxlength="300">`, 'Aparecerá en la rendición a los apoderados.')}</div>`;
  });
}
const conNegativo = (d) => ({ autorizar_negativo: d.autorizar_negativo === '1', negativo_motivo: d.negativo_motivo });

// ---------- Selección de uno, varios o todos ----------
const casilla = (id, texto, puede = true) => (puede && edita('tesorero') ? html`<label class="sel"><input type="checkbox" data-sel value="${id}" aria-label="Seleccionar ${texto}"></label>` : '');
const barraLote = (que, acciones) => edita('tesorero') && html`<div class="lote"><label class="marca sel"><input type="checkbox" data-todos>Seleccionar todos</label><span class="suave" data-cuantos aria-live="polite"></span><div class="fila" data-acciones hidden>${acciones.map(([a, t, c = '']) => html`<button type="button" class="b chico ${c}" data-hacer="lote" data-que="${que}" data-accion="${a}">${t}</button>`)}</div></div>`;
document.addEventListener('change', (e) => {
  const z = e.target.closest?.('[data-lote]');
  if (!z || !e.target.matches('[data-sel], [data-todos]')) return;
  const l = $$('[data-sel]', z), todos = $('[data-todos]', z);
  if (e.target === todos) l.forEach((x) => { x.checked = todos.checked; });
  const n = l.filter((x) => x.checked).length;
  todos.checked = n > 0 && n === l.length; todos.indeterminate = n > 0 && n < l.length;
  l.forEach((x) => (x.closest('tr') ?? x.closest('li')).classList.toggle('elegido', x.checked));
  $('[data-cuantos]', z).textContent = n ? `${n} de ${l.length}` : '';
  $('[data-acciones]', z).hidden = !n; $('.lote', z).classList.toggle('activo', n > 0);
});
const COSAS = { personas: ['persona', 'personas'], cuotas: ['cuota', 'cuotas'], movimientos: ['movimiento', 'movimientos'], grupos: ['grupo', 'grupos'], planes: ['actividad', 'actividades'], categorias: ['categoría', 'categorías'] };
const LOTES = {
  eliminar: ['Eliminar', 'Eliminaste', 'se eliminará', 'se eliminarán'], anular: ['Anular', 'Anulaste', 'se anulará', 'se anularán'], baja: ['Dar de baja a', 'Diste de baja a', 'quedará de baja', 'quedarán de baja'],
  reactivar: ['Reactivar', 'Reactivaste', 'volverá a estar activa', 'volverán a estar activas'], monto: ['Cambiar el monto de', 'Cambiaste el monto de', 'cambiará', 'cambiarán'], categoria: ['Cambiar la categoría de', 'Cambiaste la categoría de', 'cambiará', 'cambiarán'],
};
const EXPLICA = {
  'personas eliminar': 'Se quitarán también sus cuotas asignadas. No se puede deshacer, pero quedará anotado en el Historial.', 'personas baja': 'Ya no aparecerán al registrar movimientos nuevos y los alumnos dejarán de deber las cuotas que aún no vencen. Su historia se conserva.',
  'personas reactivar': 'Volverán a aparecer al registrar movimientos. Revisa después las cuotas de los alumnos.', 'cuotas eliminar': 'Los alumnos dejarán de deberlas. Si había pagos, pasan a cubrir las cuotas que quedan. No se puede deshacer, pero quedará anotado en el Historial.',
  'cuotas anular': 'Los alumnos dejarán de deberlas. Lo que ya se pagó pasará a cubrir otras cuotas o quedará a favor.', 'cuotas monto': 'Cambia lo que debe cada alumno, salvo quienes tienen una beca o rebaja.',
  'movimientos anular': 'Dejarán de sumar en el saldo, pero seguirán visibles en el historial y en la rendición. No se puede deshacer.', 'movimientos categoria': 'El monto y el saldo no cambian. La categoría anterior queda en el historial.',
};
const nombres = (l) => html`<ul class="nombres">${l.map((x) => html`<li>${x.nombre ?? x}${x.razon && html`<div class="suave">${x.razon}</div>`}</li>`)}</ul>`;
async function lote(que, accion, ids) {
  const cosa = (n) => plural(n, ...COSAS[que]), [verbo, hecho, uno, varios] = LOTES[accion], conMotivo = ['anular', 'monto', 'categoria'].includes(accion), conValor = ['monto', 'categoria'].includes(accion);
  const cats = accion === 'categoria' ? (await leer('/categorias')).filter((c) => c.activa && !c.es_cuota && c.nombre !== 'Saldo inicial') : [];
  // Se prueba antes sin guardar, para decir exactamente qué va a cambiar y qué no.
  const previo = conValor ? { hechos: ids, omitidos: [] } : await api('POST', '/lote', { que, accion, ids, motivo: 'Ensayo', ensayo: true });
  const n = previo.hechos.length, salidas = (l) => (que === 'cuotas' && accion === 'eliminar' && l.length ? html`<button type="button" class="b chico" data-hacer="lote" data-que="cuotas" data-accion="anular" data-ids="${l.map((x) => x.id).join()}">Anular ${l.length === 1 ? 'esta cuota' : 'estas cuotas'}</button>` : que === 'personas' && accion === 'eliminar' && l.length ? html`<button type="button" class="b chico" data-hacer="lote" data-que="personas" data-accion="baja" data-ids="${l.map((x) => x.id).join()}">Dar de baja a ${l.length === 1 ? 'esta persona' : 'estas personas'}</button>` : '');
  const noVan = (l, titulo) => (l.length ? html`<div class="archivos"><strong>${titulo}</strong>${nombres(l)}${salidas(l)}</div>` : '');
  if (!n) return abrir(`${verbo} ${cosa(ids.length)}`, html`${noVan(previo.omitidos, 'No se puede:')}<div class="acciones"><button class="b" type="button" data-hacer="cerrar">Cerrar</button></div>`);
  const c = abrir(`${verbo} ${cosa(n)}`, html`<form class="cuerpo" style="padding:0">${conValor ? html`<p>Elegiste ${cosa(n)}.</p>` : html`<p><strong>${n === 1 ? 'Este registro' : `Estos ${n} registros`} ${n === 1 ? uno : varios}:</strong></p>${nombres(previo.hechos)}`}<p>${EXPLICA[`${que} ${accion}`] ?? 'No se puede deshacer, pero quedará anotado en el Historial.'}</p>
    ${noVan(previo.omitidos, previo.omitidos.length === 1 ? 'Este no cambiará:' : `Estos ${previo.omitidos.length} no cambiarán:`)}
    ${que === 'personas' && accion === 'eliminar' ? html`<label class="marca"><input type="checkbox" name="aps" value="1">Si son alumnos, eliminar también a sus apoderados que queden sin alumnos ni movimientos</label>` : ''}
    ${accion === 'monto' ? campo('Monto nuevo por alumno', html`<input class="monto" name="monto" required>`) : ''}
    ${accion === 'categoria' ? campo('Categoría nueva', html`<select name="cat" required><option value="">Elige una categoría</option>${[['ingreso', 'Ingresos'], ['gasto', 'Gastos']].map(([t, x]) => html`<optgroup label="${x}">${opciones(cats.filter((k) => k.tipo === t).map((k) => [`${t}|${k.nombre}`, k.nombre]))}</optgroup>`)}</select>`) : ''}
    ${conMotivo ? campo('Motivo', html`<input name="motivo" required maxlength="300">`, 'Quedará en el historial.') : ''}${botones(accion === 'eliminar' ? `Sí, eliminar ${cosa(n)}` : `${verbo} ${cosa(n)}`)}</form>`);
  if (['eliminar', 'anular'].includes(accion)) $('button.p', c).classList.add('peligro');
  alEnviar($('form', c), async (d) => {
    const [tipo, categoria] = (d.cat ?? '').split('|');
    const r = await api('POST', '/lote', { que, accion, ids, motivo: d.motivo, con_apoderados: d.aps === '1', ...(d.monto !== undefined && { monto: numeroDe(d.monto) }), ...(categoria && { tipo, categoria }) });
    cerrar(); await mostrar();
    const listo = r.hechos.length ? `${hecho} ${cosa(r.hechos.length)}` : 'No hubo cambios';
    if (conValor && r.omitidos.length) abrir(listo, html`${noVan(r.omitidos, `${r.omitidos.length === 1 ? 'Uno no cambió' : `${r.omitidos.length} no cambiaron`}:`)}<div class="acciones"><button class="b p" type="button" data-hacer="cerrar">Entendido</button></div>`);
    else avisar(listo);
  });
}

// ---------- Gráficos ----------
function graficoMeses(datos) {
  if (!datos.length) return html`<p class="vacio">El gráfico aparecerá cuando registres movimientos.</p>`;
  const W = 640, H = 230, x0 = 74, base = 196, alto = 176, max = Math.max(1, ...datos.flatMap((m) => [m.ingresos, m.gastos]));
  const w = (W - x0) / datos.length, b = Math.min(22, w / 2 - 4);
  const barra = (v, x, c) => { if (!v) return ''; const h = Math.max(2, (alto * v) / max), r = Math.min(4, h); return html`<path d="M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + b - r}Q${x + b},${base - h} ${x + b},${base - h + r}V${base}Z" fill="${c}"/>`; };
  return html`<div class="leyenda"><span><i style="background:var(--ingreso)"></i>Ingresos</span><span><i style="background:var(--gasto)"></i>Gastos</span></div>
    <svg class="graf" viewBox="0 0 ${W} ${H}" role="group" aria-label="Ingresos y gastos por mes">
    ${[0, 0.5, 1].map((p) => html`<line x1="${x0}" x2="${W}" y1="${base - alto * p}" y2="${base - alto * p}" stroke="#d5dbe5"/><text x="${x0 - 8}" y="${base - alto * p + 4}" text-anchor="end">${pesos(Math.round(max * p))}</text>`)}
    ${datos.map((m, i) => { const cx = x0 + w * (i + 0.5); return html`${barra(m.ingresos, cx - b - 1, 'var(--ingreso)')}${barra(m.gastos, cx + 1, 'var(--gasto)')}<text x="${cx}" y="${base + 20}" text-anchor="middle">${MESES[m.mes.slice(5) - 1].slice(0, 3)}</text>
      <rect class="zona" tabindex="0" role="img" x="${x0 + w * i}" y="8" width="${w}" height="${base}" data-tip="${mes(m.mes)}\nIngresos: ${pesos(m.ingresos)}\nGastos: ${pesos(m.gastos)}" aria-label="${mes(m.mes)}: ingresos ${pesos(m.ingresos)}, gastos ${pesos(m.gastos)}"/>`; })}</svg>
    <details><summary>Ver como tabla</summary><table><thead><tr><th>Mes</th><th class="der">Ingresos</th><th class="der">Gastos</th></tr></thead><tbody>${datos.map((m) => html`<tr><td>${mes(m.mes)}</td><td class="der num">${pesos(m.ingresos)}</td><td class="der num">${pesos(m.gastos)}</td></tr>`)}</tbody></table></details>`;
}
function barrasCategoria(l, color, vacio) {
  if (!l.length) return html`<p class="vacio">${vacio}</p>`;
  const max = Math.max(...l.map((c) => c.monto)), total = l.reduce((s, c) => s + c.monto, 0);
  return html`<div class="barras">${l.map((c) => html`<div data-tip="${c.categoria}\n${plural(c.cantidad, 'movimiento', 'movimientos')}, ${porcentaje(c.monto, total)} del total"><div class="nom"><span>${c.categoria}</span><span class="num">${pesos(c.monto)}</span></div><div class="riel"><span style="width:${(c.monto * 100) / max}%;background:${color}"></span></div></div>`)}</div>`;
}
const tip = $('#tip');
function mostrarTip(el, x, y) { (dialogo.open ? dialogo : document.body).append(tip); tip.textContent = el.dataset.tip; tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - r.width - 8, Math.max(8, x + 12)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; }
document.addEventListener('pointermove', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) mostrarTip(el, e.clientX, e.clientY); else tip.hidden = true; });
document.addEventListener('focusin', (e) => { if (e.target.dataset?.tip) { const r = e.target.getBoundingClientRect(); mostrarTip(e.target, r.left, r.top + 40); } });
document.addEventListener('focusout', () => { tip.hidden = true; });

// ---------- Marco ----------
const VISTAS = { inicio: ['Inicio', vInicio], movimientos: ['Movimientos', vMovimientos], cuotas: ['Alumnos y cuotas', vCuotas], rendicion: ['Rendición', vRendicion], proyecciones: ['Proyecciones', vProyecciones], anios: ['Años', vAnios], historial: ['Historial', vHistorial], respaldos: ['Respaldos', vRespaldos], celular: ['Usar en el celular', vCelular], ajustes: ['Ajustes', vAjustes] };
let turno = 0;
async function mostrar() {
  if (!E.usuario) return;
  const [v, sub = ''] = location.hash.slice(1).split('/');
  const visibles = Object.entries(VISTAS).filter(([k]) => (esTesorero() || !['ajustes', 'respaldos', 'celular'].includes(k)) && (k !== 'celular' || (E.local && !E.movil)));
  const clave = visibles.some(([k]) => k === v) ? v : 'inicio';
  $('#app').innerHTML = html`<div class="marco"><div class="lado">
    <div class="curso">${E.config.curso}<small>${E.config.colegio}${E.anios.length > 1 ? '' : `, ${E.config.anio}`}</small>${E.anios.length > 1 ? html`<select id="anio" aria-label="Año que quieres ver">${opciones([...E.anios].reverse().map((p) => [p.anio, `${p.anio}: ${p.curso}`]), E.periodo.anio)}</select>` : ''}</div>
    <nav aria-label="Secciones">${visibles.map(([k, [t]]) => html`<a href="#${k}" ${k === clave ? new Crudo('aria-current="page"') : ''}>${t}</a>`)}</nav>
    <div class="pie"><div>${E.usuario.nombre}</div>${E.cursos.length > 1 ? html`<button type="button" data-hacer="cambiar-curso">Cambiar de curso</button> ` : ''}<button type="button" data-hacer="salir">Salir</button></div></div><div class="zona-main">${E.demo && html`<div class="demo">Estás probando con datos de ejemplo. Nada de esto afecta la tesorería real.</div>`}${E.periodo.estado === 'cerrado' && html`<div class="demo cerrado">El año ${E.periodo.anio} está cerrado: puedes consultarlo, pero no cambiarlo. <a href="#anios">Ver años</a></div>`}<main></main></div></div>`;
  const yo = ++turno, main = $('main');
  document.title = `${VISTAS[clave][0]} | Tesorería ${E.config.curso}`;
  try { const c = await VISTAS[clave][1](sub, main); if (yo === turno && c) { main.innerHTML = c; prepararMontos(main); } } catch (e) { if (yo === turno && E.usuario) main.innerHTML = html`<p class="error">${e.message}</p>`; }
}
async function elegirAnio(anio) { ANIO = sessionStorage.anio = anio; F = {}; P = null; E = await leer('/estado'); await mostrar(); }
document.addEventListener('change', (e) => { if (e.target.id === 'anio') elegirAnio(Number(e.target.value)); });
const cabecera = (t, ...acciones) => html`<div class="cab"><h1>${t}</h1><div class="fila">${acciones}</div></div>`;
const boton = (accion, texto, clase = '', id = '') => html`<button type="button" class="b ${clase}" data-hacer="${accion}" data-id="${id}">${texto}</button>`;
const registrar = () => edita('tesorero', 'ayudante') && html`${boton('nuevo-ingreso', 'Registrar ingreso', 'p')}${boton('nuevo-gasto', 'Registrar gasto', 'p')}`;

// ---------- Inicio ----------
async function vInicio() {
  const r = await leer('/resumen');
  const avisos = [], p = E.periodo;
  if (esTesorero() && p.ultimo && Number(E.hoy.slice(0, 4)) > p.anio) avisos.push(html`<li><span>Ya comenzó ${p.anio + 1}. Cuando termines con ${p.anio}, pasa al año siguiente.</span><a href="#anios">Ir a Años</a></li>`);
  if (r.sin_respaldo) avisos.push(html`<li><span>${plural(r.sin_respaldo, 'gasto no tiene', 'gastos no tienen')} comprobante adjunto.</span><a href="#movimientos/sin-comprobante">Ver cuáles</a></li>`);
  if (r.cuotas.vencido) avisos.push(html`<li><span>${plural(r.cuotas.con_deuda, 'alumno tiene', 'alumnos tienen')} cuotas vencidas por ${pesos(r.cuotas.vencido)}.</span><a href="#cuotas">Ver estado de cuotas</a></li>`);
  for (const d of r.cuotas.deudas) if (d.pendiente) avisos.push(html`<li><span>Cuotas impagas año ${d.anio}: ${pesos(d.pendiente)}, de ${plural(d.alumnos, 'alumno', 'alumnos')}.</span><a href="#cuotas">Ver quiénes</a></li>`);
  if (E.movil) { if (esTesorero() && r.respaldo.pendientes) avisos.push(html`<li><span>${plural(r.respaldo.pendientes, 'cambio está solo', 'cambios están solo')} en este celular.</span><a href="${enCurso('/api/respaldo.zip')}" download>Hacer backup</a></li>`); }
  else if (r.respaldo.error || r.respaldo.extra_error) avisos.push(html`<li><span>El último respaldo no se pudo completar.</span>${esTesorero() && html`<a href="#respaldos">Revisar respaldo</a>`}</li>`);
  else if (esTesorero() && !r.respaldo.extra && !E.demo) avisos.push(html`<li><span>Los respaldos están solo en este computador. Agrega una segunda carpeta, como un pendrive o Google Drive.</span><a href="#respaldos">Elegir carpeta</a></li>`);
  if (esTesorero() && !r.cuotas.alumnos) avisos.unshift(html`<li><span>Para cobrar cuotas, primero agrega la lista de alumnos.</span><a href="#cuotas/personas">Agregar alumnos</a></li>`);
  return html`${cabecera('Fondo del curso', registrar(), esTesorero() && html`<a class="b" href="${enCurso('/api/respaldo.zip')}" download>Hacer backup</a>`)}
    <section class="hoja" aria-label="Saldo"><div>${p.ultimo ? 'Saldo disponible hoy' : `Saldo final de ${p.anio}`}</div><div class="saldo ${r.saldo < 0 ? 'neg' : ''}">${pesos(r.saldo)}</div>
      <dl class="cuenta"><div><dt>Saldo inicial ${r.anio}</dt><dd class="num">${pesos(r.saldo_inicial)}</dd></div><div><dt>Ingresos ${r.anio}</dt><dd class="num">${pesos(r.total_ingresos)}</dd></div><div><dt>Gastos ${r.anio}</dt><dd class="num">${pesos(r.total_gastos)}</dd></div><div><dt>Cuotas por cobrar</dt><dd class="num">${pesos(r.cuotas.pendiente)}</dd></div></dl></section>
    ${avisos.length ? html`<ul class="pendientes">${avisos}</ul>` : ''}
    <div class="dos"><section class="bloque"><h2>Ingresos y gastos de ${r.anio}</h2>${graficoMeses(r.meses)}</section>
      <section class="bloque"><h2>En qué se ha gastado</h2>${barrasCategoria(r.gastos, 'var(--gasto)', 'Aún no hay gastos este año.')}</section></div>
    <section class="bloque"><div class="fila entre"><h2>Últimos movimientos</h2><a href="#movimientos">Ver todos</a></div>${tablaMov(r.ultimos)}</section>`;
}
// Celda de comprobantes: abre las boletas directo desde la lista.
function celdaComprobante(m) {
  if (m.estado === 'anulado') return html`<span class="ficha mal">Anulado</span>`;
  if (m.comprobantes) return html`<button type="button" class="b chico" data-hacer="ver-boletas" data-id="${m.id}">${m.comprobantes === 1 ? 'Ver comprobante' : `Ver ${m.comprobantes} comprobantes`}</button>`;
  if (m.tipo !== 'gasto') return '';
  return edita('tesorero', 'ayudante') ? html`<button type="button" class="b chico falta" data-hacer="ver-movimiento" data-id="${m.id}">Falta, adjuntar</button>` : html`<span class="ficha ojo">Falta</span>`;
}
function tablaMov(l, vacio, elegir = false) {
  vacio ??= 'Todavía no hay movimientos. Registra el primer ingreso para comenzar.';
  if (!l.length) return html`<p class="vacio">${vacio}</p>`;
  return html`<div class="rueda"><table class="movs"><thead><tr><th class="c-num">N°</th><th class="c-fecha">Fecha</th><th class="c-det">Detalle</th><th class="c-comp">Comprobante</th><th class="c-ing der">Ingreso</th><th class="c-gas der">Gasto</th><th class="c-sal der">Saldo</th></tr></thead><tbody>
    ${l.map((m) => html`<tr class="clic ${m.estado === 'anulado' ? 'anulado' : ''}" data-hacer="ver-movimiento" data-id="${m.id}"><td class="num c-num">${elegir && casilla(m.id, `el movimiento N° ${m.id}`, m.estado === 'vigente' && !m.es_inicial)}<span>${m.id}</span></td><td class="num c-fecha">${fecha(m.fecha)}</td>
      <td class="c-det"><button type="button" class="enlace" data-hacer="ver-movimiento" data-id="${m.id}">${m.descripcion}${m.es_cuota ? ` de ${m.persona}` : ''}</button><div class="suave">${m.categoria}. ${m.contraparte}${!m.es_cuota && m.alcance !== 'curso' ? `. Para ${m.persona ?? m.grupo}` : ''}</div></td>
      <td class="c-comp">${celdaComprobante(m)}</td>
      <td class="der num c-ing">${m.tipo === 'ingreso' && pesos(m.monto)}</td><td class="der num c-gas">${m.tipo === 'gasto' && pesos(m.monto)}</td><td class="der num c-sal">${m.saldo === null || m.saldo === undefined ? '' : pesos(m.saldo)}</td></tr>`)}</tbody></table></div>`;
}

// ---------- Movimientos ----------
let F = {};
async function vMovimientos(sub, main) {
  const cats = await leer('/categorias');
  if (sub === 'sin-comprobante') F = { sin: true, tipo: 'gasto' };
  main.innerHTML = html`${cabecera('Movimientos', registrar())}
    <form class="bloque filtros" id="filtros" style="margin-top:0">${campo('Desde', html`<input type="date" name="desde" value="${F.desde}">`)}${campo('Hasta', html`<input type="date" name="hasta" value="${F.hasta}">`)}
      ${campo('Tipo', html`<select name="tipo">${opciones([['', 'Todos'], ['ingreso', 'Ingresos'], ['gasto', 'Gastos']], F.tipo)}</select>`)}
      ${campo('Categoría', html`<select name="categoria">${opciones([['', 'Todas'], ...cats.map((c) => [c.id, `${c.nombre} (${c.tipo})`])], F.categoria)}</select>`)}
      ${campo('Buscar', html`<input type="search" name="q" value="${F.q}" placeholder="Nombre, detalle o monto">`)}
      <button type="button" class="b mas-filtros" data-hacer="filtros" aria-expanded="${F.desde || F.hasta || F.tipo || F.categoria || F.sin || F.anulados ? 'true' : 'false'}">Filtrar por fecha, tipo o categoría</button>
      <label class="marca"><input type="checkbox" name="sin" value="1" ${marcado(F.sin)}>Sin comprobante</label><label class="marca"><input type="checkbox" name="anulados" value="1" ${marcado(F.anulados)}>Mostrar anulados</label></form>
    <section class="bloque" id="resultado" data-lote></section>`;
  let n = 0;
  const cargar = async () => {
    const yo = ++n;
    F = Object.fromEntries([...new FormData($('#filtros'))].filter(([, v]) => v));
    const z = $('#resultado');
    try {
      const { sin, ...f } = F;
      const c = await leer('/movimientos?' + new URLSearchParams(f));
      if (yo !== n || !z.isConnected) return;
      const l = c.filas.filter((m) => !sin || (!m.comprobantes && m.estado === 'vigente'));
      const s = (t) => l.filter((m) => m.tipo === t && m.estado === 'vigente' && !m.es_inicial).reduce((x, m) => x + m.monto, 0);
      z.innerHTML = html`<p class="suave">Saldo inicial ${E.periodo.anio}: ${pesos(E.periodo.saldo_inicial)}${E.periodo.viene_de && `, que viene de ${E.periodo.viene_de}`}. ${plural(l.length, 'movimiento', 'movimientos')}. Ingresos: ${pesos(s('ingreso'))}. Gastos: ${pesos(s('gasto'))}. Los más recientes van primero.</p>${l.some((m) => m.estado === 'vigente' && !m.es_inicial) ? barraLote('movimientos', [['anular', 'Anular', 'peligro'], ['categoria', 'Cambiar categoría']]) : ''}${tablaMov(l.reverse(), 'Ningún movimiento coincide con estos filtros.', true)}`;
    } catch (e) { z.innerHTML = html`<p class="error">${e.message}</p>`; }
  };
  $('#filtros').addEventListener('input', () => { clearTimeout(cargar.t); cargar.t = setTimeout(cargar, 200); });
  $('#filtros').addEventListener('submit', (e) => { e.preventDefault(); cargar(); });
  await cargar();
  if (['gasto', 'ingreso'].includes(sub) && edita('tesorero', 'ayudante')) { history.replaceState(null, '', '#movimientos'); await formMovimiento(sub); }
}

async function formMovimiento(tipo, previo = null, inicial = {}) {
  const [cats, personas, grupos, est] = await Promise.all([leer('/categorias'), leer('/personas'), leer('/grupos'), leer('/alumnos')]);
  const m = previo ?? { fecha: E.hoy, forma_pago: 'Transferencia', alcance: 'curso', ...inicial };
  const propias = cats.filter((c) => c.tipo === tipo && (c.activa || c.nombre === m.categoria) && (c.nombre !== 'Saldo inicial' || c.nombre === m.categoria) && (c.nombre !== 'Otros' || previo));
  const hayOtros = !previo && !cats.some((c) => c.tipo === tipo && c.nombre === 'Otros' && !c.activa);
  const cuota = propias.find((c) => c.es_cuota)?.nombre;
  const deudas = (id) => (est.alumnos.find((a) => a.id === id)?.deudas ?? []).filter((d) => d.pendiente || d.anio === m.cuota_anio);
  const alumnos = personas.filter((p) => p.tipo === 'alumno' && (p.activo || p.id === m.persona_id || deudas(p.id).length));
  const otros = personas.filter((p) => p.activo || p.id === m.persona_id);
  const tipos = { alumno: 'Alumnos', apoderado: 'Apoderados', profesor: 'Profesores' };
  const c = abrir(previo ? `Corregir movimiento N° ${previo.id}` : `Registrar ${tipo}${E.anios.length > 1 ? ` en ${E.periodo.anio}` : ''}`, html`<form class="cuerpo" style="padding:0"><div class="rejilla">
    ${campo('Monto en pesos', html`<input class="monto" name="monto" value="${m.monto}" required placeholder="0">`)}${campo('Fecha', html`<input type="date" name="fecha" value="${m.fecha}" max="${E.hoy}" required>`)}
    ${campo('Categoría', html`<select name="categoria" required>${opciones([['', 'Elige una categoría'], ...propias.map((x) => [x.nombre, x.nombre]), ...(hayOtros ? [['Otros', 'Otros (escribir el nombre)']] : []), ['*', 'Crear una categoría nueva']], m.categoria)}</select>`, hayOtros ? '¿No está en la lista? Elige Otros y escribe su nombre.' : '')}
    ${campo('Forma de pago', html`<select name="forma_pago">${opciones(E.formas_pago.map((x) => [x, x]), m.forma_pago)}</select>`)}
    ${hayOtros ? html`<div data-si="otros" class="todo">${campo(`Nombre del ${tipo}`, html`<input name="otro_nombre" maxlength="100" placeholder="${tipo === 'gasto' ? 'Por ejemplo: reparación del proyector' : 'Por ejemplo: aporte del centro de padres'}">`, 'Aparecerá con este nombre en Movimientos y en la rendición.')}</div>` : ''}
    <div data-si="otra" class="todo">${campo('Nombre de la nueva categoría', html`<input name="categoria_nueva" maxlength="60">`)}</div>
    <div data-si="cuota" class="todo rejilla">${campo('Alumno', html`<select name="alumno_id">${opciones([['', 'Elige un alumno'], ...alumnos.map((x) => [x.id, x.nombre])], m.persona_id)}</select>`)}
      ${campo('Apoderado que paga', html`<select name="apoderado_id"></select>`)}<div data-si="deuda" class="todo">${campo('Qué cuotas paga', html`<select name="cuota_anio"></select>`)}</div><div class="todo suave" data-deuda></div></div>
    ${campo(html`<span data-rotulo>Descripción</span>`, html`<input name="descripcion" value="${m.descripcion}" maxlength="300" placeholder="${tipo === 'gasto' ? 'Por ejemplo: torta para la convivencia' : 'Por ejemplo: rifa de mayo'}">`, '', 'todo')}
    <div data-si="normal" class="todo rejilla">${campo(tipo === 'gasto' ? 'Proveedor o beneficiario' : 'Origen', html`<input name="contraparte" value="${m.es_cuota ? '' : m.contraparte}" maxlength="120" placeholder="${tipo === 'gasto' ? 'A quién se le pagó' : 'De dónde viene el dinero'}">`)}
      ${campo('Corresponde a', html`<select name="alcance">${opciones([['curso', 'Todo el curso'], ['grupo', 'Un grupo'], ['persona', 'Una persona']], m.es_cuota ? 'curso' : m.alcance)}</select>`)}
      <div data-si="persona" class="todo">${campo('Persona', html`<select name="persona_id"><option value="">Elige una persona</option>${Object.entries(tipos).map(([k, t]) => html`<optgroup label="${t}">${opciones(otros.filter((p) => p.tipo === k).map((p) => [p.id, p.nombre]), m.persona_id)}</optgroup>`)}</select>`)}</div>
      <div data-si="grupo" class="todo">${campo('Grupo', html`<select name="grupo_id">${opciones([['', 'Elige un grupo'], ...grupos.filter((g) => g.activo || g.id === m.grupo_id).map((g) => [g.id, g.nombre])], m.grupo_id)}</select>`, grupos.length ? '' : 'Los grupos se crean en Alumnos y cuotas, pestaña Personas y grupos.')}</div></div>
    ${previo ? campo('Motivo de la corrección', html`<input name="motivo" required maxlength="300">`, 'El valor anterior y el motivo quedan en el historial.', 'todo')
      : html`<div class="todo archivos">${selector('Comprobantes', 'Boletas, vouchers, pasajes u otros. Quedarán vinculados a este movimiento. Puedes agregarlos después.')}</div>`}
    </div><div data-negativo></div>${botones(previo ? 'Guardar corrección' : tipo === 'ingreso' ? 'Guardar ingreso' : 'Guardar gasto')}</form>`);
  const f = $('form', c), x = f.elements;
  const pendientes = previo ? [] : prepararSelector(f);
  permitirNegativo(f);
  let mostrado = null;
  const refrescar = () => {
    const esCuota = x.categoria.value && x.categoria.value === cuota;
    const esOtros = hayOtros && x.categoria.value === 'Otros';
    const ver = { otros: esOtros, otra: x.categoria.value === '*', cuota: esCuota, normal: !esCuota, persona: x.alcance.value === 'persona', grupo: x.alcance.value === 'grupo' };
    $$('[data-si]', f).forEach((n) => { n.hidden = !ver[n.dataset.si]; });
    if (hayOtros) x.otro_nombre.required = esOtros;
    $('[data-rotulo]', f).textContent = esOtros ? 'Detalle' : 'Descripción';
    x.descripcion.placeholder = esCuota ? 'Opcional' : esOtros ? 'Opcional: para qué fue, quién lo pidió, cantidad' : tipo === 'gasto' ? 'Por ejemplo: torta para la convivencia' : 'Por ejemplo: rifa de mayo';
    x.descripcion.required = !esCuota && !esOtros; x.descripcion.maxLength = esOtros ? 190 : 300; x.contraparte.required = !esCuota; x.alumno_id.required = !!esCuota; x.categoria_nueva.required = ver.otra;
    const al = alumnos.find((a) => a.id === Number(x.alumno_id.value));
    const antes = x.apoderado_id.value || m.apoderado_id;
    const aps = al ? personas.filter((p) => al.apoderados.includes(p.id) || (p.id === m.apoderado_id && al.id === m.persona_id)) : [];
    x.apoderado_id.innerHTML = html`${opciones(aps.length ? aps.map((p) => [p.id, p.nombre]) : [['', al ? 'Este alumno no tiene apoderado' : 'Elige primero al alumno']], antes)}`;
    const e = al && est.alumnos.find((a) => a.id === al.id);
    const ds = al ? deudas(al.id) : [];
    if (al?.id !== mostrado) {
      mostrado = al?.id;
      x.cuota_anio.innerHTML = html`${opciones([['', `Cuotas ${E.periodo.anio}${e?.pendiente ? `, debe ${pesos(e.pendiente)}` : ''}`], ...ds.map((d) => [d.anio, `Cuotas impagas año ${d.anio}, debe ${pesos(d.pendiente)}`])], m.persona_id === al?.id && previo ? m.cuota_anio : e?.pendiente ? '' : ds[0]?.anio)}`;
    }
    $('[data-si=deuda]', f).hidden = !ds.length;
    $('[data-deuda]', f).textContent = !al ? '' : x.cuota_anio.value ? `El pago se descuenta de lo que quedó debiendo en ${x.cuota_anio.value} y no de las cuotas de ${E.periodo.anio}.` : !aps.length ? 'Agrega su apoderado en Alumnos y cuotas para poder registrar el pago.' : !e?.pendiente ? 'No tiene cuotas pendientes. El pago quedará a su favor.' : `Debe ${pesos(e.pendiente)}${e.vencido ? `, de los cuales ${pesos(e.vencido)} están vencidos` : ''}. El pago cubre primero la cuota más antigua.`;
  };
  f.addEventListener('change', refrescar); refrescar();
  if (!previo) x.monto.focus();
  let creado = 0;
  alEnviar(f, async (d) => {
    const esCuota = d.categoria === cuota;
    const datos = { tipo, fecha: d.fecha, monto: numeroDe(d.monto), categoria: d.categoria === '*' ? d.categoria_nueva : d.categoria, forma_pago: d.forma_pago, descripcion: hayOtros && d.categoria === 'Otros' ? [d.otro_nombre.trim(), d.descripcion.trim()].filter(Boolean).join(': ') : d.descripcion, contraparte: d.contraparte, alcance: d.alcance,
      persona_id: Number(esCuota ? d.alumno_id : d.persona_id) || null, grupo_id: Number(d.grupo_id) || null, apoderado_id: Number(d.apoderado_id) || null, cuota_anio: esCuota ? Number(d.cuota_anio) || null : null, ...conNegativo(d) };
    if (previo) { await api('PUT', '/movimientos/' + previo.id, { ...datos, motivo: d.motivo, version: previo.version }); avisar('Corrección guardada'); await mostrar(); return verMovimiento(previo.id); }
    creado = (await api('POST', '/movimientos', datos)).id;
    const fallas = await subir(creado, pendientes);
    await mostrar();
    if (fallas.length) { await verMovimiento(creado); avisar('El movimiento se guardó, pero faltan archivos: ' + fallas.join(' ')); } else { cerrar(); avisar(tipo === 'ingreso' ? 'Ingreso guardado' : 'Gasto guardado'); }
  });
}
// Selector de comprobantes. En celulares ofrece además la cámara.
const selector = (titulo, ayuda) => html`<div class="campo selector"><span>${titulo}</span><div class="fila"><label class="b chico camara">Tomar foto<input type="file" accept="image/*" capture="environment" data-archivo></label><label class="b chico">Elegir archivos<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.heic,.doc,.docx,.xls,.xlsx,.xml,.txt,image/*" data-archivo></label></div><small>${ayuda}</small><ul class="lista minis"></ul></div>`;
function prepararSelector(raiz) {
  const lista = [], ul = $('.minis', raiz);
  const pintar = () => {
    $$('img', ul).forEach((i) => URL.revokeObjectURL(i.src));
    ul.innerHTML = html`${lista.map((a, i) => html`<li class="fila entre"><span class="fila">${a.type.startsWith('image/') && html`<img alt="" src="${URL.createObjectURL(a)}">`}<span>${a.name}</span></span><button type="button" class="enlace" data-quitar="${i}">Quitar</button></li>`)}`;
  };
  raiz.addEventListener('change', (e) => { if (!e.target.matches('[data-archivo]')) return; lista.push(...e.target.files); e.target.value = ''; pintar(); });
  ul.addEventListener('click', (e) => { const b = e.target.closest('[data-quitar]'); if (b) { lista.splice(Number(b.dataset.quitar), 1); pintar(); } });
  return lista;
}
// Las fotos grandes se reducen antes de subir: se leen igual y ocupan mucho menos.
async function aligerar(a) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(a.type) || a.size < 1_500_000) return a;
  try {
    const m = await createImageBitmap(a), k = Math.min(1, 2200 / Math.max(m.width, m.height)), c = document.createElement('canvas');
    c.width = Math.round(m.width * k); c.height = Math.round(m.height * k);
    c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    return b && b.size < a.size ? new File([b], a.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : a;
  } catch { return a; }
}
async function verBoletas(id) {
  const m = await leer('/movimientos/' + id), l = m.archivos.filter((a) => !a.retirado);
  const c = abrir(`Comprobantes del ${m.tipo} N° ${m.id}`, html`<p>${m.descripcion}, ${pesos(m.monto)}, ${fecha(m.fecha)}</p>
    ${l.map((a) => html`<figure class="boleta">${a.mime.startsWith('image/') ? html`<img ${fuente(`/api/comprobantes/${a.id}`)} alt="${a.nombre}">` : a.mime === 'application/pdf' && !E.movil ? html`<iframe src="${enCurso(`/api/comprobantes/${a.id}`)}" title="${a.nombre}"></iframe>` : html`<p class="suave">${E.movil ? 'Toca Descargar para abrirlo o enviarlo.' : 'Este tipo de archivo se abre al descargarlo.'}</p>`}
      <figcaption class="fila entre"><span>${a.nombre}</span><span class="fila">${!E.movil && /^(image|application\/pdf)/.test(a.mime) && html`<a href="${enCurso(`/api/comprobantes/${a.id}`)}" target="_blank" rel="noopener">Abrir aparte</a>`}<a href="${enCurso(`/api/comprobantes/${a.id}?descargar=1`)}" download>Descargar</a></span></figcaption></figure>`)}
    <div class="acciones">${boton('ver-movimiento', 'Ver el movimiento', '', m.id)}</div>`, { ancho: true });
  $$('.boleta img', c).forEach((i) => i.addEventListener('error', () => { i.replaceWith(Object.assign(document.createElement('p'), { className: 'suave', textContent: 'Este navegador no puede mostrar la foto. Descárgala para verla.' })); }));
}
async function subir(id, archivos) {
  const fallas = [];
  for (const original of archivos) {
    const a = await aligerar(original);
    try { if (a.size > 20 * 1024 * 1024) throw new Error('supera los 20 MB.'); await api('POST', `/movimientos/${id}/comprobantes`, a, { 'X-Nombre': encodeURIComponent(a.name) }); } catch (e) { fallas.push(`${a.name}: ${e.message}`); }
  }
  return fallas;
}
const CAMPOS = { fecha: 'Fecha', monto: 'Monto', categoria: 'Categoría', forma_pago: 'Forma de pago', descripcion: 'Descripción', contraparte: 'Origen o proveedor', alcance: 'Corresponde a', persona: 'Persona', grupo: 'Grupo', apoderado: 'Apoderado', nombre: 'Nombre', telefono: 'Teléfono', correo: 'Correo', activo: 'Activo', activa: 'Activa', vencimiento: 'Vencimiento', estado: 'Estado', apoderados: 'Apoderados', rol: 'Perfil', curso: 'Curso', colegio: 'Colegio', anio: 'Año', respaldo_extra: 'Segunda carpeta de respaldo', cuotas_futuras_eximidas: 'Cuotas futuras eximidas', cuotas_quitadas: 'Cuotas quitadas', integrantes: 'Integrantes', cuota_anio: 'Paga cuotas impagas del año', saldo: 'Saldo', saldo_inicial: 'Saldo inicial', saldo_final: 'Saldo final', tipo: 'Tipo', alumno: 'Alumno', cuota: 'Cuota', alumnos: 'Alumnos', retirado: 'Retirado' };
const valor = (k, v) => (v === null || v === undefined || v === '' ? 'vacío' : ['monto', 'saldo', 'saldo_inicial', 'saldo_final'].includes(k) ? pesos(v) : ['fecha', 'vencimiento'].includes(k) ? fecha(v) : ['activo', 'activa', 'retirado'].includes(k) ? (v ? 'sí' : 'no') : Array.isArray(v) ? v.join(', ') || 'ninguno' : v);
function cambios(h) {
  const a = h.antes ?? {}, d = h.despues ?? {};
  const k = Object.keys(CAMPOS).filter((c) => c in d && JSON.stringify(a[c]) !== JSON.stringify(d[c]) && (h.antes || !['', null].includes(d[c])));
  return k.map((c) => `${CAMPOS[c]}: ${h.antes && c in a ? `${valor(c, a[c])} cambió a ${valor(c, d[c])}` : valor(c, d[c])}`).join('. ');
}
const HECHO = { crear: 'Creó', corregir: 'Corrigió', anular: 'Anuló', eliminar: 'Eliminó', 'quitar del año': 'Quitó del año', definir: 'Definió', cerrar: 'Cerró', reabrir: 'Reabrió', quitar: 'Quitó', adjuntar: 'Adjuntó', retirar: 'Retiró', ajustar: 'Ajustó', configurar: 'Configuró', descargar: 'Descargó', recuperar: 'Recuperó', 'corregir y cambiar clave': 'Cambió la clave de' };

async function verMovimiento(id) {
  const m = await leer('/movimientos/' + id), vig = m.estado === 'vigente';
  abrir(`${m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'} N° ${m.id}`, html`<div class="fila entre"><div class="num" style="font-size:2.2rem;color:var(--marino)">${pesos(m.monto)}</div>${!vig && html`<span class="ficha mal">Anulado</span>`}</div>
    <dl class="datos"><dt>Fecha</dt><dd>${fecha(m.fecha)}</dd><dt>Categoría</dt><dd>${m.categoria}</dd><dt>Descripción</dt><dd>${m.descripcion}</dd><dt>${m.tipo === 'ingreso' ? 'Origen' : 'Proveedor o beneficiario'}</dt><dd>${m.contraparte}</dd>
      <dt>Corresponde a</dt><dd>${m.alcance === 'curso' ? 'Todo el curso' : m.persona ?? m.grupo}</dd>${m.cuota_anio ? html`<dt>Cubre</dt><dd>Cuotas impagas año ${m.cuota_anio}</dd>` : ''}<dt>Forma de pago</dt><dd>${m.forma_pago}</dd><dt>Registrado por</dt><dd>${m.creado_por_nombre}, ${momento(m.creado_en)}</dd>
      ${!vig && html`<dt>Anulado por</dt><dd>${m.anulado_por_nombre}, ${momento(m.anulado_en)}. ${m.anulado_motivo}</dd>`}${m.negativo_autorizado ? html`<dt>Saldo negativo</dt><dd>Autorizado. ${m.negativo_motivo}</dd>` : ''}</dl>
    <section><h3>Comprobantes</h3>${m.archivos.length ? html`<ul class="lista">${m.archivos.map((a) => html`<li class="fila entre"><span>${a.nombre} <span class="suave">${Math.ceil(a.tamano / 1024).toLocaleString('es-CL')} KB, ${a.subido_por}</span>${a.retirado ? html` <span class="ficha">Retirado: ${a.retirado_motivo}</span>` : ''}</span>
        <span class="fila">${E.movil ? a.mime.startsWith('image/') && html`<button type="button" class="enlace" data-hacer="ver-boletas" data-id="${m.id}">Ver</button>` : /^(image|application\/pdf)/.test(a.mime) && html`<a href="${enCurso(`/api/comprobantes/${a.id}`)}" target="_blank" rel="noopener">Ver</a>`}<a href="${enCurso(`/api/comprobantes/${a.id}?descargar=1`)}" download>Descargar</a>${!a.retirado && edita('tesorero') && html`<button type="button" class="enlace" data-hacer="retirar" data-id="${a.id}" data-mov="${m.id}">Retirar</button>`}</span></li>`)}</ul>` : html`<p class="suave">No tiene comprobantes adjuntos.</p>`}
      ${vig && edita('tesorero', 'ayudante') && html`<div class="archivos" style="margin-top:.8rem">${selector('Agregar comprobantes', 'Se guardan apenas los eliges.')}</div>`}<p class="error" id="error-archivos" role="alert" hidden></p></section>
    <section><h3>Historial de este movimiento</h3><ul class="lista">${m.historial.map((h) => html`<li><strong>${HECHO[h.accion]}</strong> ${h.usuario}, ${momento(h.fecha_hora)}${h.motivo && html`<div>Motivo: ${h.motivo}</div>`}${h.accion === 'corregir' && html`<div class="suave">${cambios(h)}</div>`}</li>`)}</ul></section>
    ${vig && edita('tesorero') && html`<div class="acciones">${m.es_inicial ? boton('saldo-inicial', 'Corregir saldo inicial', '', E.periodo.anio) : html`${boton('anular', 'Anular', 'peligro', m.id)}${boton('corregir', 'Corregir', '', m.id)}`}</div>`}`);
  $('.selector', dialogo)?.addEventListener('change', async (e) => {
    const lista = [...e.target.files], n = lista.length;
    if (!n) return;
    $$('input', e.currentTarget).forEach((i) => { i.disabled = true; });
    const fallas = await subir(m.id, lista);
    await verMovimiento(m.id);
    if (fallas.length) { const z = $('#error-archivos'); z.textContent = fallas.join(' '); z.hidden = false; } else avisar(plural(n, 'comprobante agregado', 'comprobantes agregados'));
    mostrar();
  });
}

// ---------- Alumnos y cuotas ----------
const SIGNO = { pagada: '✓', parcial: '½', vencida: '!', 'por vencer': '·', exenta: '–' };
const ESTILO = { pagada: 'bien', parcial: 'ojo', vencida: 'mal' };
async function vCuotas(sub) {
  const pest = html`<div class="pestanas">${[['', 'Estado por alumno'], ['definidas', 'Cuotas definidas'], ['personas', 'Personas y grupos']].map(([k, t]) => html`<a href="#cuotas${k && '/' + k}" ${k === sub ? new Crudo('aria-current="page"') : ''}>${t}</a>`)}</div>`;
  if (sub === 'definidas') return vDefinidas(pest);
  if (sub === 'personas') return vPersonas(pest);
  const e = await leer('/alumnos');
  return html`${cabecera('Alumnos y cuotas', edita('tesorero', 'ayudante') && boton('pago', 'Registrar pago de cuota', 'p'))}${pest}<section class="bloque" style="margin-top:0;border-top:0">
    ${e.alumnos.length ? html`<p>Se ha cobrado ${pesos(e.pagado - e.a_favor)} de ${pesos(e.total)}. Faltan ${pesos(e.pendiente)}, de los cuales ${pesos(e.vencido)} están vencidos.</p>${e.deudas.map((d) => html`<p><strong>Cuotas impagas año ${d.anio}: ${pesos(d.pendiente)}</strong>${d.pagado ? `. Este año se han recuperado ${pesos(d.pagado)}` : ''}.</p>`)}
    <div class="leyenda">${Object.entries(SIGNO).map(([k, s]) => html`<span><span class="cel ${k.replace(' ', '-')}">${s}</span>${k[0].toUpperCase() + k.slice(1)}</span>`)}</div>
    <div class="rueda"><table><thead><tr><th>Alumno</th><th>Cuotas</th><th class="der">Pagado</th><th class="der">Pendiente</th><th class="der">Vencido</th>${e.deudas.length ? html`<th class="der">Años anteriores</th>` : ''}</tr></thead><tbody>${e.alumnos.map((a) => html`<tr class="clic" data-hacer="ver-alumno" data-id="${a.id}"><td><button type="button" class="enlace" data-hacer="ver-alumno" data-id="${a.id}">${a.nombre}</button>${!a.activo && html` <span class="ficha">Retirado</span>`}</td>
      <td>${a.cargos.map((c) => html`<span class="cel ${c.estado.replace(' ', '-')}" role="img" aria-label="${c.nombre}: ${c.estado}" data-tip="${c.nombre}\n${c.estado}, vence el ${fecha(c.vencimiento)}\nPagado ${pesos(c.cubierto)} de ${pesos(c.monto)}">${SIGNO[c.estado]}</span>`)}</td>
      <td class="der num">${pesos(a.pagado)}${a.a_favor ? html`<div class="suave">${pesos(a.a_favor)} a favor</div>` : ''}</td><td class="der num">${pesos(a.pendiente)}</td><td class="der num">${pesos(a.vencido)}</td>${e.deudas.length ? html`<td class="der">${a.deudas.filter((d) => d.pendiente).map((d) => html`<div>Cuotas impagas año ${d.anio}: <span class="num">${pesos(d.pendiente)}</span></div>`)}</td>` : ''}</tr>`)}</tbody>
      <tfoot><tr><td>Total</td><td></td><td class="der num">${pesos(e.pagado)}</td><td class="der num">${pesos(e.pendiente)}</td><td class="der num">${pesos(e.vencido)}</td>${e.deudas.length ? html`<td class="der num">${pesos(e.deuda_anterior)}</td>` : ''}</tr></tfoot></table></div>`
    : html`<div class="vacio"><p>Agrega primero la lista de alumnos y luego define las cuotas del año.</p>${edita('tesorero') && html`<a class="b p" href="#cuotas/personas">Agregar alumnos</a>`}</div>`}</section>`;
}
async function vDefinidas(pest) {
  const l = await leer('/cuotas');
  return html`${cabecera('Alumnos y cuotas', edita('tesorero') && boton('nueva-cuota', 'Definir cuotas', 'p'))}${pest}<section class="bloque" data-lote style="margin-top:0;border-top:0">${l.length ? html`${barraLote('cuotas', [['eliminar', 'Eliminar', 'peligro'], ['anular', 'Anular'], ['monto', 'Cambiar monto']])}<div class="rueda"><table><thead><tr><th>Cuota</th><th>Vence</th><th class="der">Monto</th><th class="der">Cobrado</th><th class="der">Esperado</th><th>Alumnos al día</th><th></th></tr></thead><tbody>
    ${l.map((c) => html`<tr class="${c.estado === 'anulada' ? 'anulado' : ''}"><td>${casilla(c.id, `${c.nombre}, ${fecha(c.vencimiento)}`)}${c.nombre}</td><td class="num">${fecha(c.vencimiento)}</td><td class="der num">${pesos(c.monto)}</td><td class="der num">${pesos(c.recaudado)}</td><td class="der num">${pesos(c.esperado)}</td><td>${c.estado === 'anulada' ? html`<span class="ficha mal">Anulada</span>` : `${c.pagadas} de ${c.alumnos}`}</td><td class="der">${edita('tesorero') && html`<div class="de-persona">${c.estado === 'vigente' ? boton('editar-cuota', 'Corregir', 'chico', c.id) : ''}${boton('eliminar-cuota', 'Eliminar', 'chico peligro', c.id)}</div>`}</td></tr>`)}</tbody></table></div>`
    : html`<p class="vacio">Aún no hay cuotas. Puedes crear las de todo el año en un solo paso.</p>`}</section>`;
}
async function vPersonas(pest) {
  const [p, g] = await Promise.all([leer('/personas'), leer('/grupos')]);
  const nom = new Map(p.map((x) => [x.id, x.nombre]));
  const ed = (x) => edita('tesorero') && accionesPersona(x);
  const tabla = (tipo, titulo, vacio) => { const l = p.filter((x) => x.tipo === tipo); return html`<h2 style="margin-top:1.4rem">${titulo} (${l.filter((x) => x.activo).length})</h2>${l.length ? html`<div data-lote>${barraLote('personas', [['eliminar', 'Eliminar', 'peligro'], ['baja', 'Dar de baja'], ...(l.some((x) => !x.activo) ? [['reactivar', 'Reactivar']] : [])])}<div class="rueda"><table><thead><tr><th>Nombre</th>${tipo === 'alumno' ? html`<th>Apoderados</th>` : html`<th>Teléfono</th><th>Correo</th>`}<th></th></tr></thead><tbody>${l.map((x) => html`<tr><td>${casilla(x.id, x.nombre)}${x.nombre}${!x.activo && html` <span class="ficha">Inactivo</span>`}</td>${tipo === 'alumno' ? html`<td>${x.apoderados.length ? x.apoderados.map((i) => nom.get(i)).join(', ') : html`<span class="ficha ojo">Sin apoderado</span>`}</td>` : html`<td>${x.telefono}</td><td>${x.correo}</td>`}<td class="der">${ed(x)}</td></tr>`)}</tbody></table></div></div>` : html`<p class="suave">${vacio}</p>`}`; };
  return html`${cabecera('Alumnos y cuotas', edita('tesorero') && html`${boton('importar', 'Pegar lista desde Excel', 'p')}${boton('nueva-persona', 'Agregar persona')}${boton('nuevo-grupo', 'Crear grupo')}`)}${pest}<section class="bloque" style="margin-top:0;border-top:0">
    ${tabla('alumno', 'Alumnos', 'Pega la lista desde Excel o agrégalos uno por uno.')}${tabla('apoderado', 'Apoderados', 'Se crean junto con cada alumno.')}${tabla('profesor', 'Profesores', 'Agrégalos para asociarles regalos.')}
    <h2 style="margin-top:1.4rem">Grupos</h2>${g.length ? html`<div data-lote>${barraLote('grupos', [['eliminar', 'Eliminar', 'peligro']])}<ul class="lista">${g.map((x) => html`<li class="fila entre"><span>${casilla(x.id, x.nombre)}<strong>${x.nombre}</strong>${!x.activo && html` <span class="ficha">Inactivo</span>`} <span class="suave">${x.miembros.map((i) => nom.get(i)).join(', ')}</span></span>${edita('tesorero') && boton('editar-grupo', 'Editar', 'chico', x.id)}</li>`)}</ul></div>` : html`<p class="suave">Sirven para asociar gastos a varias personas, por ejemplo una comisión.</p>`}</section>`;
}
async function verAlumno(id) {
  const a = await leer('/alumnos/' + id);
  abrir(a.nombre, html`<dl class="datos">${a.apoderados.map((p) => html`<dt>Apoderado</dt><dd>${[p.nombre, p.telefono, p.correo].filter(Boolean).join(', ')}</dd>`)}<dt>Pagado</dt><dd class="num">${pesos(a.pagado ?? 0)}</dd><dt>Pendiente</dt><dd class="num">${pesos(a.pendiente ?? 0)}</dd>${a.a_favor ? html`<dt>A favor</dt><dd class="num">${pesos(a.a_favor)}</dd>` : ''}${a.deudas.map((d) => html`<dt>Cuotas impagas año ${d.anio}</dt><dd class="num">${pesos(d.pendiente)}${d.pagado ? `, ya pagó ${pesos(d.pagado)} este año` : ''}</dd>`)}${a.pagado_despues ? html`<dt>Pagado en años siguientes</dt><dd class="num">${pesos(a.pagado_despues)}</dd>` : ''}</dl>
    ${edita('tesorero', 'ayudante') && html`<div>${boton('pago', 'Registrar pago', 'p', a.id)}</div>`}
    <section><h3>Cuotas</h3>${a.cargos.length ? html`<div class="rueda"><table><thead><tr><th>Cuota</th><th>Vence</th><th class="der">Monto</th><th class="der">Pagado</th><th>Estado</th><th></th></tr></thead><tbody>${a.cargos.map((c) => html`<tr><td>${c.nombre}${c.motivo && html`<div class="suave">${c.motivo}</div>`}</td><td class="num">${fecha(c.vencimiento)}</td><td class="der num">${pesos(c.monto)}</td><td class="der num">${pesos(c.cubierto)}</td><td><span class="ficha ${ESTILO[c.estado]}">${c.estado}</span></td><td class="der">${edita('tesorero') && html`<button type="button" class="b chico" data-hacer="ajustar" data-id="${c.id}" data-alumno="${a.id}" data-monto="${c.monto}" data-nombre="${c.nombre}">Ajustar</button>`}</td></tr>`)}</tbody></table></div>` : html`<p class="suave">No tiene cuotas asignadas.</p>`}</section>
    <section><h3>Pagos y gastos asociados</h3>${tablaMov(a.movimientos, 'Aún no hay movimientos de este alumno.')}</section>${edita('tesorero') && html`<section><h3>Ficha del alumno</h3>${accionesPersona(a)}</section>`}`, { ancho: true });
}
const accionesPersona = (x) => html`<div class="de-persona">${boton('editar-persona', 'Editar', 'chico', x.id)}${x.activo ? boton('baja', 'Dar de baja', 'chico', x.id) : boton('reactivar', 'Reactivar', 'chico', x.id)}${boton('eliminar-persona', 'Eliminar', 'chico peligro', x.id)}</div>`;
async function darDeBaja(id) {
  const p = await leer(`/personas/${id}/uso`);
  const c = abrir('Dar de baja', html`<form class="cuerpo" style="padding:0"><p><strong>${p.nombre}</strong> ya no aparecerá al registrar movimientos nuevos. Sus datos y movimientos anteriores se conservan, y puedes reactivar su ficha cuando quieras.</p>
    ${p.tipo === 'alumno' ? html`<p>Dejará de deber las cuotas que aún no vencen.${p.vencido ? ` Seguirá debiendo ${pesos(p.vencido)} de cuotas vencidas. Si no los va a pagar, ajústalas a $0 en su ficha.` : ''}</p>${p.deudas.map((d) => html`<p>También sigue debiendo ${pesos(d.pendiente)} de cuotas impagas del año ${d.anio}.</p>`)}` : ''}${botones('Dar de baja')}</form>`);
  alEnviar($('form', c), async () => { await api('POST', `/personas/${id}/activo`, { activo: false }); cerrar(); avisar(`${p.nombre}: dado de baja`); mostrar(); });
}
async function eliminarPersona(id) {
  const p = await leer(`/personas/${id}/uso`);
  if (p.movimientos) {
    return abrir('No se puede eliminar', html`<p><strong>${p.nombre}</strong> tiene ${plural(p.movimientos, 'movimiento registrado', 'movimientos registrados')}. Si se eliminara, las cuentas del curso dejarían de cuadrar.</p>
      ${p.activo ? html`<p>Puedes darle de baja: ya no aparecerá al registrar movimientos nuevos y su historia se conserva.</p>` : html`<p>Ya está de baja, así que no aparece al registrar movimientos nuevos.</p>`}
      <div class="acciones"><button class="b" type="button" data-hacer="cerrar">${p.activo ? 'Cancelar' : 'Cerrar'}</button>${p.activo && boton('baja', 'Dar de baja', 'p', id)}</div>`);
  }
  const antes = p.otros_anios.length ? (p.otros_anios.length > 1 ? 'los otros años' : p.otros_anios[0]) : '';
  const efectos = [p.deudas.length && `Dejará de aparecer su deuda: ${p.deudas.map((d) => `cuotas impagas año ${d.anio}, ${pesos(d.pendiente)}`).join('; ')}. Para conservarla, cancela y dale de baja.`, p.cuotas && `Se quitarán sus ${plural(p.cuotas, 'cuota asignada', 'cuotas asignadas')}.`, p.alumnos.length && `Dejará de figurar como apoderado de ${p.alumnos.join(', ')}.`, p.grupos.length && `Saldrá de: ${p.grupos.join(', ')}.`].filter(Boolean);
  const c = abrir('Eliminar persona', html`<form class="cuerpo" style="padding:0"><p>¿Seguro que quieres eliminar a <strong>${p.nombre}</strong> (${p.tipo})${antes ? ` de ${E.periodo.anio}? Lo registrado en ${antes} se conserva.` : '? No se puede deshacer, pero quedará anotado en el Historial.'}</p>
    ${efectos.length ? html`<ul>${efectos.map((x) => html`<li>${x}</li>`)}</ul>` : ''}
    ${p.apoderados.length ? html`<label class="marca"><input type="checkbox" name="aps" value="1">Eliminar también a ${p.apoderados.map((x) => x.nombre).join(' y ')}, que no tiene otros alumnos ni movimientos</label>` : ''}${botones('Sí, eliminar')}</form>`);
  $('button.p', c).classList.add('peligro');
  alEnviar($('form', c), async (d) => { await api('POST', `/personas/${id}/eliminar`, { con_apoderados: d.aps === '1' }); cerrar(); avisar(`Eliminaste a ${p.nombre}`); mostrar(); });
}
async function formPersona(id) {
  const todas = await leer('/personas');
  const p = todas.find((x) => x.id === id) ?? { tipo: 'alumno', apoderados: [], activo: 1 };
  const aps = todas.filter((x) => x.tipo === 'apoderado' && (x.activo || p.apoderados?.includes(x.id)));
  const c = abrir(id ? 'Editar persona' : 'Agregar persona', html`<form class="cuerpo" style="padding:0"><div class="rejilla">
    ${id ? '' : campo('Tipo', html`<select name="tipo">${opciones([['alumno', 'Alumno'], ['apoderado', 'Apoderado'], ['profesor', 'Profesor']], p.tipo)}</select>`, '', 'todo')}${campo('Nombre completo', html`<input name="nombre" required maxlength="100" value="${p.nombre}">`, '', 'todo')}
    <div data-si="contacto" class="todo rejilla">${campo('Teléfono', html`<input name="telefono" maxlength="40" value="${p.telefono}">`)}${campo('Correo', html`<input name="correo" type="email" maxlength="120" value="${p.correo}">`)}</div>
    <div data-si="alumno" class="todo" style="display:grid;gap:1rem">${aps.length ? html`<div class="campo"><span>Apoderados ya registrados</span><div class="archivos" style="max-height:180px;overflow:auto;display:grid;gap:.5rem">${aps.map((x) => html`<label class="marca"><input type="checkbox" name="ap" value="${x.id}" ${marcado(p.apoderados?.includes(x.id))}>${x.nombre}</label>`)}</div></div>` : ''}
      <div class="rejilla">${campo('Nuevo apoderado', html`<input name="ap_nombre" maxlength="100">`, 'Déjalo vacío si ya está en la lista.', 'todo')}${campo('Teléfono', html`<input name="ap_telefono" maxlength="40">`)}${campo('Correo', html`<input name="ap_correo" type="email" maxlength="120">`)}</div>
      ${id ? '' : campo('Cuotas que debe pagar', html`<select name="cuotas">${opciones([['todas', 'Todas las cuotas definidas'], ['futuras', 'Solo las que vencen desde hoy'], ['ninguna', 'Ninguna']])}</select>`)}</div>
    ${id ? html`<label class="marca todo"><input type="checkbox" name="activo" value="1" ${marcado(p.activo)}>Activo en el curso</label>${p.tipo === 'alumno' ? html`<p class="suave todo">Si lo desmarcas, dejará de deber las cuotas que aún no vencen. Lo vencido se mantiene.</p>` : ''}` : ''}</div>${botones('Guardar persona')}</form>`);
  const f = $('form', c);
  const ver = () => { const t = f.elements.tipo?.value ?? p.tipo; $('[data-si=alumno]', f).hidden = t !== 'alumno'; $('[data-si=contacto]', f).hidden = t === 'alumno'; };
  f.addEventListener('change', ver); ver();
  alEnviar(f, async (d) => {
    const b = { tipo: d.tipo ?? p.tipo, nombre: d.nombre, telefono: d.telefono, correo: d.correo, cuotas: d.cuotas, activo: id ? d.activo === '1' : true, apoderados: $$('[name=ap]:checked', f).map((x) => Number(x.value)), apoderado_nuevo: d.ap_nombre ? { nombre: d.ap_nombre, telefono: d.ap_telefono, correo: d.ap_correo } : null };
    await api(id ? 'PUT' : 'POST', '/personas' + (id ? '/' + id : ''), b); cerrar(); avisar('Persona guardada'); mostrar();
  });
}
async function formGrupo(id) {
  const [p, gs] = await Promise.all([leer('/personas'), leer('/grupos')]);
  const g = gs.find((x) => x.id === id) ?? { miembros: [], activo: 1 };
  const c = abrir(id ? 'Editar grupo' : 'Crear grupo', html`<form class="cuerpo" style="padding:0">${campo('Nombre del grupo', html`<input name="nombre" required maxlength="80" value="${g.nombre}">`)}<div class="campo"><span>Integrantes</span><div class="archivos" style="max-height:280px;overflow:auto;display:grid;gap:.5rem">${p.filter((x) => x.activo || g.miembros.includes(x.id)).map((x) => html`<label class="marca"><input type="checkbox" name="m" value="${x.id}" ${marcado(g.miembros.includes(x.id))}>${x.nombre} <span class="suave">${x.tipo}</span></label>`)}</div></div>
    ${id ? html`<label class="marca"><input type="checkbox" name="activo" value="1" ${marcado(g.activo)}>Grupo activo</label>` : ''}${botones('Guardar grupo')}</form>`);
  alEnviar($('form', c), async (d, f) => { await api(id ? 'PUT' : 'POST', '/grupos' + (id ? '/' + id : ''), { nombre: d.nombre, activo: id ? d.activo === '1' : true, miembros: $$('[name=m]:checked', f).map((x) => Number(x.value)) }); cerrar(); avisar('Grupo guardado'); mostrar(); });
}
async function formCuota(id) {
  const [l, gs] = await Promise.all([leer('/cuotas'), leer('/grupos')]);
  const q = l.find((x) => x.id === id);
  const c = abrir(q ? 'Corregir cuota' : 'Definir cuotas', html`<form class="cuerpo" style="padding:0"><div class="rejilla">${campo('Nombre', html`<input name="nombre" required maxlength="80" value="${q?.nombre ?? 'Cuota'}">`, q ? '' : 'Si creas varias, se agrega el mes a cada una.')}${campo('Monto por alumno', html`<input class="monto" name="monto" required value="${q?.monto}">`)}
    ${campo(q ? 'Vence el' : 'Primer vencimiento', html`<input type="date" name="vencimiento" required value="${q?.vencimiento ?? `${E.periodo.anio}-03-31`}">`)}${q ? campo('Motivo del cambio', html`<input name="motivo" required maxlength="300">`) : campo('Cantidad de cuotas mensuales', html`<input type="number" name="repeticiones" min="1" max="12" value="10" required>`, 'Por ejemplo, 10 para marzo a diciembre.')}
    ${q ? '' : campo('Quiénes la pagan', html`<select name="grupo_id">${opciones([['', 'Todos los alumnos activos'], ...gs.filter((g) => g.activo).map((g) => [g.id, 'Solo el grupo ' + g.nombre])])}</select>`, 'Las becas o rebajas se ajustan después en la ficha de cada alumno.', 'todo')}</div>${botones(q ? 'Guardar corrección' : 'Crear cuotas')}</form>`);
  alEnviar($('form', c), async (d) => {
    await api(q ? 'PUT' : 'POST', '/cuotas' + (q ? '/' + id : ''), { nombre: d.nombre, monto: numeroDe(d.monto), vencimiento: d.vencimiento, motivo: d.motivo, repeticiones: Number(d.repeticiones), grupo_id: Number(d.grupo_id) || null });
    cerrar(); avisar(q ? 'Cuota corregida' : 'Cuotas creadas'); if (location.hash === '#cuotas/definidas') mostrar(); else location.hash = '#cuotas/definidas';
  });
}

// ---------- Rendición ----------
let P = null;
function periodos() {
  const [a, m] = E.hoy.split('-').map(Number), p2 = (n) => String(n).padStart(2, '0');
  const ultimo = (y, n) => new Date(y, n, 0).getDate();
  const [pa, pm] = m === 1 ? [a - 1, 12] : [a, m - 1];
  return { anio: ['Año ' + E.config.anio, `${E.config.anio}-01-01`, `${E.config.anio}-12-31`], mes: ['Este mes', `${a}-${p2(m)}-01`, `${a}-${p2(m)}-${ultimo(a, m)}`], pasado: ['Mes pasado', `${pa}-${p2(pm)}-01`, `${pa}-${p2(pm)}-${ultimo(pa, pm)}`], s1: ['Primer semestre', `${E.config.anio}-01-01`, `${E.config.anio}-06-30`], s2: ['Segundo semestre', `${E.config.anio}-07-01`, `${E.config.anio}-12-31`] };
}
async function vRendicion(_s, main) {
  const ps = periodos();
  P ??= { clave: 'anio', desde: ps.anio[1], hasta: ps.anio[2] };
  main.innerHTML = html`${cabecera('Rendición de cuentas')}<form class="bloque filtros" id="periodo" style="margin-top:0">${campo('Período', html`<select name="clave">${opciones([...Object.entries(ps).map(([k, v]) => [k, v[0]]), ['otro', 'Elegir fechas']], P.clave)}</select>`)}${campo('Desde', html`<input type="date" name="desde" value="${P.desde}" required>`)}${campo('Hasta', html`<input type="date" name="hasta" value="${P.hasta}" required>`)}
    <label class="marca"><input type="checkbox" name="nombres" value="1" ${marcado(P.nombres)}>Incluir nombres de alumnos y apoderados</label><a class="b p" data-ext="pdf" download>Descargar PDF</a><a class="b" data-ext="xlsx" download>Descargar Excel</a></form><div id="informe"></div>`;
  const f = $('#periodo'), x = f.elements;
  const cargar = async () => {
    P = Object.fromEntries(new FormData(f));
    // Todo el año incluye lo que se pagó un poco antes o después de él, por eso va sin fechas.
    const q = new URLSearchParams({ anio: ANIO, ...(P.clave !== 'anio' && { desde: P.desde, hasta: P.hasta }), ...(P.nombres && { nombres: 1 }) });
    $$('[data-ext]', f).forEach((a) => { a.href = enCurso(`/api/rendicion.${a.dataset.ext}?${q}`); });
    const z = $('#informe');
    try {
      const r = await leer('/reporte?' + q), c = r.cuotas;
      if (!z.isConnected) return;
      if (P.clave === 'anio') { x.desde.value = r.desde; x.hasta.value = r.hasta; }
      $$('[data-ext]', f).forEach((a) => { a.hidden = false; });
      const lista = (l, t) => (l.length ? html`<table><thead><tr><th>Categoría</th><th class="der">Movimientos</th><th class="der">Monto</th><th class="der">Del total</th></tr></thead><tbody>${l.map((k) => html`<tr><td>${k.categoria}</td><td class="der">${k.cantidad}</td><td class="der num">${pesos(k.monto)}</td><td class="der num">${porcentaje(k.monto, t)}</td></tr>`)}</tbody><tfoot><tr><td>Total</td><td></td><td class="der num">${pesos(t)}</td><td></td></tr></tfoot></table>` : html`<p class="vacio">No hay movimientos en este período.</p>`);
      z.innerHTML = html`<section class="hoja" style="margin-top:1.2rem"><div>Saldo al final del período</div><div class="saldo ${r.saldo_final < 0 ? 'neg' : ''}">${pesos(r.saldo_final)}</div><dl class="cuenta"><div><dt>Saldo inicial${r.apertura?.viene_de && html`<br><small>viene de ${r.apertura.viene_de}</small>`}</dt><dd class="num">${pesos(r.saldo_inicial)}</dd></div><div><dt>Más ingresos</dt><dd class="num">${pesos(r.total_ingresos)}</dd></div><div><dt>Menos gastos</dt><dd class="num">${pesos(r.total_gastos)}</dd></div></dl></section>
        ${r.gastos_sin_respaldo ? html`<ul class="pendientes"><li><span>${plural(r.gastos_sin_respaldo, 'gasto de este período no tiene', 'gastos de este período no tienen')} comprobante. La rendición lo indicará.</span><a href="#movimientos/sin-comprobante">Completar</a></li></ul>` : ''}
        <div class="dos" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))"><section class="bloque"><h2>De dónde vino el dinero</h2>${lista(r.ingresos, r.total_ingresos)}</section><section class="bloque"><h2>En qué se gastó</h2>${lista(r.gastos, r.total_gastos)}</section></div>
        <section class="bloque"><h2>Ingresos y gastos por mes</h2>${graficoMeses(r.meses)}</section>
        <section class="bloque"><h2>Cuotas al ${fecha(c.corte)}</h2><dl class="datos"><dt>Definidas</dt><dd class="num">${pesos(c.total)}</dd><dt>Pagado</dt><dd class="num">${pesos(c.pagado)}</dd><dt>Vencido por cobrar</dt><dd class="num">${pesos(c.vencido)}</dd><dt>Por vencer</dt><dd class="num">${pesos(c.pendiente - c.vencido)}</dd>${c.deudas.map((d) => html`<dt>Cuotas impagas año ${d.anio}</dt><dd class="num">${pesos(d.pendiente)}</dd>`)}</dl></section>`;
    } catch (e) { $$('[data-ext]', f).forEach((a) => { a.hidden = true; }); z.innerHTML = html`<p class="error" style="margin-top:1rem">${e.message}</p>`; }
  };
  f.addEventListener('change', (e) => {
    if (e.target === x.clave && ps[x.clave.value]) [, x.desde.value, x.hasta.value] = ps[x.clave.value];
    if (e.target.type === 'date') x.clave.value = 'otro';
    cargar();
  });
  f.addEventListener('submit', (e) => e.preventDefault());
  await cargar();
}

// ---------- Proyecciones ----------
async function vProyecciones() {
  const p = await leer('/proyeccion'), c = p.cumplimiento;
  const est = { pendiente: ['Pendiente', 'ojo'], realizado: ['Realizada', 'bien'], descartado: ['Descartada', ''] };
  return html`${cabecera('Proyecciones', edita('tesorero') && boton('nuevo-plan', 'Agregar actividad futura', 'p'))}
    <section class="hoja"><div>Saldo proyectado si se cobran todas las cuotas</div><div class="saldo ${p.saldo_total < 0 ? 'neg' : ''}">${pesos(p.saldo_total)}</div><dl class="cuenta"><div><dt>Si se paga al ritmo actual</dt><dd class="num">${pesos(p.saldo_prudente)}</dd></div><div><dt>Saldo hoy</dt><dd class="num">${pesos(p.saldo)}</dd></div></dl></section>
    <section class="bloque"><h2>Cómo se llega a esas cifras</h2><p>${c.exigible ? `Hasta hoy se ha pagado el ${porcentaje(c.cobrado, c.exigible)} de las cuotas vencidas (${pesos(c.cobrado)} de ${pesos(c.exigible)}). El escenario "al ritmo actual" aplica esa proporción a lo que falta por cobrar.` : 'Aún no vence ninguna cuota, así que ambos escenarios suponen que se cobra todo.'} Son estimaciones, no dinero disponible.</p>
    ${p.filas.length ? html`<div class="rueda"><table><thead><tr><th>Mes</th><th class="der">Cuotas por cobrar</th><th class="der">Cuotas al ritmo actual</th><th class="der">Otras actividades</th><th class="der">Gastos previstos</th><th class="der">Saldo si se cobra todo</th><th class="der">Saldo al ritmo actual</th></tr></thead><tbody>${p.filas.map((f) => html`<tr><td>${f.mes === 'anterior' ? 'Cuotas impagas de años anteriores' : f.mes === 'vencido' ? 'Cuotas ya vencidas' : mes(f.mes)}</td>${['cuotas', 'cuotas_prudente', 'ingresos', 'gastos', 'saldo_total', 'saldo_prudente'].map((k) => html`<td class="der num">${pesos(f[k])}</td>`)}</tr>`)}</tbody>
      <tfoot><tr><td>Total</td>${['cuotas', 'cuotas_prudente', 'ingresos', 'gastos', 'saldo_total', 'saldo_prudente'].map((k) => html`<td class="der num">${pesos(p[k])}</td>`)}</tr></tfoot></table></div>` : html`<p class="vacio">Define cuotas o agrega actividades futuras para ver la proyección.</p>`}</section>
    <section class="bloque" data-lote><h2>Actividades futuras</h2>${p.planes.length ? html`${barraLote('planes', [['eliminar', 'Eliminar', 'peligro']])}<div class="rueda"><table><thead><tr><th>Actividad</th><th>Fecha</th><th>Tipo</th><th class="der">Monto esperado</th><th>Estado</th><th></th></tr></thead><tbody>${p.planes.map((x) => html`<tr><td>${casilla(x.id, x.nombre)}${x.nombre}</td><td class="num">${fecha(x.fecha)}</td><td>${x.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'}</td><td class="der num">${pesos(x.monto)}</td><td><span class="ficha ${est[x.estado][1]}">${est[x.estado][0]}</span></td><td class="der">${edita('tesorero') && boton('editar-plan', 'Editar', 'chico', x.id)}</td></tr>`)}</tbody></table></div><p class="suave" style="margin-top:.8rem">Cuando una actividad ocurra, registra el dinero real en Movimientos y márcala como realizada para no contarla dos veces.</p>` : html`<p class="suave">Agrega rifas, bingos o gastos que planean hacer, con su monto esperado.</p>`}</section>`;
}
async function formPlan(id) {
  const x = id ? (await leer('/proyeccion')).planes.find((p) => p.id === id) : { tipo: 'ingreso', fecha: E.hoy.startsWith(E.periodo.anio) ? E.hoy : `${E.periodo.anio}-03-31`, estado: 'pendiente' };
  const c = abrir(id ? 'Editar actividad' : 'Agregar actividad futura', html`<form class="cuerpo" style="padding:0"><div class="rejilla">${campo('Actividad', html`<input name="nombre" required maxlength="100" value="${x.nombre}">`, '', 'todo')}${campo('Tipo', html`<select name="tipo">${opciones([['ingreso', 'Ingreso esperado'], ['gasto', 'Gasto previsto']], x.tipo)}</select>`)}${campo('Fecha aproximada', html`<input type="date" name="fecha" required value="${x.fecha}">`)}${campo('Monto esperado', html`<input class="monto" name="monto" required value="${x.monto}">`)}${campo('Estado', html`<select name="estado">${opciones([['pendiente', 'Pendiente'], ['realizado', 'Realizada'], ['descartado', 'Descartada']], x.estado)}</select>`)}</div>${botones('Guardar actividad')}</form>`);
  alEnviar($('form', c), async (d) => { await api(id ? 'PUT' : 'POST', '/planes' + (id ? '/' + id : ''), { ...d, monto: numeroDe(d.monto) }); cerrar(); avisar('Actividad guardada'); mostrar(); });
}

// ---------- Años ----------
const nivelYLetra = (nivel, letra) => html`${campo('Curso', html`<select name="nivel" required>${opciones([...(nivel === null || nivel === undefined ? [['', 'Elige el curso']] : []), ...E.niveles.map((x, i) => [i, x])], nivel)}</select>`)}${campo('Letra', html`<input name="letra" maxlength="20" value="${letra}" placeholder="B">`, 'Déjala vacía si no usan letra.')}`;
async function vAnios() {
  const l = await leer('/anios'), u = l.at(-1);
  const cerrable = (p) => p.estado === 'abierto' && !l.some((x) => x.anio < p.anio && x.estado === 'abierto');
  const reabrible = (p) => p.estado === 'cerrado' && !l.some((x) => x.anio > p.anio && x.estado === 'cerrado');
  return html`${cabecera('Años del curso', esTesorero() && (u.nivel === E.niveles.length - 1 ? '' : boton('pasar-anio', `Pasar a ${u.anio + 1}`, 'p')))}
    <p>Cada año tiene sus propias cuotas, movimientos y rendición. El saldo final de un año, positivo o negativo, es el saldo inicial del siguiente.</p>
    <section class="bloque"><div class="rueda"><table><thead><tr><th>Año</th><th class="der">Saldo inicial</th><th class="der">Ingresos</th><th class="der">Gastos</th><th class="der">Saldo final</th><th>Estado</th><th></th></tr></thead><tbody>${l.map((p) => html`<tr><td><strong>${p.anio}</strong><div class="suave">${p.curso}</div></td>${['saldo_inicial', 'ingresos', 'gastos', 'saldo_final'].map((k) => html`<td class="der num ${p[k] < 0 ? 'neg' : ''}">${pesos(p[k])}</td>`)}
      <td><span class="ficha ${p.estado === 'abierto' ? 'bien' : ''}">${p.estado === 'abierto' ? 'Abierto' : 'Cerrado'}</span></td>
      <td class="der"><div class="de-persona">${p.anio === E.periodo.anio ? html`<span class="ficha">Lo estás viendo</span>` : boton('ver-anio', 'Ver', 'chico', p.anio)}${esTesorero() && html`${p.primero && p.estado === 'abierto' ? boton('saldo-inicial', 'Corregir saldo inicial', 'chico', p.anio) : ''}${cerrable(p) ? boton('cerrar-anio', 'Cerrar año', 'chico', p.anio) : ''}${reabrible(p) ? boton('reabrir-anio', 'Reabrir', 'chico', p.anio) : ''}${p.ultimo && !p.primero && p.estado === 'abierto' && !p.movimientos ? boton('eliminar-anio', 'Eliminar', 'chico peligro', p.anio) : ''}`}</div></td></tr>`)}</tbody></table></div></section>`;
}
const saldoEnPalabras = (n) => (n < 0 ? `un saldo negativo de ${pesos(-n)}` : pesos(n));
const loImpago = (q) => q.vencido || q.deuda_anterior;
async function pasarAnio() {
  const u = (await leer('/anios')).at(-1), q = (await leer(`/resumen?anio=${u.anio}`)).cuotas, este = Number(E.hoy.slice(0, 4));
  const c = abrir(`Pasar a ${u.anio + 1}`, html`<form class="cuerpo" style="padding:0">${u.anio > este ? html`<p class="ficha ojo" style="white-space:normal;padding:.7rem 1rem">El año ${u.anio} todavía no comienza. Puedes preparar ${u.anio + 1} igual, y eliminarlo mientras no tenga movimientos.</p>` : ''}
    <p>${u.anio + 1} empezará con <strong>${saldoEnPalabras(u.saldo_final)}</strong>, el saldo final de ${u.nombre}. Si después corriges algo de ${u.anio}, ese saldo se actualiza solo.</p>
    <div class="rejilla">${nivelYLetra(u.nivel === null ? null : u.nivel + 1, u.letra)}</div>
    <ul><li>Siguen los alumnos activos, sus apoderados y los profesores. Después puedes agregar, dar de baja o eliminar a quien corresponda.</li><li>Las cuotas de ${u.anio + 1} se definen de nuevo.</li>${loImpago(q) ? html`<li>Lo que quedó debiéndose pasa aparte${q.vencido ? `: cuotas impagas año ${u.anio}, ${pesos(q.vencido)}` : ''}.</li>` : ''}</ul>
    <label class="marca"><input type="checkbox" name="cerrar" value="1" ${marcado(este > u.anio && u.estado === 'abierto')} ${u.estado === 'cerrado' ? new Crudo('disabled') : ''}>Cerrar ${u.anio}, porque ya está rendido</label><p class="suave">Un año cerrado se puede consultar, pero no cambiar. Si hace falta, lo reabres indicando el motivo.</p>${botones(`Pasar a ${u.anio + 1}`)}</form>`);
  alEnviar($('form', c), async (d) => { const r = await api('POST', '/anios', { nivel: Number(d.nivel), letra: d.letra, cerrar: d.cerrar === '1' }); cerrar(); await elegirAnio(r.anio); location.hash = '#inicio'; avisar(`Listo. Ahora estás en ${E.periodo.nombre}`); });
}
async function cerrarAnio(anio) {
  const p = (await leer('/anios')).find((x) => x.anio === anio), r = await leer(`/resumen?anio=${anio}`);
  const c = abrir(`Cerrar ${anio}`, html`<form class="cuerpo" style="padding:0"><p>${p.nombre} quedará cerrado con <strong>${saldoEnPalabras(p.saldo_final)}</strong>. Podrás consultarlo y descargar su rendición, pero no cambiarlo, salvo que lo reabras.</p>
    ${r.sin_respaldo || r.cuotas.vencido ? html`<ul>${r.sin_respaldo ? html`<li>${plural(r.sin_respaldo, 'gasto no tiene', 'gastos no tienen')} comprobante adjunto.</li>` : ''}${r.cuotas.vencido ? html`<li>Quedan ${pesos(r.cuotas.vencido)} de cuotas impagas, que pasan al año siguiente.</li>` : ''}</ul>` : ''}${botones(`Cerrar ${anio}`)}</form>`);
  alEnviar($('form', c), async () => { await api('POST', `/anios/cerrar?anio=${anio}`); cerrar(); E = await leer('/estado'); avisar(`Año ${anio} cerrado`); mostrar(); });
}
async function formSaldoInicial(anio) {
  const p = (await leer('/anios')).find((x) => x.anio === anio);
  const c = abrir(`Saldo inicial de ${anio}`, html`<form class="cuerpo" style="padding:0"><p>Es el dinero con que partió ${p.nombre}, por ejemplo el saldo final del curso anterior.</p>${campoSaldo(p.saldo_inicial)}${campo('Motivo del cambio', html`<input name="motivo" required maxlength="300">`, 'El valor anterior y el motivo quedan en el historial.')}<div data-negativo></div>${botones('Guardar saldo inicial')}</form>`);
  permitirNegativo($('form', c));
  alEnviar($('form', c), async (d) => { await api('PUT', `/anios/saldo-inicial?anio=${anio}`, { saldo: saldoDe(d), motivo: d.motivo, ...conNegativo(d) }); cerrar(); E = await leer('/estado'); avisar('Saldo inicial corregido'); mostrar(); });
}
const campoSaldo = (n = 0) => html`<div class="campo">${campo('Saldo inicial', html`<input class="monto" name="saldo_inicial" placeholder="0" value="${n ? Math.abs(n) : ''}">`, 'Déjalo vacío si parte de cero.')}<label class="marca"><input type="checkbox" name="saldo_negativo" value="1" ${marcado(n < 0)}>Es un saldo negativo: el fondo partió debiendo</label></div>`;
const saldoDe = (d) => (d.saldo_negativo ? -1 : 1) * numeroDe(d.saldo_inicial) || 0;

// ---------- Historial ----------
async function vHistorial(_s, main) {
  main.innerHTML = html`${cabecera('Historial', boton('verificar', 'Verificar integridad'))}<p>Cada cambio queda aquí con su autor, fecha y motivo. No se puede editar ni borrar.</p><div id="verificacion"></div>
    <section class="bloque">${campo('Buscar', html`<input type="search" id="busca" placeholder="Persona, acción o motivo">`)}<ul class="lista" id="registros" style="margin-top:1rem"></ul><div id="mas"></div></section>`;
  let ultimo = null;
  const traer = async (nuevo) => {
    const l = await leer('/historial?' + new URLSearchParams({ q: $('#busca').value, ...(!nuevo && ultimo && { antes: ultimo }) }));
    if (!$('#registros')) return;
    const h = html`${l.map((x) => html`<li><strong>${HECHO[x.accion] ?? x.accion}</strong> ${x.entidad}${['movimiento', 'cuota de alumno'].includes(x.entidad) && x.entidad === 'movimiento' ? ` N° ${x.entidad_id}` : x.despues?.nombre || x.antes?.nombre ? `: ${x.despues?.nombre ?? x.antes.nombre}` : ''} <span class="suave">${x.usuario}, ${momento(x.fecha_hora)}</span>${x.motivo && html`<div>Motivo: ${x.motivo}</div>`}<div class="suave">${cambios(x)}</div></li>`)}`;
    if (nuevo) $('#registros').innerHTML = l.length ? h : html`<li class="vacio">No hay registros que coincidan.</li>`; else $('#registros').insertAdjacentHTML('beforeend', h);
    ultimo = l.at(-1)?.id;
    $('#mas').innerHTML = l.length === 100 ? boton('mas', 'Mostrar más') : '';
  };
  vHistorial.traer = traer;
  $('#busca').addEventListener('input', () => { clearTimeout(traer.t); traer.t = setTimeout(() => traer(true), 250); });
  await traer(true);
}

// ---------- Respaldos ----------
async function vRespaldos(_s, main) {
  const r = await leer('/respaldo');
  if (E.movil) return html`${cabecera('Respaldos')}
    <section class="bloque" style="margin-top:0"><h2>Hacer un backup ahora</h2><p>${r.pendientes ? `Hay ${plural(r.pendientes, 'cambio que está', 'cambios que están')} solo en este celular. Si lo pierdes, los pierdes también.` : r.fecha ? `Todo está incluido en el backup que hiciste el ${momento(r.fecha)}.` : 'Todavía no hay cambios por respaldar.'}</p><a class="b p" href="${enCurso('/api/respaldo.zip')}" download>Hacer backup</a>
      <p class="suave" style="margin-top:.8rem">Es un solo archivo con todo, incluidas las boletas. Guárdalo en Drive o envíatelo para cargarlo en el computador. Contiene datos personales: no lo compartas con el curso.</p></section>
    <section class="bloque"><h2>Cargar el backup del computador</h2><p>Trae a este celular todo lo que tiene el archivo. Si aquí hay cambios que el archivo no incluye, te avisaré antes de reemplazar algo.</p>${boton('traer', 'Elegir archivo de backup')}</section>`;
  main.innerHTML = html`${cabecera('Respaldos')}
    <section class="bloque" style="margin-top:0"><h2>Hacer un backup ahora</h2><p>Descarga un solo archivo con todo: movimientos, alumnos, cuotas y boletas. Sirve para guardarlo o para llevarlo a otro equipo.</p><a class="b p" href="${enCurso('/api/respaldo.zip')}" download>Descargar backup completo</a>
      <p class="suave" style="margin-top:.8rem">Contiene nombres, teléfonos y comprobantes. Guárdalo en un lugar privado.</p></section>
    ${E.local && html`<section class="bloque"><h2>Traer un backup desde otro equipo</h2><p>Reemplaza lo que hay en este computador por el contenido del archivo. Lo actual se guarda aparte por si lo necesitas.</p>${boton('traer', 'Elegir archivo de backup')}</section>`}
    <section class="bloque"><h2>Respaldo automático</h2><p>${r.fecha ? `El último se hizo el ${momento(r.fecha)}. Hay ${r.cantidad} guardados en este computador.` : 'El primero se hará solo en unos minutos.'}${r.extra && r.extra_fecha ? ` En la segunda carpeta: ${momento(r.extra_fecha)}.` : ''}</p>${(r.error || r.extra_error) && html`<p class="error" style="margin-bottom:1rem">El último respaldo falló${r.extra_error ? ' en la segunda carpeta' : ''}: ${r.error || r.extra_error}</p>`}
      <form id="extra" class="cuerpo" style="padding:0;display:grid;gap:1rem">${campo('Segunda carpeta de respaldo', html`<input name="respaldo_extra" value="${E.config.respaldo_extra}" placeholder="E:\\Respaldo curso">`, 'Una carpeta de este computador en un pendrive, Google Drive u OneDrive. Protege los datos si falla el disco.')}<p class="error" role="alert" hidden></p><div class="fila"><button class="b p">Guardar carpeta</button>${boton('respaldar', 'Respaldar en las carpetas')}</div></form></section>`;
  alEnviar($('#extra'), async (d) => { const { curso, nivel, letra, colegio, anio } = E.config; await api('PUT', '/configuracion', { curso, nivel, letra, colegio, anio, ...d }); await api('POST', '/respaldo'); E = await leer('/estado'); avisar('Carpeta guardada'); mostrar(); });
}
function traerBackup() {
  const c = abrir(E.movil ? 'Cargar un backup' : 'Traer un backup desde otro equipo', html`<form class="cuerpo" style="padding:0">${campo('Archivo de backup', html`<input type="file" name="archivo" accept=".zip,application/zip,application/x-zip-compressed" required>`, E.movil ? 'Es el archivo .zip que se crea con Hacer backup en el computador. Búscalo donde lo guardaste o en Descargas.' : 'Es el archivo .zip que descargaste en el otro equipo.')}
    <div data-conflicto></div><p class="suave">Después entrarás con el mismo usuario y clave que usas ${E.movil ? 'en el computador' : 'en el otro equipo'}. Los cambios no se copian solos entre equipos: antes de seguir en el otro, haz un backup aquí y cárgalo allá.</p>${botones(E.movil ? 'Cargar backup' : 'Traer backup')}</form>`);
  alEnviar($('form', c), async (d, f) => {
    const r = await api('POST', '/respaldo/recuperar' + (d.aceptar ? '?aceptar=1' : ''), f.elements.archivo.files[0]);
    E.usuario = null; if (r.curso_n) fijarCurso(r.curso_n); await arrancar();
    abrir('Backup recuperado', html`<p>${r.curso}: ${plural(r.movimientos, 'movimiento', 'movimientos')}, ${plural(r.comprobantes, 'comprobante', 'comprobantes')} y un saldo de ${pesos(r.saldo)}.</p>${r.problemas.length ? html`<div class="error"><strong>Revisa estas diferencias, que ya venían en el backup:</strong><ul>${r.problemas.map((p) => html`<li>${p}</li>`)}</ul></div>` : html`<p>Se revisó completo y no hay diferencias. Entra con tu usuario y clave de siempre.</p>`}<div class="acciones">${boton('cerrar', 'Continuar', 'p')}</div>`);
  });
  // Lo que se perdería se muestra antes de reemplazar.
  $('form', c).addEventListener('change', (e) => { if (e.target.name === 'archivo') $('[data-conflicto]', c).innerHTML = ''; });
  $('form', c).addEventListener('rechazo', ({ detail: { conflicto: x, otro_curso: otro, curso_nuevo: nuevo } }) => {
    if (otro) $('[data-conflicto]', c).innerHTML = html`<div class="archivos"><p>Para cargarlo, abre ese curso y repite este paso allí.</p>${boton('ir-curso', `Abrir ${otro.curso}`, '', otro.n)}</div>`;
    if (nuevo) {
      $('[data-conflicto]', c).innerHTML = html`<div class="archivos"><p>Puedes agregarlo como otro curso. ${E.config.curso ?? 'El curso actual'} queda igual.</p><button type="button" class="b" data-agregar>Agregar ${nuevo} como otro curso</button></div>`;
      $('[data-agregar]', c).addEventListener('click', () => { const v = CURSO; CURSO = 'nuevo'; const f = $('form', c); f.addEventListener('rechazo', () => { CURSO = v; }, { once: true }); f.requestSubmit(); });
    }
    if (!x) return;
    const que = (h) => `${HECHO[h.accion] ?? h.accion} ${h.entidad}${h.entidad_id && h.entidad === 'movimiento' ? ' N° ' + h.entidad_id : ''}${h.despues?.descripcion ? ': ' + h.despues.descripcion : h.despues?.nombre ?? h.antes?.nombre ? ': ' + (h.despues?.nombre ?? h.antes.nombre) : ''}${h.despues?.monto ? ', ' + pesos(h.despues.monto) : ''}`;
    $('[data-conflicto]', c).innerHTML = html`<div class="archivos" style="display:grid;gap:.8rem"><strong>${x.misma_historia ? 'Esto dejaría de estar en este equipo:' : 'El archivo es de otra tesorería o empezó por separado. Esto dejaría de estar en este equipo:'}</strong><ul class="lista">${x.cambios.map((h) => html`<li>${momento(h.fecha_hora)}, ${h.usuario}. ${que(h)}</li>`)}</ul>${x.cantidad > x.cambios.length ? html`<p class="suave">Y ${x.cantidad - x.cambios.length} más.</p>` : ''}
      <p>${E.movil ? 'Lo más seguro es cancelar, hacer un backup aquí y cargarlo en el computador.' : 'Lo más seguro es cancelar y hacer primero un backup aquí. Si continúas, lo actual se guarda aparte en la carpeta de datos.'}</p><label class="marca"><input type="checkbox" name="aceptar" value="1" required>Reemplazar de todas formas</label></div>`;
  });
}

// ---------- Celular ----------
let ultimoCelular = null;
async function vCelular() {
  const a = await leer('/celular/app');
  const app = html`${cabecera('Usar en el celular')}<section class="bloque" style="margin-top:0"><h2>Instala la aplicación en tu celular</h2><div class="dos"><ol class="pasos">
      <li>Con la cámara del celular, escanea este código y abre el enlace en Chrome.</li><li>Abre el menú de Chrome y toca <strong>Instalar aplicación</strong>. En iPhone, usa Safari: <strong>Compartir</strong> y luego <strong>Agregar a inicio</strong>.</li>
      <li>En este computador, haz un backup y pásalo al celular por Drive, correo o cable. <a href="${enCurso('/api/respaldo.zip')}" download>Hacer backup</a></li><li>Abre la aplicación desde su ícono y toca <strong>Cargar el backup</strong>.</li></ol><div class="qr">${new Crudo(a.qr)}<p class="suave">${a.direccion}</p></div></div>
      <p>Funciona sin internet y sin este computador. Como cada equipo guarda su propia copia, registra en uno solo a la vez. Para cambiar de equipo, haz un backup en el que usaste y cárgalo en el otro.</p></section>`;
  if (E.demo) return app;
  const e = ultimoCelular ?? await leer('/celular');
  ultimoCelular = null;
  const revisar = boton('celular-revisar', 'Ya lo hice, continuar', 'p');
  const pasos = {
    instalar: () => html`<h2>Primero, instala Tailscale en este computador</h2><p>Es una app gratuita que conecta tu celular con este computador en forma privada. Tus datos siguen guardados aquí.</p><div class="fila"><a class="b" href="https://tailscale.com/download/windows" target="_blank" rel="noopener">Ir a la página de Tailscale</a>${revisar}</div>`,
    entrar: () => html`<h2>Entra a Tailscale en este computador</h2><p>Abre Tailscale desde el menú Inicio de Windows e inicia sesión, por ejemplo con tu cuenta de Google. Si ya tienes sesión, revisa que diga "Connected".</p>${revisar}`,
    activar: () => html`<h2>Activa la conexión</h2><p>Al activarla, la tesorería se encenderá junto con Windows para que el celular la encuentre. Solo entrarán equipos de tu cuenta de Tailscale, y además se pide usuario y clave.</p><p class="suave">El nombre de este computador en Tailscale (${e.equipo}) quedará en un registro público de certificados. Tus datos no.</p>${boton('celular-activar', 'Activar para el celular', 'p')}`,
    autorizar: () => html`<h2>Falta un permiso de Tailscale</h2><p>Abre este enlace, acepta activar HTTPS y vuelve aquí.</p><div class="fila"><a class="b" href="${e.enlace}" target="_blank" rel="noopener">Dar permiso en Tailscale</a>${boton('celular-activar', 'Ya lo hice, continuar', 'p')}</div>`,
    listo: () => html`<h2>Listo. Ahora, en tu celular</h2><div class="dos"><ol class="pasos"><li>Instala <strong>Tailscale</strong> desde App Store o Google Play y entra con la misma cuenta que usaste aquí.</li><li>Con la cámara, escanea este código y abre el enlace.</li><li>En iPhone (Safari), toca <strong>Compartir</strong> y luego <strong>Agregar a inicio</strong>. En Android (Chrome), abre el menú y toca <strong>Instalar aplicación</strong>.</li><li>Ábrela desde su ícono y entra con tu usuario y clave.</li></ol><div class="qr">${new Crudo(e.qr ?? '')}<p class="suave">${e.direccion}</p></div></div>
      <p>El celular funciona mientras este computador esté encendido, sin suspender y con internet.</p>${e.automatico === false && html`<p class="error">No se pudo dejar el encendido automático. Abre la tesorería en este computador antes de usar el celular.</p>`}${boton('celular-quitar', 'Desconectar el celular', 'peligro')}`,
  };
  return html`${app}<section class="bloque"><details ${['listo', 'autorizar'].includes(e.paso) ? new Crudo('open') : ''}><summary>Otra forma: conectar el celular a este computador con Tailscale</summary><p style="margin-top:1rem">Ambos ven siempre los mismos datos, pero el celular necesita internet y este computador encendido.</p>${pasos[e.paso]()}</details></section>`;
}

// ---------- Ajustes ----------
async function vAjustes(_s, main) {
  const [u, c] = await Promise.all([leer('/usuarios'), leer('/categorias')]);
  main.innerHTML = html`${cabecera('Ajustes')}
    <section class="bloque" style="margin-top:0"><h2>Curso</h2><form id="config" class="cuerpo" style="padding:0;display:grid;gap:1rem"><div class="rejilla">${nivelYLetra(E.config.nivel, E.config.letra)}${campo('Año escolar', html`<input name="anio" required value="${E.config.anio}" inputmode="numeric" maxlength="4" ${E.anios.length > 1 ? new Crudo('readonly') : ''}>`, E.anios.length > 1 ? 'Para ver otro año, elígelo en el menú.' : 'Cámbialo solo si está mal escrito. Para avanzar al año siguiente, entra a Años.')}${campo('Colegio', html`<input name="colegio" required value="${E.config.colegio}">`, '', 'todo')}</div><p class="error" role="alert" hidden></p><div class="fila"><button class="b p">Guardar ajustes</button></div></form></section>
    ${E.local && !E.demo ? html`<section class="bloque"><div class="fila entre"><h2>Cursos en este ${E.movil ? 'celular' : 'computador'}</h2>${boton('agregar-curso', 'Agregar otro curso', 'chico')}</div><p>Cada curso tiene sus propios usuarios, claves, alumnos, dinero y backups. No se mezclan.</p><ul class="lista">${E.cursos.map((k) => html`<li class="fila entre"><span><strong>${k.curso}</strong> <span class="suave">${[k.colegio, k.anio].filter(Boolean).join(', ')}</span></span>${k.n === E.curso_n ? html`<span class="fila"><span class="ficha">Lo estás viendo</span>${boton('quitar-curso', 'Quitar', 'chico peligro')}</span>` : boton('ir-curso', 'Abrir', 'chico', k.n)}</li>`)}</ul></section>` : ''}
    <section class="bloque"><div class="fila entre"><h2>Usuarios</h2>${boton('nuevo-usuario', 'Agregar usuario', 'chico')}</div><table><tbody>${u.map((x) => html`<tr><td>${x.nombre}${!x.activo && html` <span class="ficha">Desactivado</span>`}<div class="suave">${x.usuario}</div></td><td>${PERFILES[x.rol]}</td><td class="der">${boton('editar-usuario', 'Editar', 'chico', x.id)}</td></tr>`)}</tbody></table></section>
    <section class="bloque"><div class="fila entre"><h2>Categorías</h2>${boton('nueva-categoria', 'Agregar categoría', 'chico')}</div><div class="dos" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">${[['ingreso', 'Ingresos'], ['gasto', 'Gastos']].map(([t, n]) => html`<div data-lote><h3>${n}</h3>${barraLote('categorias', [['eliminar', 'Eliminar', 'peligro']])}<ul class="lista">${c.filter((x) => x.tipo === t).map((x) => html`<li class="fila entre"><span>${casilla(x.id, x.nombre, !x.es_cuota && x.nombre !== 'Saldo inicial')}${x.nombre}${!x.activa && html` <span class="ficha">Desactivada</span>`}</span>${x.nombre === 'Saldo inicial' ? '' : boton('editar-categoria', 'Editar', 'chico', x.id)}</li>`)}</ul></div>`)}</div></section>`;
  const guardar = async (d) => { await api('PUT', '/configuracion', { ...d, respaldo_extra: E.config.respaldo_extra }); E = await leer('/estado'); avisar('Ajustes guardados'); mostrar(); };
  alEnviar($('#config'), async (d) => {
    const de = `${E.niveles[E.config.nivel] ?? E.config.curso} ${E.config.anio}`, a = `${E.niveles[d.nivel]} ${d.anio}`;
    if (de === a) return guardar(d);
    // Cambiar aquí el curso o el año corrige el actual. No es lo mismo que pasar al siguiente.
    const c = abrir('Corregir el curso o el año', html`<form class="cuerpo" style="padding:0"><p>Vas a cambiar <strong>${de}</strong> por <strong>${a}</strong>. Todo lo registrado quedará en ${a} y ${de} dejará de existir.</p><p>Hazlo solo si estaba mal escrito. Si terminaste el año y quieres seguir con el próximo, usa Años: así se conserva ${de} y su saldo pasa al siguiente.</p><div><a class="b" href="#anios" data-hacer="cerrar">Ir a Años</a></div>${botones(`Corregir a ${a}`)}</form>`);
    $('#config').reset();
    alEnviar($('form', c), async () => { await guardar(d); cerrar(); });
  });
}
async function formUsuario(id) {
  const x = id ? (await leer('/usuarios')).find((u) => u.id === id) : { rol: 'ayudante', activo: 1 };
  const c = abrir(id ? 'Editar usuario' : 'Agregar usuario', html`<form class="cuerpo" style="padding:0">${campo('Nombre', html`<input name="nombre" required maxlength="80" value="${x.nombre}">`)}${id ? '' : campo('Usuario para entrar', html`<input name="usuario" required maxlength="40" autocomplete="off">`, 'Sin espacios ni tildes.')}${campo('Perfil', html`<select name="rol">${opciones(Object.entries(PERFILES), x.rol)}</select>`)}${campo(id ? 'Clave nueva' : 'Clave', html`<input type="password" name="clave" minlength="8" autocomplete="new-password" ${id ? '' : new Crudo('required')}>`, id ? 'Déjala vacía para no cambiarla.' : 'Al menos 8 caracteres.')}
    ${id ? html`<label class="marca"><input type="checkbox" name="activo" value="1" ${marcado(x.activo)}>Puede entrar a la aplicación</label>` : ''}${botones('Guardar usuario')}</form>`);
  alEnviar($('form', c), async (d) => { await api(id ? 'PUT' : 'POST', '/usuarios' + (id ? '/' + id : ''), { ...d, activo: d.activo === '1' }); cerrar(); avisar('Usuario guardado'); E = await leer('/estado'); if (!E.usuario) return arrancar(); mostrar(); });
}
async function formCategoria(id) {
  const x = id ? (await leer('/categorias')).find((c) => c.id === id) : null;
  const c = abrir(id ? 'Editar categoría' : 'Agregar categoría', html`<form class="cuerpo" style="padding:0">${campo('Nombre', html`<input name="nombre" required maxlength="60" value="${x?.nombre}">`)}${id ? html`<label class="marca"><input type="checkbox" name="activa" value="1" ${marcado(x.activa)}>Disponible para nuevos movimientos</label>` : campo('Tipo', html`<select name="tipo">${opciones([['gasto', 'Gasto'], ['ingreso', 'Ingreso']])}</select>`)}${botones('Guardar categoría')}</form>`);
  alEnviar($('form', c), async (d) => { await api(id ? 'PUT' : 'POST', '/categorias' + (id ? '/' + id : ''), { ...d, activa: d.activa === '1' }); cerrar(); avisar('Categoría guardada'); mostrar(); });
}

// ---------- Acciones ----------
const HACER = {
  'pasar-anio': pasarAnio, 'cerrar-anio': cerrarAnio, 'saldo-inicial': formSaldoInicial, 'ver-anio': elegirAnio,
  'reabrir-anio': (anio) => pedirMotivo(`Reabrir ${anio}`, 'Podrás corregirlo. El saldo inicial de los años siguientes se recalcula solo. Cuando termines, vuelve a cerrarlo.', 'Reabrir año', async (d) => { await api('POST', `/anios/reabrir?anio=${anio}`, d); cerrar(); await elegirAnio(anio); avisar(`Año ${anio} abierto`); }),
  'eliminar-anio': (anio) => { const c = abrir(`Eliminar ${anio}`, html`<form class="cuerpo" style="padding:0"><p>Se deshace el paso a ${anio}. Los años anteriores no cambian. Solo se puede mientras no tenga cuotas, movimientos ni actividades futuras.</p>${botones(`Eliminar ${anio}`)}</form>`); alEnviar($('form', c), async () => { await api('POST', `/anios/eliminar?anio=${anio}`); cerrar(); await elegirAnio(anio - 1); avisar(`Eliminaste el año ${anio}`); }); },
  lote: (_, el) => lote(el.dataset.que, el.dataset.accion, el.dataset.ids ? el.dataset.ids.split(',').map(Number) : $$('[data-sel]:checked', el.closest('[data-lote]')).map((x) => Number(x.value))),
  'eliminar-cuota': (id) => lote('cuotas', 'eliminar', [id]),
  filtros: (_, el) => { el.setAttribute('aria-expanded', el.getAttribute('aria-expanded') !== 'true'); },
  cerrar, salir: async () => { await api('POST', '/salir'); E.usuario = null; location.hash = ''; arrancar(); },
  'nuevo-ingreso': () => formMovimiento('ingreso'), 'nuevo-gasto': () => formMovimiento('gasto'),
  pago: async (id) => formMovimiento('ingreso', null, { categoria: (await leer('/categorias')).find((c) => c.es_cuota).nombre, persona_id: id || null }),
  'ver-movimiento': verMovimiento, 'ver-boletas': verBoletas, 'ver-alumno': verAlumno,
  corregir: async (id) => { const m = await leer('/movimientos/' + id); return formMovimiento(m.tipo, m); },
  anular: (id) => pedirMotivo(`Anular movimiento N° ${id}`, 'El movimiento dejará de sumar en el saldo, pero seguirá visible en el historial y en la rendición. No se puede deshacer.', 'Anular movimiento', async (d) => { await api('POST', `/movimientos/${id}/anular`, { motivo: d.motivo, ...conNegativo(d) }); cerrar(); avisar('Movimiento anulado'); mostrar(); }),
  retirar: (id, el) => { const mov = Number(el.dataset.mov); pedirMotivo('Retirar comprobante', 'Dejará de contar como respaldo del movimiento. El archivo se conserva y quedará registrado quién lo retiró.', 'Retirar comprobante', async (d) => { await api('POST', `/comprobantes/${id}/retirar`, d); await verMovimiento(mov); avisar('Comprobante retirado'); mostrar(); }); },
  ajustar: (id, el) => {
    const { alumno, monto, nombre } = el.dataset;
    const c = abrir('Ajustar ' + nombre, html`<form class="cuerpo" style="padding:0"><p>Úsalo para becas, rebajas o acuerdos. Solo cambia lo que debe este alumno.</p>${campo('Monto que debe pagar', html`<input class="monto" name="monto" required value="${monto}">`, 'Escribe 0 para eximirlo.')}${campo('Motivo', html`<input name="motivo" required maxlength="300">`)}${botones('Guardar ajuste')}</form>`);
    alEnviar($('form', c), async (d) => { await api('PUT', '/cargos/' + id, { monto: numeroDe(d.monto), motivo: d.motivo }); await verAlumno(Number(alumno)); avisar('Ajuste guardado'); mostrar(); });
  },
  'nueva-cuota': () => formCuota(), 'editar-cuota': formCuota,
  'anular-cuota': (id) => pedirMotivo('Anular cuota', 'Los alumnos dejarán de deberla. Lo que ya se pagó pasará a cubrir otras cuotas o quedará a favor.', 'Anular cuota', async (d) => { await api('POST', `/cuotas/${id}/anular`, d); cerrar(); avisar('Cuota anulada'); mostrar(); }),
  'nueva-persona': () => formPersona(), baja: darDeBaja, 'eliminar-persona': eliminarPersona,
  reactivar: async (id) => { await api('POST', `/personas/${id}/activo`, { activo: true }); avisar('Persona reactivada. Si es alumno, revisa sus cuotas'); mostrar(); },
  'editar-persona': formPersona, 'nuevo-grupo': () => formGrupo(), 'editar-grupo': formGrupo,
  importar: () => {
    const c = abrir('Pegar lista desde Excel', html`<form class="cuerpo" style="padding:0"><p>En Excel, ordena las columnas así: alumno, apoderado, teléfono y correo. Copia las filas y pégalas aquí. Solo el nombre del alumno es obligatorio.</p>${campo('Lista', html`<textarea name="lista" rows="10" required placeholder="Ana Pérez	Marta Soto	+56 9 1234 5678	marta@correo.cl"></textarea>`)}${botones('Agregar alumnos')}</form>`);
    alEnviar($('form', c), async (d) => { const r = await api('POST', '/alumnos/importar', d); cerrar(); avisar(plural(r.cantidad, 'alumno agregado', 'alumnos agregados')); mostrar(); });
  },
  'nuevo-plan': () => formPlan(), 'editar-plan': formPlan, 'nuevo-usuario': () => formUsuario(), 'editar-usuario': formUsuario, 'nueva-categoria': () => formCategoria(), 'editar-categoria': formCategoria,
  mas: () => vHistorial.traer(false),
  verificar: async () => { const v = await leer('/verificar'); $('#verificacion').innerHTML = v.correcto ? html`<p class="ficha bien" style="padding:.7rem 1rem;white-space:normal;margin-top:.5rem">Todo en orden. Se revisaron ${v.registros} registros, ${v.movimientos} movimientos y ${v.comprobantes} comprobantes.</p>` : html`<div class="error"><strong>Se encontraron diferencias:</strong><ul>${v.problemas.map((p) => html`<li>${p}</li>`)}</ul></div>`; },
  traer: traerBackup, 'cambiar-curso': () => abrirCurso(''), 'ir-curso': (n) => abrirCurso(n), 'agregar-curso': () => abrirCurso('nuevo'), 'quitar-curso': quitarCurso,
  'desde-cero': () => { arrancar.desdeCero = true; return arrancar(); },
  'celular-revisar': () => mostrar(),
  'celular-activar': async () => { avisar('Activando. Puede tardar unos segundos.'); ultimoCelular = await api('POST', '/celular'); await mostrar(); },
  'celular-quitar': async () => { ultimoCelular = await api('POST', '/celular/quitar'); await mostrar(); avisar('Celular desconectado'); },
  respaldar: async () => { const r = await api('POST', '/respaldo'); avisar(r.error || r.extra_error ? 'El respaldo no se pudo completar' : 'Respaldo listo'); mostrar(); },
};
document.addEventListener('click', async (e) => {
  if (e.target.closest('.sel')) return;
  const el = e.target.closest('[data-hacer]');
  if (!el || el.disabled) return;
  if (el.tagName === 'BUTTON') el.disabled = true;
  try { await HACER[el.dataset.hacer](Number(el.dataset.id) || undefined, el); } catch (err) { avisar(err.message); } finally { el.disabled = false; }
});
addEventListener('hashchange', () => { cerrar(); mostrar(); });
// En el celular cada fila de una tabla se lee como ficha: cada dato lleva el título de su columna.
new MutationObserver(() => document.querySelectorAll('.rueda table:not(.movs, .fichas)').forEach((t) => {
  t.classList.add('fichas');
  const titulos = [...t.querySelectorAll('thead th')].map((x) => x.textContent.trim());
  t.querySelectorAll('tbody tr, tfoot tr').forEach((r) => [...r.cells].forEach((c, i) => { if (i && titulos[i]) c.dataset.titulo = titulos[i]; }));
})).observe(document.body, { childList: true, subtree: true });

// ---------- Entrada ----------
async function abrirCurso(n) { cerrar(); fijarCurso(n); if (location.hash) history.replaceState(null, '', location.pathname); await arrancar(); }
function quitarCurso() {
  const c = abrir(`Quitar ${E.config.curso}`, html`<form class="cuerpo" style="padding:0"><p><strong>${E.config.curso}</strong> de ${E.config.colegio} dejará de aparecer, con todos sus años, alumnos y movimientos. ${E.cursos.length > 1 ? 'Los demás cursos no cambian.' : ''}</p>
    <p>${E.movil ? 'Se borrará de este celular y no se puede deshacer. Haz antes un backup por si lo necesitas.' : 'Sus archivos no se borran: quedan en una carpeta aparte, dentro de los datos de la aplicación. Para poder volver a cargarlo, haz antes un backup.'}</p><div><a class="b" href="${enCurso('/api/respaldo.zip')}" download>Hacer backup</a></div>
    ${campo('Para confirmar, escribe el nombre del curso', html`<input name="nombre" required autocomplete="off" placeholder="${E.config.curso}">`)}${botones('Quitar curso')}</form>`);
  $('button.p', c).classList.add('peligro');
  alEnviar($('form', c), async (d) => { const n = E.config.curso; await api('POST', '/cursos/quitar', d); await abrirCurso(''); avisar(`Quitaste ${n}`); });
}
function elegirCurso() {
  document.title = 'Tesorería del curso';
  $('#app').innerHTML = html`<div class="puerta"><div class="hoja"><h1>¿Qué curso quieres abrir?</h1><div class="cursos">${E.cursos.map((k) => html`<button type="button" class="b" data-hacer="ir-curso" data-id="${k.n}" ${k.error ? new Crudo('disabled') : ''}><strong>${k.curso}</strong><span>${k.error ? 'No se pudo abrir. Recupera uno de sus respaldos.' : `${k.colegio}, ${k.anio}`}</span></button>`)}</div>${E.local && html`<div class="fila">${boton('agregar-curso', 'Agregar otro curso')}</div>`}</div></div>`;
}
async function arrancar() {
  try {
    E = await leer('/estado');
    // Al abrir la aplicación se elige el curso. Con uno solo, se entra directo.
    if (!CURSO && E.cursos.length > 1) { E.usuario = null; return elegirCurso(); }
    if (!CURSO && E.cursos.length === 1) { const { n } = E.cursos[0]; CURSO = sessionStorage.curso = String(n); if (n !== E.curso_n) E = await leer('/estado'); }
  } catch (e) {
    if (e.curso_perdido && CURSO) { fijarCurso(''); return arrancar(); } $('#app').innerHTML = html`<div class="puerta"><div class="hoja"><h1>Tesorería del curso</h1><p>${e.message}</p></div></div>`; return; }
  if (E.usuario) return mostrar();
  document.title = 'Tesorería del curso';
  const nuevo = !E.iniciado, otro = CURSO === 'nuevo' && E.cursos.length > 0;
  const volver = otro ? boton('cambiar-curso', 'Volver') : '';
  if (nuevo && E.movil && !arrancar.desdeCero) {
    $('#app').innerHTML = html`<div class="puerta"><div class="hoja"><h1>${otro ? 'Agregar otro curso' : 'Tesorería del curso'}</h1>${otro ? html`<p>Tendrá sus propios usuarios, claves y datos, separados de los demás cursos.</p>` : html`<p>Esta aplicación funciona sola en tu celular, sin internet. Los datos quedan guardados aquí y no se envían a ninguna parte.</p>`}<p>En el computador, usa <strong>Hacer backup</strong> y pasa el archivo a este celular por Drive, correo o cable.</p><div class="fila">${boton('traer', 'Cargar el backup', 'p')}${boton('desde-cero', 'Empezar una tesorería nueva')}${volver}</div></div></div>`;
    return;
  }
  $('#app').innerHTML = html`<div class="puerta"><div class="hoja"><h1>${otro ? 'Agregar otro curso' : nuevo ? 'Prepara la tesorería de tu curso' : E.demo ? 'Tesorería del curso' : `Tesorería ${E.cursos.find((k) => k.n === E.curso_n)?.curso ?? 'del curso'}`}</h1>${otro ? html`<p>Tendrá sus propios usuarios, claves y datos, separados de los demás cursos.</p>` : ''}<form>
    ${nuevo ? html`<div class="rejilla">${nivelYLetra(null, '')}${campo('Año escolar', html`<input name="anio" required inputmode="numeric" maxlength="4" value="${E.hoy.slice(0, 4)}">`)}${campo('Colegio', html`<input name="colegio" required maxlength="120">`, '', 'todo')}<div class="todo">${campoSaldo()}</div>${campo('Tu nombre', html`<input name="nombre" required maxlength="80" autocomplete="name">`, '', 'todo')}${campo('Usuario para entrar', html`<input name="usuario" required maxlength="40" autocomplete="username">`, 'Sin espacios ni tildes.')}${campo('Clave', html`<input type="password" name="clave" required minlength="8" autocomplete="new-password">`, 'Al menos 8 caracteres.')}</div>`
      : html`${E.demo && html`<p>Datos de ejemplo. Usuario: demo. Clave: demo1234</p>`}${campo('Usuario', html`<input name="usuario" required autocomplete="username" autofocus>`)}${campo('Clave', html`<input type="password" name="clave" required autocomplete="current-password">`)}<label class="marca"><input type="checkbox" name="recordar" value="1" checked>Mantener la sesión abierta en este equipo</label>`}
    <p class="error" role="alert" hidden></p><div class="fila"><button class="b p">${nuevo ? 'Crear tesorería' : 'Entrar'}</button>${nuevo && boton('traer', 'Traer un backup de otro equipo')}${volver}${!nuevo && E.cursos.length > 1 ? boton('cambiar-curso', 'Cambiar de curso') : ''}${!nuevo && E.cursos.length === 1 && E.local && !E.demo ? boton('agregar-curso', 'Agregar otro curso') : ''}</div></form></div></div>`;
  prepararMontos($('#app'));
  alEnviar($('form'), async (d) => { const r = await api('POST', nuevo ? '/inicio' : '/entrar', nuevo ? { ...d, saldo_inicial: saldoDe(d) } : d); if (nuevo) fijarCurso(r.curso_n); await arrancar(); });
}
arrancar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
