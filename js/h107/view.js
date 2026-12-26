// Generador H107 — wizard UI (4 steps).
// This module owns ONLY presentation and interaction:
//   - movement catalog, suggested motives and copy come from ./config.js
//   - field names, budgets and the two motive lines come from ./fields.js
//   - validation, fitting and PDF generation come from ./pdf.js
//   - escape()/field()/options() come from ../domain.js
// State lives in memory for the session only: no localStorage/sessionStorage,
// no logging of form data and no personal data in URLs (the only URL that
// carries data is the agent-initiated WhatsApp message: póliza + motivo).

import {
 SUBTITULO, PASOS, FRECUENCIAS, MOVIMIENTOS, NOTAS_MOVIMIENTO, OTROS_TIPOS,
 OTRO_MOVIMIENTO_EJEMPLOS, OTRO_MOVIMIENTO_NOTA_ISE,
 PARENTESCO, MAX_BENEFICIARIOS, PARENTESCO_AVISO, NOTA_BENEFICIARIOS,
 ADVERTENCIA_MENORES, motivoSugerido, motivoCorto,
 mensajeWhatsApp, waUrl, GUIA_TITULO, GUIA_DESC, PASOS_FIRMA,
 AVISO_ENVIO, AVISO_FIRMA_PORTAL,
 COMPARTIR_TITULO, COMPARTIR_DESC,
 CARTA_LUGAR_DEFECTO, CARTA_RESUMEN,
 RAZONES_CANCELACION, RAZON_CANCELACION_DEFECTO, razonCancelacion,
} from './config.js';
import {MOTIVO_LINEAS, MOTIVO_MAX_CHARS} from './fields.js';
import {
 buildH107, validateH107, splitTwoLines, safeFileName, formatFecha,
} from './pdf.js';
import {escape as e, field, options} from '../domain.js';
import {command} from '../api.js';
import {newPayment,paymentIncluded,paymentRequired,paymentTitle,withPaymentAttachment,paymentAttachment,formatExpiryInput} from './payment.js';
import {buildPaymentPdf} from './payment-pdf.js';
import {paymentPanel} from './payment-view.js';
import {buildCarta, validarCarta, cartaFileName} from './carta-cancelacion.js';

const MAX_BENEFICIARIOS_UI = 6; // UI cap; the format itself only has 3 lines.
const MOTIVO_NEUTRO =
 'Solicito la rehabilitación de la póliza indicada, sujeto a revisión y autorización de GNP.';
// El PDF se obtiene desde Storage privado a través de la Edge Function.
// No se publica ninguna plantilla ni documento personal como archivo estático.

/** @type {CanvasRenderingContext2D|null} */
let _ctx = null;
let perfil = null;
let ultimoUsuario = null;
let h107Epoch = 0;
let s = nuevo();
let plantillaBytes = {};

function nuevo() {
 return {
  step: 1,
  maxPaso: 1,
  poliza: '',
  fecha: new Date().toLocaleDateString('en-CA'),
  contratante: {paterno: '', materno: '', nombres: '', sexo: '', gobierno: '', cargo: '', dependencia: ''},
  movement: '',
  periodicidad: '',
  otraPeriodicidad: '',
  periodicidadOrigen: '',
  periodicidadDestino: '',
  domiciliacion: newPayment(),
  otroTipo: '',
  otroTexto: '',
  nombreCorregido: '',
  beneficiarios: [nuevoBeneficiario()],
  motivo: '',
  motivoEditado: false,
  cartaLugar: CARTA_LUGAR_DEFECTO,
  cartaRazon: RAZON_CANCELACION_DEFECTO,
  agente: {clave: '', zona: '', nombre: ''},
  errores: [],
  avisos: [],
  marcar: false,
  pdf: null,
  url: null,
  paymentPdf: null,
  paymentUrl: null,
  cartaPdf: null,
  cartaUrl: null,
  generando: false,
  errorGeneracion: '',
  archivo: null,
  archivoError: '',
  avisoCompartir: '',
  waRespaldo: '',
 };
}

function nuevoBeneficiario(porcentaje = '') {
 return {paterno: '', materno: '', nombres: '', parentesco: '', parentescoOtro: '', porcentaje, fecha: ''};
}

// ---------------------------------------------------------------- measurements
function measure(texto, tam) {
 if (!_ctx) _ctx = document.createElement('canvas').getContext('2d');
 if (!_ctx) return String(texto ?? '').length * Number(tam) * 0.55;
 _ctx.font = `${tam}px Helvetica, Arial, sans-serif`;
 return _ctx.measureText(String(texto ?? '')).width;
}

// ------------------------------------------------------------------ data shape
function datos() {
 const d = {
  poliza: s.poliza,
  fecha: s.fecha,
  contratante: {...s.contratante},
  movement: s.movement,
  periodicidad: s.periodicidad,
  otraPeriodicidad: s.otraPeriodicidad,
  domiciliacion: {...s.domiciliacion},
  motivo: s.motivo,
  cartaLugar: s.cartaLugar,
  cartaRazon: s.cartaRazon,
  beneficiarios: s.beneficiarios.map(b => ({...b})),
  agente: {...s.agente},
  otro: {tipo: s.otroTipo, nombreCorregido: s.nombreCorregido},
 };
 d.motivo=withPaymentAttachment(s.motivo,d);
 return d;
}

// The real validator, run with the parts of the form the wizard has not
// reached yet replaced by known-good placeholders. Step gates therefore reuse
// pdf.js rules instead of re-implementing them.
function datosParaEntrar(paso) {
 const d = datos();
 if (paso < 4) d.agente = {clave: 'CLAVE', zona: 'ZONA', nombre: 'Agente'};
 if (paso <= 3) d.motivo = MOTIVO_NEUTRO;
 if (paso <= 2) {
  d.movement = 'rehabilitar';
  d.periodicidad = '';
  d.otraPeriodicidad = '';
  d.otro = {tipo: '', nombreCorregido: ''};
  d.beneficiarios = [];
  d.domiciliacion = newPayment();
 }
 return d;
}

function validarEntrada(paso) {
 const check = validateH107(datosParaEntrar(paso), {measure});
 // The cancellation letter is captured in step 2: check it before moving on
 // instead of discovering a missing reason when the PDFs are generated.
 if (paso >= 3 && s.movement === 'cancelacion') {
  const carta = validarCarta(datos());
  if (carta.length) return {...check, ok: false, errors: [...check.errors, ...carta]};
 }
 return check;
}

// The richest suggested motive that still fits the two real lines of page 4,
// counting the payment-form note that withPaymentAttachment() appends.
function sugerencia() {
 return motivoSugerido(s.movement, {
  periodicidad: s.periodicidad,
  otraPeriodicidad: s.otraPeriodicidad,
  beneficiarios: s.beneficiarios.length,
  otroTipo: s.otroTipo,
  otroTexto: s.otroTexto,
  nombreCorregido: s.nombreCorregido,
  razonCancelacion: s.cartaRazon,
 }, t => splitTwoLines(withPaymentAttachment(t, s), measure, MOTIVO_LINEAS).ok);
}

function totalBeneficiarios() {
 let total = 0;
 let valido = true;
 s.beneficiarios.forEach(b => {
  const n = Number(String(b.porcentaje ?? '').trim());
  if (!Number.isFinite(n) || n <= 0 || n > 100) valido = false;
  else total += n;
 });
 return {total: Math.round(total * 100) / 100, valido};
}

function puntos(n) {
 const r = Math.round(n * 100) / 100;
 return String(r);
}

// -------------------------------------------------------------- DOM helpers
function set(path, valor) {
 const partes = path.split('.');
 let o = s;
 while (partes.length > 1) {
  const k = partes.shift();
  o = Array.isArray(o) ? o[Number(k)] : o[k];
 }
 o[partes[0]] = valor;
}

function peek(path) {
 const partes = path.split('.');
 let o = s;
 for (const k of partes) o = Array.isArray(o) ? o[Number(k)] : o[k];
 return o;
}

function invalidarPdf() {
 h107Epoch++;
 if (s.url) URL.revokeObjectURL(s.url);
 if (s.paymentUrl) URL.revokeObjectURL(s.paymentUrl);
 if (s.cartaUrl) URL.revokeObjectURL(s.cartaUrl);
 s.pdf = null;
 s.url = null;
 s.paymentPdf = null;
 s.paymentUrl = null;
 s.cartaPdf = null;
 s.cartaUrl = null;
 s.generando = false;
 s.errorGeneracion = '';
 s.waRespaldo = ''; // El mensaje de respaldo lleva la póliza: no sobrevive a un cambio de datos.
}

function render() {
 const c = document.querySelector('#content');
 if (!c || !c.querySelector('#h107Form')) return;
 const activo = document.activeElement;
 const clave = activo?.dataset?.h107
  ? `[data-h107="${activo.dataset.h107}"]${activo.dataset.valor ? `[data-valor="${activo.dataset.valor}"]` : ''}${activo.dataset.i !== undefined ? `[data-i="${activo.dataset.i}"]` : ''}`
  : '';
 c.innerHTML = vista();
 if (clave) {
  const nuevo = c.querySelector(clave);
  if (nuevo) nuevo.focus({preventScroll: true});
 }
}

function enfocar(sel) {
 const el = document.querySelector(sel);
 if (el) el.focus({preventScroll: true});
}

function aviso(texto) {
 s.avisoCompartir = texto;
 render();
}

// ------------------------------------------------------------------ SVG art
const svg = (cuerpo, clase = '') =>
 `<svg class="h107-svg ${clase}" viewBox="0 0 48 48" width="46" height="46" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${cuerpo}</svg>`;

const ICONOS = {
 periodicidad: svg('<rect x="7" y="11" width="34" height="30" rx="4"/><path d="M7 20h34M16 7v8M32 7v8"/><path d="M17 32a7 7 0 0 1 12-4"/><path d="M31 34a7 7 0 0 1-12 4"/><path d="M29 24v5h-5M19 40v-5h5"/>'),
 escudo: svg('<path d="M24 6l14 5v11c0 9-5.6 16.2-14 20-8.4-3.8-14-11-14-20V11z"/><path d="M17.5 24.5l4.5 4.5 8.5-9"/>'),
 personas: svg('<circle cx="16" cy="16" r="6"/><circle cx="33" cy="19" r="5"/><path d="M6 38c0-6 4.5-10.5 10-10.5S26 32 26 38"/><path d="M28.5 38c0-4.5 2.5-7.5 5.5-7.5s5.5 2.6 5.5 6.6"/><path d="M22.5 20.5h5"/>'),
 cancelar: svg('<path d="M12 6h15l9 9v27H12z"/><path d="M27 6v9h9"/><path d="M18 26l12 12M30 26L18 38"/>'),
 documento: svg('<path d="M12 6h15l9 9v27H12z"/><path d="M27 6v9h9"/><path d="M17 24h13M17 30h9"/><path d="M33 32.5l6.5-6.5 4 4-6.5 6.5-4.8 1z"/>'),
};

const ICO_WA = `<svg class="h107-wa" viewBox="0 0 32 32" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 5.5a11 11 0 0 1 9.4 16.7l.9 4.4-4.6-1.2A11 11 0 1 1 16 5.5z"/><path d="M12.6 11.6c.4-.3 1.4 1.5 1.6 1.9.2.4-.4 1.4-.4 1.4s.8 1.9 2.4 3 2.4 1.4 2.8 1.2c.3-.2 1-1.3 1-1.8"/></svg>`;

const ICO_FIRMA = `<svg class="h107-firma-svg" viewBox="0 0 240 56" width="100%" height="56" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path class="h107-firma-line" d="M8 42c18-30 30-36 36-30s-2 26 6 26 14-24 22-24 6 22 14 22 12-14 20-22 16-8 20 0 2 18 10 20 22-4 34-14"/><path class="h107-firma-raya" d="M14 50h210"/></svg>`;

// --------------------------------------------------------------- view pieces
function encabezado() {
 return `<div class="page-heading"><div><p class="eyebrow">FORMATO H107 · VIDA INDIVIDUAL</p><h1>Generador H107</h1><p>${e(SUBTITULO)}</p></div></div>`;
}

function barraPasos() {
 return `<ol class="h107-pasos" aria-label="Pasos del generador">${PASOS.map(p => {
  const activo = p.n === s.step;
  const listo = p.n < s.step || p.n < s.maxPaso;
  const puede = p.n <= s.maxPaso;
  return `<li class="${activo ? 'activo' : ''} ${listo ? 'listo' : ''}">
   <button type="button" data-h107="paso" data-paso="${p.n}" ${puede ? '' : 'disabled'} ${activo ? 'aria-current="step"' : ''}>
    <span class="h107-paso-num" aria-hidden="true">${listo && !activo ? '&#10003;' : p.n}</span>
    <span class="h107-paso-txt">${e(p.titulo)}</span>
   </button></li>`;
 }).join('')}</ol>`;
}

function erroresHtml() {
 if (!s.errores.length) return '';
 return `<div class="h107-errores" role="alert" tabindex="-1"><strong>Revisa estos datos antes de continuar:</strong><ul>${s.errores.map(x => `<li>${e(x)}</li>`).join('')}</ul></div>`;
}

function avisosHtml() {
 if (!s.avisos.length) return '';
 return `<div class="h107-avisos">${s.avisos.map(x => `<p>${e(x)}</p>`).join('')}</div>`;
}

function campo(path, titulo, valor, extra = '') {
 const vacio = !String(valor ?? '').trim();
 const cls = s.marcar && vacio ? 'field h107-invalid' : 'field';
 return field(path, titulo, valor, extra).replace('class="field"', `class="${cls}"`);
}

function chip(accion, valor, texto, activo, extra = '') {
 return `<button type="button" class="h107-chip ${activo ? 'on' : ''} ${s.marcar && !activo && extra === 'requerido' ? 'h107-invalid' : ''}" data-h107="${accion}" data-valor="${e(valor)}" aria-pressed="${activo}">${e(texto)}</button>`;
}

// ------------------------------------------------------------------- step 1
function paso1() {
 const c = s.contratante;
 return `<div class="stack">
  <div class="form-grid">
   ${campo('poliza', 'Número de póliza', s.poliza, 'data-model="poliza" maxlength="20" autocomplete="off" placeholder="7653456445"')}
   ${campo('fecha', 'Fecha de solicitud', s.fecha, 'data-model="fecha" type="date"')}
  </div>
  <div>
   <p class="eyebrow">CONTRATANTE PERSONA FÍSICA</p>
   <div class="form-grid">
    ${campo('contratante.paterno', 'Apellido paterno', c.paterno, 'data-model="contratante.paterno" maxlength="60" autocomplete="off"')}
    ${campo('contratante.materno', 'Apellido materno', c.materno, 'data-model="contratante.materno" maxlength="60" autocomplete="off"')}
    ${campo('contratante.nombres', 'Nombre(s)', c.nombres, 'data-model="contratante.nombres" maxlength="80" autocomplete="off"')}
   </div>
   <p class="muted h107-nota">Captura el nombre del contratante tal como aparece en la póliza. No utilizamos el nombre del agente como contratante.</p>
  </div>
  <fieldset class="h107-grupo">
   <legend>Sexo al nacer</legend>
   <div class="h107-chips">${chip('sexo', 'F', 'Femenino', c.sexo === 'F', 'requerido')}${chip('sexo', 'M', 'Masculino', c.sexo === 'M', 'requerido')}</div>
  </fieldset>
  <fieldset class="h107-grupo">
   <legend>¿Desempeña o ha desempeñado algún cargo dentro del Gobierno Municipal, Estatal o Federal durante los últimos cuatro años?</legend>
   <div class="h107-chips">${chip('gobierno', 'si', 'Sí', c.gobierno === 'si', 'requerido')}${chip('gobierno', 'no', 'No', c.gobierno === 'no', 'requerido')}</div>
   ${c.gobierno === 'si' ? `<div class="form-grid h107-reveal">
    ${campo('contratante.cargo', 'Cargo desempeñado', c.cargo, 'data-model="contratante.cargo" maxlength="60" autocomplete="off"')}
    ${campo('contratante.dependencia', 'Dependencia gubernamental', c.dependencia, 'data-model="contratante.dependencia" maxlength="60" autocomplete="off"')}
   </div>` : ''}
  </fieldset>
 </div>`;
}

// ------------------------------------------------------------------- step 2
function tarjetasMovimiento() {
 return `<div class="h107-movs">${MOVIMIENTOS.map(m => `
  <button type="button" class="h107-mov ${s.movement === m.id ? 'on' : ''}" data-h107="movimiento" data-valor="${m.id}" aria-pressed="${s.movement === m.id}">
   <span class="h107-mov-ico" aria-hidden="true">${ICONOS[m.icono]}</span>
   <span class="h107-mov-txt"><strong>${e(m.titulo)}</strong><small>${e(m.desc)}</small></span>
   <span class="h107-mov-check" aria-hidden="true">&#10003;</span>
  </button>`).join('')}</div>`;
}

function panelPeriodicidad() {
 return `<div class="stack h107-reveal">
  <div class="form-grid">
   <label class="field">Periodicidad actual<select data-model="periodicidadOrigen">${options(FRECUENCIAS,s.periodicidadOrigen,'Selecciona')}</select></label>
   <label class="field">Periodicidad solicitada<select data-model="periodicidadDestino">${options(FRECUENCIAS.filter(f=>f!==s.periodicidadOrigen),s.periodicidadDestino,'Selecciona')}</select></label>
  </div>
  <div class="callout">${e(NOTAS_MOVIMIENTO.periodicidad)}</div>
 </div>`;
}

function panelRehabilitar() {
 return `<div class="callout h107-reveal">${e(NOTAS_MOVIMIENTO.rehabilitar)}</div>`;
}

function panelBeneficiarios() {
 const bs = s.beneficiarios;
 return `<div class="stack h107-reveal">
  <div class="h107-ben-head">
   <h3>Beneficiarios</h3>
   <button type="button" class="button secondary small" data-h107="ben-add" ${bs.length >= MAX_BENEFICIARIOS_UI ? 'disabled' : ''}>＋ Agregar beneficiario</button>
  </div>
  ${bs.length > MAX_BENEFICIARIOS ? `<p class="callout">${e(PARENTESCO_AVISO)}</p>` : ''}
  ${bs.map((b, i) => tarjetaBeneficiario(b, i)).join('')}
  ${distribucionHtml()}
  <p class="h107-nota-mini">${e(NOTA_BENEFICIARIOS)}</p>
  <p class="h107-nota-mini">${e(ADVERTENCIA_MENORES)}</p>
  <div class="callout">${e(NOTAS_MOVIMIENTO.beneficiarios)}</div>
 </div>`;
}

function tarjetaBeneficiario(b, i) {
 const invalido = s.marcar;
 return `<article class="h107-ben ${invalido && !String(b.paterno).trim() ? 'h107-invalid' : ''}">
  <header><strong>Beneficiario ${i + 1}</strong>${s.beneficiarios.length > 1 ? `<button type="button" class="h107-ben-del" data-h107="ben-del" data-i="${i}" aria-label="Eliminar beneficiario ${i + 1}">Eliminar</button>` : ''}</header>
  <div class="form-grid h107-ben-grid">
   ${campo(`beneficiarios.${i}.materno`, 'Apellido materno', b.materno, `data-model="beneficiarios.${i}.materno" maxlength="60" autocomplete="off"`)}
   ${campo(`beneficiarios.${i}.paterno`, 'Apellido paterno', b.paterno, `data-model="beneficiarios.${i}.paterno" maxlength="60" autocomplete="off"`)}
   ${campo(`beneficiarios.${i}.nombres`, 'Nombre(s)', b.nombres, `data-model="beneficiarios.${i}.nombres" maxlength="80" autocomplete="off"`)}
   <label class="field">Parentesco<select data-model="beneficiarios.${i}.parentesco">${options(PARENTESCO, b.parentesco, 'Selecciona')}</select></label>
   ${b.parentesco === 'Otro' ? campo(`beneficiarios.${i}.parentescoOtro`, 'Especifica el parentesco', b.parentescoOtro, `data-model="beneficiarios.${i}.parentescoOtro" maxlength="30" autocomplete="off"`) : ''}
   ${campo(`beneficiarios.${i}.porcentaje`, 'Porcentaje de suma asegurada', b.porcentaje, `data-model="beneficiarios.${i}.porcentaje" inputmode="decimal" maxlength="6" placeholder="0" autocomplete="off"`)}
   ${campo(`beneficiarios.${i}.fecha`, 'Fecha de nacimiento', b.fecha, `data-model="beneficiarios.${i}.fecha" type="date"`)}
  </div>
 </article>`;
}

function distribucionHtml() {
 const {total, valido} = totalBeneficiarios();
 const pend = Math.round((100 - total) * 100) / 100;
 const pct = Math.max(0, Math.min(100, total));
 let clase = 'mal';
 let texto;
 if (!valido) texto = 'Los porcentajes deben ser números mayores a 0 y hasta 100.';
 else if (pend > 0) texto = `Faltan ${puntos(pend)} puntos porcentuales.`;
 else if (pend < 0) texto = `Sobran ${puntos(-pend)} puntos porcentuales.`;
 else {
  clase = 'ok';
  texto = 'Distribución correcta: 100% de la suma asegurada.';
 }
 return `<div class="h107-dist ${clase}" id="h107Dist" aria-live="polite">
  <div class="h107-dist-top"><span>Distribución de suma asegurada</span><strong>${puntos(total)}% asignado</strong></div>
  <div class="h107-barra"><span style="width:${pct}%"></span></div>
  <p>${e(texto)}</p>
 </div>`;
}

function panelOtro() {
 return `<div class="stack h107-reveal">
  <fieldset class="h107-grupo">
   <legend>¿Qué movimiento necesitas?</legend>
   <div class="h107-chips h107-chips-wrap">${OTROS_TIPOS.map(t => chip('otro-tipo', t.id, t.etiqueta, s.otroTipo === t.id)).join('')}</div>
  </fieldset>
  ${s.otroTipo === 'corregir_nombre'
   ? `<div class="form-grid">${campo('nombreCorregido', 'Nombre corregido del Asegurado', s.nombreCorregido, 'data-model="nombreCorregido" maxlength="86" autocomplete="off"')}</div>`
   : `<div class="h107-otro-guia">
      <p class="eyebrow">DESCRIBE EL TIPO DE MOVIMIENTO</p>
      <p>En el motivo indica qué cambio realizas, por ejemplo:</p>
      <ul>${OTRO_MOVIMIENTO_EJEMPLOS.map(x => `<li>${e(x)}</li>`).join('')}</ul>
      <p class="h107-otro-nota">${e(OTRO_MOVIMIENTO_NOTA_ISE)}</p>
     </div>
     <label class="field">Describe el movimiento<textarea data-model="otroTexto" maxlength="500" rows="3" placeholder="Ej.: Añadir cobertura ISE; su suma asegurada es igual o menor a la cobertura básica por fallecimiento.">${e(s.otroTexto)}</textarea></label>`}
  <div class="callout">${e(NOTAS_MOVIMIENTO.otro)}</div>
 </div>`;
}

function panelCancelacion() {
 return `<div class="stack h107-reveal">
  <fieldset class="h107-grupo">
   <legend>¿Por qué cancela tu cliente?</legend>
   <div class="h107-chips h107-chips-wrap">${RAZONES_CANCELACION.map(r => chip('razon-cancelacion', r.id, r.etiqueta, s.cartaRazon === r.id)).join('')}</div>
   <p class="muted h107-nota">La razón se usa en el motivo del H107; la carta no la menciona.</p>
  </fieldset>
  <div class="form-grid">
   ${campo('cartaLugar', 'Lugar de la carta', s.cartaLugar, 'data-model="cartaLugar" maxlength="80" autocomplete="off"')}
  </div>
  <p class="callout">${e(CARTA_RESUMEN)}</p>
  <div class="callout">${e(NOTAS_MOVIMIENTO.cancelacion)}</div>
 </div>`;
}

function sugerenciaHtml() {
 if (!s.movement) return '';
 return `<div class="h107-sug"><p class="eyebrow">TEXTO SUGERIDO PARA EL MOTIVO</p><p id="h107Sugerencia">${e(withPaymentAttachment(sugerencia(),s))}</p></div>`;
}

function paso2() {
 if (!s.movement) return `<div class="stack">${tarjetasMovimiento()}<p class="muted">Elige el movimiento que quieres solicitar. El texto sugerido del motivo se adapta a tu selección.</p></div>`;
 const panel = s.movement === 'periodicidad' ? panelPeriodicidad()
  : s.movement === 'rehabilitar' ? panelRehabilitar()
  : s.movement === 'beneficiarios' ? panelBeneficiarios()
  : s.movement === 'cancelacion' ? panelCancelacion()
  : panelOtro();
 return `<div class="stack">${tarjetasMovimiento()}${panel}${s.movement === 'cancelacion' ? '' : paymentPanel(s)}${sugerenciaHtml()}</div>`;
}

// ------------------------------------------------------------------- step 3
function paso3() {
 const motive=datos().motivo;
 const split = splitTwoLines(motive, measure, MOTIVO_LINEAS);
 const largo = motive.length > MOTIVO_MAX_CHARS;
 return `<div class="stack">
  <label class="field ${!split.ok && s.motivo.trim() ? 'h107-invalid' : ''}" id="h107MotivoLabel">Motivo de la solicitud
   <textarea data-model="motivo" maxlength="600" rows="3" placeholder="Escribe el motivo de tu solicitud.">${e(s.motivo)}</textarea>
   <small>${motive.length} de ${MOTIVO_MAX_CHARS} caracteres aproximados${largo ? ' · el texto ya excede el espacio de los dos renglones' : ''}</small>
  </label>
  ${paymentIncluded(s)?`<p class="callout">${e(paymentAttachment(s))} Esta leyenda se agrega al motivo del H107.</p>`:''}
  ${!split.ok && s.motivo.trim() ? `<div class="h107-errores h107-motivo-error" role="alert"><ul><li>${split.reason === 'palabra'
   ? 'Hay una palabra que no cabe en los renglones del formato; rescribe la frase.'
   : `El motivo no cabe en los dos renglones del formato: sobran ${split.rest.length} caracteres. Resume el texto sin borrar información; nunca se recorta automáticamente.`}</li></ul></div>` : ''}
  <div class="actions">
   <button type="button" class="button subtle small" data-h107="restaurar" ${s.motivoEditado ? '' : 'hidden'}>Restaurar el texto sugerido</button>
  </div>
  <div class="h107-lineas" aria-hidden="true">
   <p class="eyebrow">ASÍ SE DIVIDIRÁ EN EL FORMATO (PÁGINA 4)</p>
   <span>${e(split.lines[0] || '—')}</span>
   <span>${e(split.lines[1] || '—')}</span>
  </div>
  <div>
   <p class="eyebrow">DATOS DEL AGENTE</p>
   <div class="form-grid h107-agente">
    ${campo('agente.clave', 'Clave', s.agente.clave, 'data-model="agente.clave" maxlength="14" autocomplete="off"')}
    ${campo('agente.zona', 'Zona', s.agente.zona, 'data-model="agente.zona" maxlength="16" autocomplete="off"')}
    ${campo('agente.nombre', 'Nombre completo', s.agente.nombre, 'data-model="agente.nombre" maxlength="60" autocomplete="off"')}
   </div>
   <p class="muted h107-nota">Captura la clave y zona asignadas al agente. No se inventan ni se obtienen automáticamente de la póliza. Las firmas del H107 permanecen en blanco.</p>
  </div>
 </div>`;
}

// ------------------------------------------------------------------- step 4
function resumen() {
 const mov = MOVIMIENTOS.find(m => m.id === s.movement);
 const c = s.contratante;
 const {total} = totalBeneficiarios();
 const nombre = [c.paterno, c.materno, c.nombres].filter(Boolean).join(' ');
 const bs = s.movement === 'beneficiarios'
  ? `<div><dt>Beneficiarios</dt><dd>${s.beneficiarios.map(b => `${e([b.paterno, b.materno, b.nombres].filter(Boolean).join(' '))} · ${e(b.parentesco === 'Otro' ? b.parentescoOtro || 'Otro' : b.parentesco)} · ${e(String(b.porcentaje))}%`).join('<br>')}<br><strong>Total: ${puntos(total)}%</strong></dd></div>`
  : '';
 return `<dl class="facts h107-resumen">
  <div><dt>Póliza</dt><dd>${e(s.poliza)}</dd></div>
  <div><dt>Fecha de solicitud</dt><dd>${e(formatFecha(s.fecha))}</dd></div>
  <div><dt>Contratante</dt><dd>${e(nombre)}</dd></div>
  <div><dt>Movimiento</dt><dd>${e(mov ? mov.titulo : '—')}</dd></div>
  ${paymentIncluded(s)?`<div><dt>Formato adicional</dt><dd>${e(paymentTitle(s.domiciliacion.tarjeta))} · datos bancarios ocultos en este resumen.</dd></div>`:''}
  ${bs}
  <div><dt>Clave</dt><dd>${e(s.agente.clave || '—')}</dd></div>
  <div><dt>Zona</dt><dd>${e(s.agente.zona || '—')}</dd></div>
  <div><dt>Nombre del agente</dt><dd>${e(s.agente.nombre)}</dd></div>
 </dl>`;
}

function bloqueGeneracion() {
 if (s.generando) {
  return `<div class="h107-carga" role="status"><span class="h107-spin" aria-hidden="true"></span><span>Generando tu H107 con la plantilla oficial…</span></div>`;
 }
 if (s.errorGeneracion) {
  return `<div class="h107-errores" role="alert"><ul><li>${e(s.errorGeneracion)}</li></ul></div>
   <div class="actions"><button type="button" class="button" data-h107="generar">Reintentar</button><button type="button" class="button secondary" data-h107="paso" data-paso="3">Volver a revisar</button></div>`;
 }
 if (!s.pdf) {
  return `<div class="actions"><button type="button" class="button" data-h107="generar">Generar mi H107</button></div>`;
 }
 return `<div class="actions">
   <button type="button" class="button" data-h107="descargar">Descargar H107 ↓</button>
   ${s.cartaPdf?`<button type="button" class="button" data-h107="descargar-carta">Descargar carta de cancelación ↓</button>`:''}
   ${s.paymentPdf?`<button type="button" class="button secondary" data-h107="descargar-cobro">Descargar ${e(paymentTitle(s.domiciliacion.tarjeta))} ↓</button>`:''}
   <button type="button" class="button secondary" data-h107="generar">Regenerar</button>
  </div>
  <p class="muted">Documento generado en tu navegador con la plantilla oficial: 5 páginas, sin marca de agua y con los espacios de firma en blanco.${s.cartaPdf?' La carta de cancelación se genera también en tu navegador y va junto con el H107: el cliente la firma y envías los dos documentos.':''}${s.paymentPdf?' Descarga también el formato de cobro, revísalo y adjúntalo firmado junto al H107. No se envía automáticamente a GNP.':''}</p>`;
}

function vistaPrevia() {
 if (!s.pdf || !s.url) return '';
 return `<div class="h107-preview-wrap"><h3>Vista previa del H107</h3>
  <iframe class="h107-preview" src="${e(s.url)}" title="Vista previa del H107 generado"></iframe></div>`;
}

function guiaFirma() {
 // En una cancelación el H107 no pasa por firma digital: se descargan los dos
 // documentos y quien firma es el cliente, sobre la carta.
 if (s.movement === 'cancelacion') {
  return `<section class="guide h107-guia">
   <div class="h107-firma-card" aria-hidden="true">${ICO_FIRMA}<small>Ilustración de firma: el documento se firma fuera del portal.</small></div>
   <p class="eyebrow">CANCELACIÓN</p>
   <h3>Descarga el H107 y la carta de cancelación</h3>
   <p>La cancelación no necesita firma digital del H107: solo se descargan los documentos. La carta es la que firma tu cliente.</p>
   <ol>
    <li>Descarga el H107 y la carta de cancelación.</li>
    <li>Pide a tu cliente que revise y firme la carta, y que te comparta los dos anexos que la carta menciona: su identificación oficial vigente y el estado de cuenta de la cuenta donde se hacía el cargo.</li>
    <li>Envía el H107, la carta firmada, la identificación y el estado de cuenta a tu coordinador.</li>
   </ol>
   <p class="h107-aviso"><strong>Aviso:</strong> ${e(AVISO_ENVIO)}</p>
   <p class="h107-aviso">${e(AVISO_FIRMA_PORTAL)}</p>
  </section>`;
 }
 return `<section class="guide h107-guia">
  <div class="h107-firma-card" aria-hidden="true">${ICO_FIRMA}<small>Ilustración de firma: el documento se firma fuera del portal.</small></div>
  <p class="eyebrow">FIRMA DIGITAL GNP</p>
  <h3>${e(GUIA_TITULO)}</h3>
  <p>${e(GUIA_DESC)}</p>
  <div class="actions"><button type="button" class="button secondary" data-route="help">Ver videos en Ayuda y Guía →</button></div>
  <ol>${PASOS_FIRMA.map(p => `<li>${e(p)}</li>`).join('')}</ol>
  <p class="h107-aviso"><strong>Aviso:</strong> ${e(AVISO_ENVIO)}</p>
  <p class="h107-aviso">${e(AVISO_FIRMA_PORTAL)}</p>
 </section>`;
}

function tarjetaCompartir() {
 const hayArchivo = !!s.archivo;
 const cancelacion = s.movement === 'cancelacion';
 return `<section class="card h107-share">
  <h3>${e(cancelacion ? 'Último paso: comparte el H107 y la carta firmada' : COMPARTIR_TITULO)}</h3>
  <p class="muted">${e(cancelacion
   ? 'Cuando tu cliente haya firmado la carta de cancelación, comparte el H107 y la carta con tu coordinador para continuar el trámite.'
   : COMPARTIR_DESC)}</p>
  <div class="actions">
   <button type="button" class="button h107-wa-btn" data-h107="compartir">${ICO_WA} Compartir por WhatsApp</button>
   <label class="button secondary h107-file">${cancelacion ? 'Seleccionar carta firmada' : 'Seleccionar H107 firmado'}
    <input type="file" accept="application/pdf,.pdf" data-h107-archivo aria-label="${cancelacion ? 'Seleccionar carta de cancelación firmada en PDF' : 'Seleccionar H107 firmado en PDF'}">
   </label>
  </div>
  ${hayArchivo ? `<p class="muted h107-nota">Archivo listo: ${e(s.archivo.name)}${cancelacion && s.pdf ? ' · se comparte junto con el H107 generado.' : ''}</p>` : `<p class="muted h107-nota">${cancelacion
   ? 'Selecciona la carta firmada por tu cliente: el H107 generado se adjunta solo. Si tu navegador no permite compartir archivos, se abrirá WhatsApp con el mensaje y deberás adjuntar los dos documentos manualmente.'
   : 'Selecciona el PDF firmado por tu cliente solo si tu navegador permite compartirlo; en caso contrario se abrirá WhatsApp con el mensaje y deberás adjuntarlo manualmente.'}</p>`}
  ${s.archivoError ? `<div class="h107-errores" role="alert"><ul><li>${e(s.archivoError)}</li></ul></div>` : ''}
  ${s.avisoCompartir ? `<div class="callout" role="status">${e(s.avisoCompartir)}</div>` : ''}
  ${s.waRespaldo ? `<div class="actions"><a class="button secondary" href="${e(s.waRespaldo)}" target="_blank" rel="noopener">Abrir WhatsApp</a></div>` : ''}
 </section>`;
}

function paso4() {
 return `<div class="stack">
  ${resumen()}
  ${bloqueGeneracion()}
  ${vistaPrevia()}
  ${guiaFirma()}
  ${tarjetaCompartir()}
 </div>`;
}

function cuerpo() {
 if (s.step === 1) return paso1();
 if (s.step === 2) return paso2();
 if (s.step === 3) return paso3();
 return paso4();
}

function navegacion() {
 const atras = `<button type="button" class="button secondary" data-h107="paso" data-paso="${s.step - 1}">← Anterior</button>`;
 if (s.step === 1) return `<button type="submit" class="button">Continuar →</button>`;
 if (s.step === 4) {
  return `${atras}<button type="button" class="button subtle" data-h107="reiniciar">Empezar de nuevo</button>`;
 }
 const siguiente = s.step === 3
  ? `<button type="submit" class="button">Revisar y generar →</button>`
  : `<button type="submit" class="button">Continuar →</button>`;
 return `${atras}${siguiente}`;
}

function vista() {
 const cuerpoHtml = cuerpo();
 return `${encabezado()}${barraPasos()}
  <section class="card h107-card">
   <h2 id="h107Titulo" tabindex="-1">Paso ${s.step} de 4 · ${e(PASOS[s.step - 1].titulo)}</h2>
   ${erroresHtml()}
   <form id="h107Form" novalidate>${cuerpoHtml}<div class="h107-nav">${navegacion()}</div></form>
  </section>
  ${avisosHtml()}`;
}

// ------------------------------------------------------------------- actions
function irA(paso) {
 if (paso < 1 || paso > 4) return;
 if (paso > s.step) {
  const check = validarEntrada(paso);
  if (!check.ok) {
   s.errores = check.errors;
   s.marcar = true;
   render();
   enfocar('.h107-errores');
   return;
  }
 }
 s.errores = [];
 s.marcar = false;
 if (paso === 3 && !s.motivoEditado) s.motivo = sugerencia();
 const cambio = paso !== s.step;
 s.step = paso;
 s.maxPaso = Math.max(s.maxPaso, paso);
 render();
 if (cambio) window.scrollTo({top: 0});
 if (paso === 4 && !s.pdf && !s.generando) generar();
 enfocar('#h107Titulo');
}

async function plantilla(kind='h107') {
 if (plantillaBytes[kind]) return plantillaBytes[kind];
 const epoch=h107Epoch;
 const {url} = await command('h107_template',{kind});
 const res = await fetch(url, {cache: 'no-store', referrerPolicy: 'no-referrer'});
 if (!res.ok) throw new Error('No se pudo cargar la plantilla H107 privada. Contacta a tu coordinador.');
 const bytes = new Uint8Array(await res.arrayBuffer());
 if (bytes.length > 4 * 1024 * 1024 || new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
  throw new Error('La plantilla H107 no es un PDF válido.');
 }
 if(epoch!==h107Epoch)throw new Error('Los datos cambiaron durante la generación. Revisa y genera de nuevo.');
 plantillaBytes[kind] = bytes;
 return bytes;
}

async function generar() {
 if (s.generando) return;
 const epoch = h107Epoch;
 const snapshot=datos();
 s.generando = true;
 s.errorGeneracion = '';
 s.avisoCompartir = '';
 render();
 try {
  const check = validateH107(snapshot, {measure});
  s.avisos = check.warnings;
  if (!check.ok) {
   s.errores = check.errors;
   s.marcar = true;
   return;
  }
  s.errores = [];
  s.marcar = false;
  const cartaErrs = snapshot.movement === 'cancelacion' ? validarCarta(snapshot) : [];
  if (cartaErrs.length) {
   s.errores = cartaErrs;
   s.marcar = true;
   return;
  }
  const template=await plantilla();
  const paymentTemplate=paymentIncluded(snapshot)?await plantilla(snapshot.domiciliacion.tarjeta):null;
  const [bytes,paymentBytes,cartaBytes]=await Promise.all([
   buildH107({templateBytes:template,data:snapshot}),
   paymentTemplate?buildPaymentPdf({templateBytes:paymentTemplate,data:snapshot}):null,
   snapshot.movement==='cancelacion'?buildCarta({data:snapshot}):null,
  ]);
  if (epoch !== h107Epoch) return; // La sesión cambió durante la generación.
  if (s.url) URL.revokeObjectURL(s.url);
  if (s.paymentUrl) URL.revokeObjectURL(s.paymentUrl);
  if (s.cartaUrl) URL.revokeObjectURL(s.cartaUrl);
  s.pdf = bytes;
  s.url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
  s.paymentPdf=paymentBytes;
  s.paymentUrl=paymentBytes?URL.createObjectURL(new Blob([paymentBytes],{type:'application/pdf'})):null;
  s.cartaPdf=cartaBytes;
  s.cartaUrl=cartaBytes?URL.createObjectURL(new Blob([cartaBytes],{type:'application/pdf'})):null;
 } catch (err) {
  if (epoch === h107Epoch) s.errorGeneracion = err?.message || 'No fue posible generar el H107.';
 } finally {
  if (epoch === h107Epoch) {s.generando = false; render();}
 }
}

// Safari en iOS no guarda un archivo blob con `<a download>` de forma fiable:
// si el dispositivo ofrece la hoja de compartir se entrega ahí (Guardar en
// Archivos, AirDrop, WhatsApp) y sólo cuando no existe se usa la descarga
// clásica, con `window.open` como último recurso para el navegador que
// ignora el atributo download. Compartida por el H107, el formato de cobro y
// la carta de cancelación.
async function entregar(bytes, url, nombre, texto) {
 if (!bytes || !url) return;
 if (typeof File === 'function' && typeof navigator?.canShare === 'function') {
  const file = new File([bytes], nombre, {type: 'application/pdf'});
  if (navigator.canShare({files: [file]})) {
   try {
    // Solo el archivo: con texto, «Guardar en Archivos» de iOS puede crear
    // además un .txt junto al PDF. El texto queda como título de la hoja.
    await navigator.share({files: [file], title: texto || nombre});
    return;
   } catch (err) {
    if (err?.name === 'AbortError') return; // El agente canceló desde la hoja.
    // Sin compartir disponible: se continúa con la descarga normal.
   }
  }
 }
 const a = document.createElement('a');
 a.href = url;
 a.download = nombre;
 document.body.appendChild(a);
 if ('download' in a) a.click();
 else window.open(url, '_blank', 'noopener');
 a.remove();
}

async function descargar(payment=false) {
 const bytes = payment?s.paymentPdf:s.pdf;
 const url = payment?s.paymentUrl:s.url;
 const nombre = payment
  ? `${s.domiciliacion.tarjeta==='debito'?'DOMICILIACION-BANCARIA':'CARGO-TARJETA-CREDITO'}-${safeFileName(s.poliza).slice(5)}`
  : safeFileName(s.poliza);
 await entregar(bytes, url, nombre, `H107 de la póliza ${s.poliza.trim()}`);
}

async function descargarCarta() {
 await entregar(s.cartaPdf, s.cartaUrl, cartaFileName(s.poliza),
  `Carta de cancelación de la póliza ${s.poliza.trim()}`);
}

function textoWhatsApp() {
 return mensajeWhatsApp({poliza: s.poliza.trim(), motivo: motivoCorto(datos()), cancelacion: s.movement === 'cancelacion'});
}

// In a cancellation the agent selects the letter signed by the client; the H107
// generated here travels with it so both documents arrive together.
function archivosCompartir() {
 const arch = s.archivo;
 if (!arch) return [];
 if (s.movement !== 'cancelacion' || !s.pdf || typeof File !== 'function') return [arch];
 return [new File([s.pdf], safeFileName(s.poliza), {type: 'application/pdf'}), arch];
}

// The share sheet must open straight from the tap: Safari on iOS only allows
// navigator.share() right after a user gesture, so no confirm() goes first
// (the sheet itself can be cancelled). If sharing fails, a WhatsApp link the
// agent taps directly is offered, since window.open after an await is blocked.
async function compartir() {
 const texto = textoWhatsApp();
 const url = waUrl(texto);
 const arch = s.archivo;
 const cancelacion = s.movement === 'cancelacion';
 const archivos = archivosCompartir();
 s.waRespaldo = '';
 if (arch && navigator.share && navigator.canShare && navigator.canShare({files: archivos})) {
  try {
   await navigator.share({files: archivos, text: texto, title: cancelacion ? 'Cancelación de póliza' : 'H107 firmado'});
   aviso('Se abrió el selector de compartir de tu dispositivo. Confirma el envío en la aplicación que elijas.');
  } catch (err) {
   if (err?.name === 'AbortError') {aviso('No se compartió el archivo. Puedes usar el botón de nuevo cuando quieras.'); return;}
   s.waRespaldo = url;
   aviso(`No fue posible adjuntar los archivos desde el navegador. Toca «Abrir WhatsApp» y adjunta ${cancelacion ? 'el H107 y la carta firmada' : 'el H107 firmado'} manualmente.`);
  }
  return;
 }
 window.open(url, '_blank', 'noopener');
 const documentos = cancelacion ? 'el H107 y la carta firmada' : 'el H107 firmado';
 aviso(arch
  ? `Tu navegador no permite adjuntar archivos automáticamente: se abrió WhatsApp con el mensaje y deberás adjuntar ${documentos} en la conversación.`
  : `Se abrió WhatsApp con el mensaje para tu coordinador. Adjunta ${documentos} manualmente cuando tu cliente haya firmado.`);
}

function actualizarSugerencia() {
 const el = document.querySelector('#h107Sugerencia');
 if (el) el.textContent = withPaymentAttachment(sugerencia(),s);
}

function actualizarDist() {
 const el = document.querySelector('#h107Dist');
 if (el) el.outerHTML = distribucionHtml();
}

function actualizarMotivo() {
 const motive=datos().motivo;
 const split = splitTwoLines(motive, measure, MOTIVO_LINEAS);
 const label = document.querySelector('#h107MotivoLabel');
 if (!label) return;
 label.classList.toggle('h107-invalid', !split.ok && !!s.motivo.trim());
 const contador = label.querySelector('small');
 if (contador) {
  contador.textContent = `${motive.length} de ${MOTIVO_MAX_CHARS} caracteres aproximados${motive.length > MOTIVO_MAX_CHARS ? ' · el texto ya excede el espacio de los dos renglones' : ''}`;
 }
 const html = !split.ok && s.motivo.trim()
  ? `<ul><li>${split.reason === 'palabra'
    ? 'Hay una palabra que no cabe en los renglones del formato; rescribe la frase.'
    : `El motivo no cabe en los dos renglones del formato: sobran ${split.rest.length} caracteres. Resume el texto sin borrar información; nunca se recorta automáticamente.`}</li></ul>`
  : '';
 const cont = document.querySelector('#h107Form');
 if (!cont) return;
 const caja = cont.querySelector('.h107-motivo-error');
 if (caja) caja.innerHTML = html;
 else if (html) {
  const div = document.createElement('div');
  div.className = 'h107-errores h107-motivo-error';
  div.setAttribute('role', 'alert');
  div.innerHTML = html;
  label.insertAdjacentElement('afterend', div);
 }
}

// ------------------------------------------------------------------ handlers
function onClick(ev) {
 const b = ev.target.closest('[data-h107]');
 if (!b) return;
 const accion = b.dataset.h107;
 const valor = b.dataset.valor;
 if (accion === 'paso') irA(Number(b.dataset.paso));
 else if (accion === 'sexo') {s.contratante.sexo = valor; invalidarPdf(); render(); enfocar('[data-h107="sexo"][data-valor="' + valor + '"]');}
 else if (accion === 'gobierno') {s.contratante.gobierno = valor; invalidarPdf(); render();}
 else if (accion === 'movimiento') {
  s.movement = valor;
  // La domiciliación no aplica a una cancelación: se limpia al entrar en ella.
  if (valor === 'cancelacion' || !paymentIncluded(s)) s.domiciliacion = newPayment();
  if (valor === 'beneficiarios' && !s.beneficiarios.length) s.beneficiarios = [nuevoBeneficiario('100')];
  if (!s.motivoEditado) s.motivo = sugerencia();
  invalidarPdf();
  render();
 }
 else if (accion === 'periodicidad') {
  s.periodicidad = valor;
  if (!s.motivoEditado) s.motivo = sugerencia();
  invalidarPdf();
  render();
 }
 else if (accion === 'otro-tipo') {
  s.otroTipo = valor;
  if (!s.motivoEditado) s.motivo = sugerencia();
  invalidarPdf();
  render();
 }
 else if (accion === 'ben-add') {s.beneficiarios.push(nuevoBeneficiario()); if (!s.motivoEditado) s.motivo = sugerencia(); invalidarPdf(); render();}
 else if (accion === 'ben-del') {
  const i = Number(b.dataset.i);
  if (s.beneficiarios.length > 1) s.beneficiarios.splice(i, 1);
  if (!s.motivoEditado) s.motivo = sugerencia();
  invalidarPdf();
  render();
 }
 else if (accion === 'razon-cancelacion') {
  s.cartaRazon = razonCancelacion(valor).id;
  if (!s.motivoEditado) s.motivo = sugerencia();
  invalidarPdf();
  render();
 }
 else if (accion === 'restaurar') {s.motivo = sugerencia(); s.motivoEditado = false; render();}
 else if (accion === 'generar') generar();
 else if (accion === 'descargar') descargar();
 else if (accion === 'descargar-cobro') descargar(true);
 else if (accion === 'descargar-carta') descargarCarta();
 else if (accion === 'compartir') compartir();
 else if (accion === 'reiniciar') {
  if (!confirm('Se borrarán los datos capturados en este H107. ¿Continuar?')) return;
  if (s.url) URL.revokeObjectURL(s.url);
  if (s.paymentUrl) URL.revokeObjectURL(s.paymentUrl);
  if (s.cartaUrl) URL.revokeObjectURL(s.cartaUrl);
  h107Epoch++;
  const nombre = perfil?.full_name || '';
  s = nuevo();
  s.agente.nombre = nombre;
  render();
  enfocar('#h107Titulo');
 }
}

function onModel(ev) {
 const el = ev.target;
 const path = el.dataset?.model;
 if (!path) return;
 if(path==='domiciliacion.vencimiento'){
  const deleting=ev.inputType?.startsWith('delete')||false;
  const before=el.value.slice(0,el.selectionStart??el.value.length).replace(/\D/g,'').length;
  el.value=formatExpiryInput(el.value,{deleting});
  let caret=0,count=0;
  while(caret<el.value.length&&count<before){if(/\d/.test(el.value[caret]))count++;caret++;}
  if(!deleting&&el.value[caret]==='/')caret++;
  el.setSelectionRange(caret,caret);
 }
 set(path, el.type==='checkbox'?el.checked:el.value);
 invalidarPdf();
 if(path==='periodicidadOrigen'||path==='periodicidadDestino'){
  if(s.periodicidadOrigen===s.periodicidadDestino)s.periodicidadDestino='';
  s.periodicidad=s.periodicidadOrigen&&s.periodicidadDestino?`${s.periodicidadOrigen} a ${s.periodicidadDestino.toLowerCase()}`:'';
  if(!paymentIncluded(s))s.domiciliacion=newPayment();
  if(paymentRequired(s))s.domiciliacion.modalidad='automatico';
  if(!s.motivoEditado)s.motivo=sugerencia();
  render();return;
 }
 if(['domiciliacion.incluir','domiciliacion.tarjeta','domiciliacion.mismoTitular'].includes(path)){
  // Switching card type discards the other card's sensitive values.
  if(path==='domiciliacion.tarjeta'){
   s.domiciliacion.clabe='';s.domiciliacion.debito='';s.domiciliacion.banco='';
   s.domiciliacion.credito='';s.domiciliacion.vencimiento='';s.domiciliacion.red='';
  }
  if(path==='domiciliacion.incluir'&&!el.checked)s.domiciliacion=newPayment();
  if(path==='domiciliacion.mismoTitular'&&el.value==='si'){s.domiciliacion.titular='';s.domiciliacion.parentesco='';}
  render();return;
 }
 if (path === 'motivo') {
  s.motivoEditado = true;
  actualizarMotivo();
  return;
 }
 if (path === 'otraPeriodicidad' || path === 'otroTexto' || path === 'nombreCorregido') {
  if (!s.motivoEditado) s.motivo = sugerencia();
  actualizarSugerencia();
  return;
 }
 if (path.endsWith('.parentesco')) {
  render();
  return;
 }
 if (path.endsWith('.porcentaje')) {
  actualizarDist();
  el.classList.toggle('h107-invalid', !/^(\d+(\.\d{1,2})?)$/.test(el.value.trim()) || Number(el.value) <= 0 || Number(el.value) > 100);
 }
}

function onSubmit(ev) {
 ev.stopPropagation();
 ev.preventDefault();
 irA(s.step + 1);
}

function onChangeArchivo(ev) {
 const el = ev.target;
 if (!el.matches?.('input[data-h107-archivo]')) return;
 const f = el.files?.[0] || null;
 s.archivoError = '';
 if (f && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) {
  s.archivo = null;
  s.archivoError = s.movement === 'cancelacion'
   ? 'Selecciona el PDF de la carta de cancelación firmada.'
   : 'Selecciona un archivo PDF del H107 firmado.';
 } else {
  s.archivo = f;
 }
 render();
}

function enlazar(cont) {
 cont.addEventListener('click', onClick);
 cont.addEventListener('input', onModel);
 cont.addEventListener('change', ev => {
  if (ev.target.matches?.('input[data-h107-archivo]')) {onChangeArchivo(ev); return;}
  onModel(ev);
 });
 cont.addEventListener('submit', onSubmit);
}

// ---------------------------------------------------------------- entry point
export function h107View(appState) {
 const usuario = appState?.session?.user?.id || null;
 // Nunca compartir datos temporales de un asegurado entre cuentas del navegador.
 if (usuario !== ultimoUsuario) {
  resetH107();
  ultimoUsuario = usuario;
 }
 perfil = appState?.profile || null;
 if (perfil?.full_name && !s.agente.nombre) s.agente.nombre = perfil.full_name;
 // El contratante es EL CLIENTE, no el agente. No autocompletarlo con el perfil.

 const cont = document.querySelector('#content');
 if (cont && !cont.dataset.h107) {
  cont.dataset.h107 = '1';
  enlazar(cont);
 }
 if (s.step === 4 && !s.pdf && !s.generando && !s.errorGeneracion) setTimeout(generar, 0);
 return vista();
}

// Liberar bytes personales cuando cambia o termina una sesión.
export function resetH107() {
 h107Epoch++;
 if (s.url) URL.revokeObjectURL(s.url);
 if (s.paymentUrl) URL.revokeObjectURL(s.paymentUrl);
 if (s.cartaUrl) URL.revokeObjectURL(s.cartaUrl);
 s = nuevo();
 perfil = null;
 ultimoUsuario = null;
 plantillaBytes = {};
}
