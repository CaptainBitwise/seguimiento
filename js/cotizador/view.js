// Vista del cotizador web para Capitaliza (17), Trasciende (7) y Dotal (10).
import {STANDARD_PRODUCTS as PRODUCTS, plazosDe} from './products.js';
import {quote, ageBounds, formatMoney, MIN_SUM_INSURED, habitIdOf} from './engine.js';
import {applicantPaneHtml, coverageTableHtml, totalsHtml, reviewHtml, fieldErr} from './quote-ui.js';
import {escape as e} from '../domain.js';
import {checkCotizadorAccess, assertCotizadorAccess} from './access.js';
import {readOfflineAccess, saveOfflineAccess, clearOfflineAccess} from './offline-access.js';
import {mountProjections} from './projections.js';
import {CONSOLIDA_SCENARIOS} from './scenario-catalog.js';
import {toggleCoverage} from './coverage-rules.js';
import {PROFESIONAL, esProfesional, quoteProfesional, plazosDisponibles} from './profesional.js';
import {profesionalProductCard, enfoqueHtml, profesionalApplicantHtml, profesionalParamsHtml, plazoOptionsHtml, plazoHint, recibeTexto,
  avisoCambio, validateProfesionalStep, profesionalSummaryRows, cotejoNoteHtml} from './profesional-ui.js';
import {PRODUCT_TRM, esMenores, quoteTrasciendeMenores, rangoSaTrm} from './trasciende-menores.js';
import {enfoqueTrasciendeHtml, menoresApplicantHtml, contratanteFieldHtml, contratanteHint, saHintMenores,
  menoresSummaryRows, validateMenoresStep} from './trasciende-menores-ui.js';
import {newConsolidaDraft, consolidaProductCard, consolidaFormHtml, consolidaCoverageHtml, consolidaReviewHtml, toggleConsolidaCoverage, normalizeConsolidaCoverages, readConsolidaDraft, applyConsolidaScenario, consolidaQuote} from './consolida-ui.js';

// Consolida está habilitado: cotiza con su catálogo real y el paso 6 monta el
// organizador de columnas. El PDF exige cifras completas y autorización vigente.
const CONSOLIDA_ENABLED = true;

let host = null, events = null, epoch = 0;
let owner = null, appState = null, projections = null, snapshot = null;
let pollTimer = null, expiryTimer = null, accessDeadline = 0, checking = false, offlineOnly = false, offlineActive = false;
// Lista de sólo lectura de formatos ya generados (retención de 15 días en servidor).
let formats = null, formatsError = '', formatsLoading = false;
let formatQuery = '', formatRamo = 'all', formatFecha = 'all';
// Asistente guiado: pasos visibles con validación cercana y navegación Anterior/Continuar.
const STEPS = ['Producto', 'Solicitante', 'Parámetros', 'Protecciones', 'Revisar', 'Generar'];
let step = 1;
const form = {product: 'cap', nombre: '', genero: '', edad: '', habito: 'no_fumador', plan: '', plazo: '', sa: '', ahorro: '', menor: '', contratante: ''};
// Profesional: enfoque anterior al último cambio (quién paga); el aviso se recalcula
// con los datos vigentes para que desaparezca lo que el agente ya corrigió.
let avisoEnfoque = '';
let seleccion = null;   // null = usar la selección por defecto del catálogo
// Captura propia de Consolida: no se cotiza con el modelo de precios Capitaliza.
let conDraft = newConsolidaDraft();

export function resetCotizador() {
  unmountCotizador();
  owner = null;
  form.product = 'cap';
  form.habito = 'no_fumador';
  form.nombre = form.genero = form.edad = form.plan = form.plazo = form.sa = form.ahorro = form.menor = form.contratante = '';
  avisoEnfoque = '';
  seleccion = null;
  conDraft = newConsolidaDraft();
  formats = null;
  formatsError = '';
  formatsLoading = false;
  formatQuery = '';
  formatRamo = 'all';
  formatFecha = 'all';
  step = 1;
}

export function unmountCotizador() {
  epoch++;
  clearTimeout(pollTimer);
  clearTimeout(expiryTimer);
  projections?.destroy();
  projections = null;
  snapshot = null;
  appState = null;
  accessDeadline = 0;
  offlineOnly = false;
  offlineActive = false;
  checking = false;
  events?.abort();
  events = null;
  host = null;
}

function currentProduct() {
  return PRODUCTS[form.product] || PROFESIONAL[form.product] || (esMenores(form.product) ? PRODUCT_TRM : null) || PRODUCTS.cap;
}

function readForm() {
  const box = host?.querySelector('#cz-form');
  if (!box) return;
  const data = new FormData(box);
  for (const key of Object.keys(form)) form[key] = String(data.get(key) ?? '');
  // Profesional comparte tarjeta: el enfoque elegido (quién paga) decide la clave.
  if (form.product === 'pro' && data.get('enfoque') === 'pab') form.product = 'pab';
  // Trasciende también: Adulto (tra) o Menores (trm).
  if (form.product === 'tra' && data.get('enfoqueTra') === 'trm') form.product = 'trm';
  if (form.product === 'con') conDraft = readConsolidaDraft(box, conDraft);
}

// En Predefinido el escenario rellena inflación y tasa real (sólo lectura); en
// Personalizado el usuario las captura. Sincroniza el DOM sin repintar el formulario.
function syncConsolidaScenario() {
  if (form.product !== 'con') return;
  conDraft = applyConsolidaScenario(conDraft);
  const box = host?.querySelector('#cz-form');
  const infl = box?.querySelector('[name="inflacion"]');
  const real = box?.querySelector('[name="tasaReal"]');
  const readOnly = conDraft.escenarioModo === 'predefinido';
  if (infl) { infl.value = conDraft.inflacion; infl.readOnly = readOnly; }
  if (real) { real.value = conDraft.tasaReal; real.readOnly = readOnly; }
}

// En Dotal el plan limita los plazos: se conserva el elegido sólo si sigue siendo válido.
function syncPlazos() {
  const select = host?.querySelector('#cz-form select[name="plazo"]');
  if (!select) return;
  if (esProfesional(form.product)) {
    // El plazo depende de la forma de pago y de la edad del menor.
    if (!plazosDeProfesional().some(p => String(p.id) === form.plazo)) form.plazo = plazoSugerido();
    select.innerHTML = plazoOptionsHtml(form);
    const hint = host.querySelector('#cz-pf-plazo-hint');
    if (hint) hint.textContent = plazoHint(form);
    return;
  }
  const plazos = plazosDe(form.product, form.plan);
  if (!plazos.some(p => String(p.id) === form.plazo)) form.plazo = plazos.length === 1 ? String(plazos[0].id) : '';
  select.innerHTML = options(plazos, form.plazo, 'Selecciona');
}

function plazosDeProfesional() {
  return plazosDisponibles(form.product, form.plan, form.menor);
}

// Mientras no haya plazo elegido se propone el que entrega el ahorro a los 18 años del menor.
function plazoSugerido() {
  const lista = plazosDeProfesional();
  const objetivo = lista.find(z => form.menor !== '' && Number(form.menor) + z.valor === 18);
  return objetivo ? String(objetivo.id) : '';
}

function options(items, selected, placeholder) {
  const head = placeholder ? `<option value="">${e(placeholder)}</option>` : '';
  return head + items.map(o => `<option value="${o.id}" ${String(o.id) === String(selected) ? 'selected' : ''}>${e(o.label)}</option>`).join('');
}

function heroHtml() {
  return `<header class="cz-ds-hero">
    <div><p class="eyebrow">COTIZADOR EN LÍNEA</p><h1>Mis cotizaciones</h1>
    <p class="muted">Capitaliza, Trasciende, Dotal, Consolida y Profesional · captura, revisa y descarga tus formatos.</p></div>
    <button type="button" class="button cz-ds-new" data-cz-new>＋ Nueva cotización</button>
  </header>`;
}

function stepperHtml() {
  return `<ol class="cz-ds-stepper" aria-label="Pasos de la cotización">${STEPS.map((label, i) => {
    const n = i + 1;
    return `<li><button type="button" class="cz-ds-step" data-cz-step-dot="${n}" ${n > step ? 'disabled' : ''} ${n === step ? 'aria-current="step"' : ''}>
      <span class="cz-ds-dot" aria-hidden="true">${n < step ? '✓' : n}</span><span class="cz-ds-lbl">${e(label)}</span></button></li>`;
  }).join('')}</ol>
  <p id="cz-step-now" class="cz-ds-step-now" aria-live="polite"></p>`;
}

function choiceHtml(id, name, desc) {
  return `<label class="cz-ds-choice">
    <input type="radio" name="product" value="${id}" ${form.product === id || (id === 'tra' && esMenores(form.product)) ? 'checked' : ''}>
    <span class="cz-ds-choice-mark cz-ds-choice-product-logo" aria-hidden="true"><img src="assets/nautilus/producto${PRODUCTS[id].id}.png" alt="" loading="eager"></span>
    <span class="cz-ds-choice-body"><strong>${e(name)}</strong><small>${e(desc)}</small></span>
  </label>`;
}

function productChoices() {
  return choiceHtml('cap', 'Capitaliza', 'Multiestrategia de ahorro y protección') +
    choiceHtml('tra', 'Trasciende', 'Protección y ahorro') +
    choiceHtml('dot', 'Dotal', 'Ahorro garantizado a plazo fijo') +
    consolidaProductCard(form.product === 'con', CONSOLIDA_ENABLED) +
    profesionalProductCard(form.product);
}

function profesionalForm() {
  return `<form id="cz-form" class="card stack" novalidate>
    <fieldset class="cz-ds-pane" data-cz-step="1" tabindex="-1">
      <legend class="cz-ds-legend">¿Qué vamos a cotizar?</legend>
      <div class="cz-ds-choices">${productChoices()}</div>
      ${enfoqueHtml(form.product, avisoCambio(avisoEnfoque, form.product, form))}
      <p class="muted">Riesgo Estándar · MXN.</p>
    </fieldset>
    ${profesionalApplicantHtml(form)}
    ${profesionalParamsHtml(form)}
  </form>`;
}

function generalForm() {
  if (esProfesional(form.product)) return profesionalForm();
  const p = currentProduct();
  const withPlazo = p.plazos.length > 1;
  const minSa = esMenores(form.product) ? rangoSaTrm(form.plan)[0] : MIN_SUM_INSURED[form.product];
  return `<form id="cz-form" class="card stack" novalidate>
    <fieldset class="cz-ds-pane" data-cz-step="1" tabindex="-1">
      <legend class="cz-ds-legend">¿Qué vamos a cotizar?</legend>
      <div class="cz-ds-choices">${productChoices()}</div>
      ${enfoqueTrasciendeHtml(form.product)}
      <p class="muted">Riesgo Estándar · MXN.</p>
    </fieldset>
    ${esMenores(form.product) ? menoresApplicantHtml(form) : applicantPaneHtml(form)}
    <fieldset class="cz-ds-pane" data-cz-step="3" tabindex="-1" hidden>
      <legend class="cz-ds-legend">Protección y parámetros</legend>
      <div class="cz-grid">
        <label class="cz-field">Plazo de pago
          <select name="plan">${options(p.planes, form.plan, 'Selecciona')}</select>
          ${fieldErr('plan')}
        </label>
        ${esMenores(form.product) ? contratanteFieldHtml(form) : ''}
        ${withPlazo ? `<label class="cz-field">${form.product === 'dot' ? 'Plazo de protección' : 'Protección'}
          <select name="plazo">${options(plazosDe(form.product, form.plan), form.plazo, 'Selecciona')}</select>
          ${fieldErr('plazo')}
        </label>` : `<input type="hidden" name="plazo" value="24"><label class="cz-field">Plazo de protección<input value="100 años" readonly></label>`}
        <label class="cz-field">Moneda<input value="Nacional (MXN)" readonly></label>
        <label class="cz-field">Periodicidad<input value="Anual" readonly></label>
        <label class="cz-field">Protección (suma asegurada)
          <input name="sa" type="number" inputmode="numeric" min="${minSa}" step="1000" value="${e(form.sa)}" placeholder="Ej. ${form.product === 'cap' ? '10000' : '400000'}" aria-describedby="cz-sa-min">
          <small id="cz-sa-min" class="cz-sa-hint">${esMenores(form.product) ? saHintMenores(form.plan) : `Mínimo para ${p.nombre}: ${formatMoney(minSa)} MXN`}</small>
          ${fieldErr('sa')}
        </label>
        ${form.product === 'cap' ? `<label class="cz-field">Prima anual de ahorro
          <input name="ahorro" type="number" inputmode="numeric" min="0" step="1" value="${e(form.ahorro)}" placeholder="Ej. 24000" aria-describedby="cz-savings-help">
        </label>` : ''}
      </div>
      <p id="cz-hint" class="muted"></p>
      ${form.product === 'cap' ? '<p id="cz-savings-help" class="muted">Aportación definida: el total anual suma esta prima de ahorro y las primas del seguro. Las primas de coberturas no se agregan al saldo de ahorro. Captura 0 si no habrá ahorro.</p>' : ''}
    </fieldset>
  </form>`;
}

function summaryHtml(result) {
  if (esProfesional(form.product)) {
    return cotejoNoteHtml() + reviewHtml({product: form.product, rows: profesionalSummaryRows(form), result, plan: form.plan,
      coverages: result.coverages.filter(row => row.seleccionada && row.disponible).map(row => row.nombre)});
  }
  if (esMenores(form.product)) {
    return reviewHtml({product: form.product, rows: menoresSummaryRows(form), result, plan: form.plan,
      coverages: result.coverages.filter(row => row.seleccionada && row.disponible).map(row => row.nombre)});
  }
  const p = currentProduct();
  const label = (list, id) => (list.find(x => String(x.id) === String(id)) || {}).label || '—';
  const rows = [
    ['Producto', {cap: 'Capitaliza · Multiestrategia', tra: 'Trasciende · Protección y ahorro', dot: 'Dotal · Ahorro garantizado'}[form.product]],
    ['Nombre', form.nombre.trim() || 'Apreciable'],
    ['Sexo del solicitante', form.genero === '1' ? 'Hombre' : form.genero === '2' ? 'Mujer' : '—'],
    ['Edad', form.edad ? `${form.edad} años` : '—'],
    ['Hábito', form.habito === 'fumador' ? 'Fumador' : 'No fumador'],
    ['Plazo de pago', label(p.planes, form.plan)],
    ['Protección', label(p.plazos, form.plazo)],
    ['Suma asegurada', form.sa ? formatMoney(Number(form.sa)) : '—'],
  ];
  if (form.product === 'cap') rows.push(['Prima anual de ahorro', form.ahorro !== '' ? formatMoney(Number(form.ahorro)) : '—']);
  return reviewHtml({product: form.product, rows, result, plan: form.plan,
    coverages: result.coverages.filter(row => row.seleccionada).map(row => row.nombre)});
}

function clearErrors() {
  host?.querySelectorAll('[data-cz-err]').forEach(box => { box.hidden = true; box.textContent = ''; });
  host?.querySelectorAll('[aria-invalid="true"]').forEach(el => el.removeAttribute('aria-invalid'));
  host?.querySelector('.cz-step-alert')?.remove();
}

// Al intentar avanzar sin un dato requerido: un solo aviso junto al botón, además del campo marcado.
function alertMissing(failures) {
  const next = host?.querySelector('[data-cz-next]');
  if (!next) return;
  const alert = document.createElement('div');
  alert.className = 'cz-step-alert';
  alert.setAttribute('role', 'alert');
  const title = document.createElement('strong');
  title.textContent = 'No se puede continuar todavía';
  const list = document.createElement('ul');
  for (const [, message] of failures) list.appendChild(document.createElement('li')).textContent = message;
  alert.append(title, list);
  next.parentElement.before(alert);
}

function validateStep(n) {
  clearErrors();
  const failures = [];
  if(form.product==='con') {
    if (n === 2) {
      // El nombre es opcional: si se captura se imprime solo en «Apreciable:».
      if (!['1', '2'].includes(conDraft.genero)) failures.push(['genero', 'Selecciona el sexo del solicitante.']);
      const edad = Number(conDraft.edad);
      if (conDraft.edad === '' || !Number.isFinite(edad) || edad < 0 || edad > 99) failures.push(['edad', 'Captura una edad válida de 0 a 99 años.']);
    }
    if (n === 3) {
      if (conDraft.sa === '' || !Number.isSafeInteger(Number(conDraft.sa)) || Number(conDraft.sa) < MIN_SUM_INSURED.con)
        failures.push(['sa', `La suma asegurada mínima para Consolida es ${formatMoney(MIN_SUM_INSURED.con)} MXN.`]);
    }
  } else if (esProfesional(form.product)) {
    if (n === 3) refreshProfesional();
    if (n === 2 || n === 3) failures.push(...validateProfesionalStep(n, form, snapshot?.result));
  } else if (esMenores(form.product)) {
    if (n === 3) refresh();
    if (n === 2 || n === 3) failures.push(...validateMenoresStep(n, form, snapshot?.result));
  } else if (n === 2) {
    if (!['1', '2'].includes(form.genero)) failures.push(['genero', 'Selecciona el sexo del solicitante.']);
    if (!['no_fumador', 'fumador'].includes(form.habito)) failures.push(['habito', 'Selecciona un hábito válido.']);
    const edad = Number(form.edad);
    if (form.edad === '' || !Number.isFinite(edad) || edad < 0 || edad > 99) failures.push(['edad', 'Captura una edad válida de 0 a 99 años.']);
  }
  if (form.product !== 'con' && !esProfesional(form.product) && !esMenores(form.product) && n === 3) {
    if (!form.plan) failures.push(['plan', 'Selecciona el plazo de pago.']);
    if (currentProduct().plazos.length > 1 && !form.plazo) failures.push(['plazo', form.product === 'dot' ? 'Selecciona el plazo de protección.' : 'Selecciona la protección.']);
    if (form.sa === '' || !Number.isSafeInteger(Number(form.sa)) || Number(form.sa) < MIN_SUM_INSURED[form.product])
      failures.push(['sa', `La suma asegurada mínima para ${currentProduct().nombre} es ${formatMoney(MIN_SUM_INSURED[form.product])} MXN.`]);
  }
  failures.forEach(([name, message]) => {
    const box = host?.querySelector(`[data-cz-err="${name}"]`);
    if (box) { box.textContent = message; box.hidden = false; }
    host?.querySelectorAll(`#cz-form [name="${name}"]`).forEach(el => el.setAttribute('aria-invalid', 'true'));
  });
  if (failures.length) {
    alertMissing(failures);
    host?.querySelector(`[name="${failures[0][0]}"]`)?.focus();
    return false;
  }
  return true;
}

function showStep(focus = false) {
  if (!host) return;
  host.querySelectorAll('[data-cz-step]').forEach(pane => { pane.hidden = Number(pane.dataset.czStep) !== step; });
  host.querySelectorAll('[data-cz-step-dot]').forEach(button => {
    const n = Number(button.dataset.czStepDot);
    button.disabled = n > step;
    button.classList.toggle('is-current', n === step);
    button.classList.toggle('is-done', n < step);
    if (n === step) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
    const dot = button.querySelector('.cz-ds-dot');
    if (dot) dot.textContent = n < step ? '✓' : String(n);
  });
  const now = host.querySelector('#cz-step-now');
  if (now) now.textContent = `Paso ${step} de ${STEPS.length} · ${STEPS[step - 1]}${step < STEPS.length ? ' · Sigue: ' + STEPS[step] : ' · Listo para generar'}`;
  const progress = host.querySelector('.cz-ds-stepper');
  if (progress) progress.style.setProperty('--cz-progress', `${Math.round(step / STEPS.length * 100)}%`);
  // Desde Protecciones el formulario de captura se oculta: sólo se revisa y se genera.
  const formBox = host.querySelector('#cz-form');
  if (formBox) formBox.hidden = step >= 4;
  const back = host.querySelector('[data-cz-back]');
  if (back) back.disabled = step === 1;
  const next = host.querySelector('[data-cz-next]');
  if (next) { next.hidden = step === STEPS.length; next.textContent = ['Datos del solicitante →', 'Configurar parámetros →', 'Ver protecciones →', 'Revisar cotización →', 'Preparar proyección →'][step-1] || 'Continuar →'; }
  if (focus) host.querySelector(`[data-cz-step="${step}"]`)?.focus({preventScroll: false});
}

function newQuote() {
  const filled = form.product === 'con'
    ? !!(conDraft.nombre || conDraft.apellidos || conDraft.edad || conDraft.genero || conDraft.sa)
    : !!(form.nombre || form.genero || form.edad || form.plan || form.plazo || form.sa || form.ahorro || form.menor || form.contratante || form.habito === 'fumador');
  if (filled && !confirm('¿Empezar una cotización nueva? Se descartarán los datos capturados.')) return;
  form.product = 'cap';
  form.habito = 'no_fumador';
  form.nombre = form.genero = form.edad = form.plan = form.plazo = form.sa = form.ahorro = form.menor = form.contratante = '';
  avisoEnfoque = '';
  seleccion = null;
  conDraft = newConsolidaDraft();
  step = 1;
  draw();
  host?.querySelector('#cz-form')?.scrollIntoView({block: 'start'});
}

function tableHtml(result) {
  return coverageTableHtml(result.coverages.map(row => ({
    attrs: `data-cz-cob="${row.id}" data-cz-mandatory="${row.obligatoria}"`,
    name: row.nombre, mandatory: row.obligatoria, available: row.disponible, included: row.seleccionada,
    note: row.disponible ? '' : row.motivo, sa: row.sa,
    // Como Nautilus: la opcional no elegida se cotiza sólo en «Complementa tu protección».
    prima: row.seleccionada ? row.prima : null,
  })));
}

function errorsHtml(result) {
  if (!result.errors.length) return '';
  return `<div class="cz-errors" role="alert"><p>Revisa estos datos:</p><ul>${result.errors.map(err => `<li>${e(err.message)}</li>`).join('')}</ul></div>`;
}

function refresh() {
  if (!host || !hasAccess()) return;
  if(form.product==='con') {
    // Consolida cotiza con el catálogo real de Nautilus (data-consolida.js).
    // El snapshot alimenta al organizador de columnas del paso 6: misma
    // estructura {input, result} que Capitaliza y Trasciende.
    conDraft = {...conDraft,coberturas:normalizeConsolidaCoverages(conDraft.coberturas)};
    const result = consolidaQuote(conDraft);
    // Mantén la identidad del producto aunque falten datos; el organizador del
    // último paso debe mostrar siempre el escenario específico de Consolida.
    snapshot = {
      input: {
        product: 'con',
        edad: conDraft.edad==='' ? null : Number(conDraft.edad),
        genero: conDraft.genero==='' ? null : Number(conDraft.genero),
        habito: conDraft.habito,
        plan: Number(conDraft.pago),
        plazo: 22,
        sa: conDraft.sa==='' ? null : Number(conDraft.sa),
        tc: conDraft.cobertura === 'II' ? 2 : 1,
        seleccion: result?.ok ? result.rows.map(r => r.id) : [],
        inflacion: Number(conDraft.inflacion) || 0,
      },
      result: result || {ok:false,coverages:[],rows:[],errors:[]},
    };
    const coverage = host.querySelector('#cz-con-coverage');
    if (coverage) coverage.innerHTML = consolidaCoverageHtml(conDraft, result);
    const review = host.querySelector('#cz-con-review');
    if (review) review.innerHTML = consolidaReviewHtml(conDraft, result);
    const message = host.querySelector('#cz-message');
    if (message) message.innerHTML = '';
    projections?.update();
    return;
  }
  if (esProfesional(form.product)) { refreshProfesional(); return; }
  const p = currentProduct();
  const plazo = form.plazo || (p.plazos.length === 1 ? String(p.plazos[0].id) : '');
  const input = {
    product: form.product,
    genero: form.genero,
    habito: form.habito,
    edad: form.edad,
    plan: form.plan,
    plazo,
    sa: form.sa,
    ahorro: form.product === 'cap' ? form.ahorro : null,
    seleccion: seleccion || undefined,
    ...(esMenores(form.product) ? {contratante: form.contratante} : {}),
  };
  const result = esMenores(form.product) ? quoteTrasciendeMenores(input) : quote(input);
  snapshot = {input, result};

  const hint = host.querySelector('#cz-hint');
  if (hint) {
    const bounds = !esMenores(form.product) && form.plan && plazo && form.genero && habitIdOf(form.habito) ? ageBounds(form.product, Number(form.plan), Number(plazo), Number(form.genero), habitIdOf(form.habito)) : null;
    hint.textContent = bounds ? `Edad disponible para este plan: ${bounds.min} a ${bounds.max} años.` : '';
  }
  const message = host.querySelector('#cz-message');
  // Los errores del motor se muestran desde el paso de protecciones; antes se valida por campo.
  if (message) message.innerHTML = step >= 4 ? errorsHtml(result) : '';
  const table = host.querySelector('#cz-table');
  if (table) table.innerHTML = tableHtml(result);
  const box = host.querySelector('#cz-result');
  if (box) box.innerHTML = totalsHtml(form.product, result, form.plan);
  const summary = host.querySelector('#cz-summary');
  if (summary) summary.innerHTML = summaryHtml(result);
  projections?.update();
}

function refreshProfesional() {
  const input = {product: form.product, genero: form.genero, habito: form.habito, edad: form.edad, menor: form.menor,
    // sa: protección efectiva (vacía = igual al ahorro; en Abuelos la cifra impresa es el ahorro).
    plan: form.plan, plazo: form.plazo, sa: form.product === 'pro' && form.sa !== '' ? form.sa : form.ahorro, ahorro: form.ahorro, seleccion: seleccion || undefined};
  const result = quoteProfesional(input);
  snapshot = {input, result};
  const recibe = host.querySelector('#cz-pf-recibe');
  if (recibe) recibe.textContent = recibeTexto(form);
  const aviso = host.querySelector('.cz-pf-aviso');
  if (aviso) aviso.textContent = avisoCambio(avisoEnfoque, form.product, form);
  const message = host.querySelector('#cz-message');
  if (message) message.innerHTML = step >= 4 ? errorsHtml(result) : '';
  const table = host.querySelector('#cz-table');
  if (table) table.innerHTML = cotejoNoteHtml() + tableHtml(result);
  const box = host.querySelector('#cz-result');
  if (box) box.innerHTML = totalsHtml(form.product, result, form.plan);
  const summary = host.querySelector('#cz-summary');
  if (summary) summary.innerHTML = summaryHtml(result);
  projections?.update();
}

// Marco estable: el contenido principal se repinta sin perder la lista de formatos.
function ensureFrame() {
  if (!host) return null;
  let main = host.querySelector('#cz-main');
  if (!main) {
    host.innerHTML = `<section class="cz-module">${offlineActive ? '<p class="cz-offline-note" role="status">Sin conexión · Solo Cotizador. No se guardarán documentos en el portal ni se generarán PDF hasta recuperar internet.</p>' : ''}<div class="cz-main" id="cz-main"></div>
      <section class="card stack" data-cz-server-formats aria-labelledby="cz-formats-title" ${offlineActive?'hidden':''}>
        <h2 id="cz-formats-title">Formatos guardados</h2>
        <p class="muted">Sólo descarga: los formatos generados se conservan 15 días y luego se eliminan solos.</p>
        <div class="cz-saved-tools">
          <label class="cz-field">Buscar<input type="search" data-cz-fq value="${e(formatQuery)}" placeholder="Cliente o referencia" aria-label="Buscar formato por cliente o referencia"></label>
          <label class="cz-field">Ramo<select data-cz-fr aria-label="Filtrar por ramo">
            <option value="all" ${formatRamo === 'all' ? 'selected' : ''}>Todos</option>
            <option value="capitaliza" ${formatRamo === 'capitaliza' ? 'selected' : ''}>Capitaliza</option>
            <option value="trasciende" ${formatRamo === 'trasciende' ? 'selected' : ''}>Trasciende</option>
            <option value="dotal" ${formatRamo === 'dotal' ? 'selected' : ''}>Dotal</option>
            <option value="profesional" ${formatRamo === 'profesional' ? 'selected' : ''}>Profesional</option>
            <option value="consolida" ${formatRamo === 'consolida' ? 'selected' : ''}>Consolida</option>
          </select></label>
          <label class="cz-field">Fecha<select data-cz-ff aria-label="Filtrar por fecha">
            <option value="all" ${formatFecha === 'all' ? 'selected' : ''}>Últimos 15 días</option>
            <option value="7" ${formatFecha === '7' ? 'selected' : ''}>Últimos 7 días</option>
          </select></label>
        </div>
        <div class="cz-saved-list" id="cz-formats-list"></div>
      </section></section>`;
    main = host.querySelector('#cz-main');
    if(!offlineActive){renderFormats();void refreshFormats();}
  }
  return main;
}

function filteredFormats() {
  if (!Array.isArray(formats)) return formats;
  const query = formatQuery.trim().toLowerCase();
  const desde = formatFecha === '7' ? Date.now() - 7 * 86400000 : -Infinity;
  return formats.filter(row => {
    const title = String(row.title || '');
    if (query && !title.toLowerCase().includes(query)) return false;
    if (formatRamo !== 'all' && !title.toLowerCase().startsWith(formatRamo)) return false;
    const fecha = Date.parse(row.updated_at);
    if (Number.isFinite(desde) && (!Number.isFinite(fecha) || fecha < desde)) return false;
    return true;
  });
}

function renderFormats() {
  const list = host?.querySelector('#cz-formats-list');
  if (!list) return;
  if (formatsError) { list.innerHTML = `<p class="muted">${e(formatsError)}</p>`; return; }
  if (!Array.isArray(formats)) { list.innerHTML = '<p class="muted">Cargando formatos guardados…</p>'; return; }
  if (!formats.length) {
    list.innerHTML = '<p class="muted">Aún no tienes formatos guardados. Al generar un PDF queda aquí durante 15 días y luego se elimina solo.</p>';
    return;
  }
  const items = filteredFormats();
  if (!items.length) {
    list.innerHTML = '<p class="muted">Ningún formato coincide con la búsqueda. Ajusta el filtro para ver los demás.</p>';
    return;
  }
  list.innerHTML = `<ul>${items.map(row => `<li><span class="cz-saved-name">${e(row.title)}</span><span class="muted">${e(String(row.updated_at || '').slice(0, 10))}</span><button type="button" class="button secondary" data-cz-dl="${e(row.id)}">Descargar PDF</button></li>`).join('')}</ul>`;
}

async function refreshFormats() {
  if (formatsLoading || Array.isArray(formats)) return;
  formatsLoading = true;
  const stamp = epoch;
  try {
    const {listQuotes} = await import('../cotizaciones/storage.js');
    const rows = await listQuotes();
    if (stamp !== epoch) return;
    formats = rows;
    formatsError = '';
  } catch (error) {
    if (stamp !== epoch) return;
    formats = [];
    formatsError = error?.message || 'No se pudo cargar la lista de formatos guardados.';
  } finally {
    formatsLoading = false;
    if (stamp === epoch) renderFormats();
  }
}

// Guarda el formato recién generado; el mismo título renueva la fila (y la ventana de 15 días).
async function persistFormat(payload) {
  if(offlineActive)throw new Error('Los documentos no se guardan sin conexión.');
  const clean = {...payload};
  delete clean.profile; // Los datos del agente siempre se leen del perfil vigente.
  const title = `${clean.product || 'Cotización'} · ${clean.client || 'Sin nombre'}${clean.format === 'comercial' ? ' · Propuesta Aguilar' : ''}`.slice(0, 240);
  // Sin nombre no hay forma de saber si es el mismo cliente: nunca se sobrescribe otro formato.
  const existing = clean.client && Array.isArray(formats) ? formats.find(row => row.title === title) : null;
  const {saveQuote} = await import('../cotizaciones/storage.js');
  const saved = await saveQuote(clean, existing?.id);
  if (Array.isArray(formats)) {
    formats = [saved, ...formats.filter(row => row.id !== saved.id)];
    formatsError = '';
    renderFormats();
  }
}

// Sólo lectura: regenera el PDF desde el payload guardado; no hay edición ni borrado manual.
async function downloadFormat(button) {
  if(offlineActive) return;
  const stamp = epoch, id = button.dataset.czDl, label = button.textContent;
  const list = host?.querySelector('#cz-formats-list');
  button.disabled = true;
  button.textContent = 'Preparando…';
  try {
    const {loadQuote} = await import('../cotizaciones/storage.js');
    const row = await loadQuote(id);
    if (stamp !== epoch || !host) return;
    const payload = row.payload || {};
    let bytes;
    if(payload.format === 'comercial' && payload.snapshot?.result) {
      const [{buildCommercialModel},{buildCommercialPdf},{loadCommercialLogos}]=await Promise.all([
        import('./commercial-model.js'),import('./commercial-pdf.js'),import('./commercial-assets.js')]);
      const model=buildCommercialModel({...payload,profile:appState?.profile,issuedAt:payload.issuedAt});
      bytes=await buildCommercialPdf(model,await loadCommercialLogos(model.theme));
    }else bytes = payload.snapshot?.result
      ? await (await import('./projection-pdf.js')).buildProjectionPdf({...payload, profile: appState?.profile})
      : await (await import('../cotizaciones/pdf.js')).buildQuotePdf(payload, appState?.profile, 'completo');
    if (stamp !== epoch || !host) return;
    const url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
    const anchor = document.createElement('a');
    const slug = String(row.title || 'formato').replace(/[^\w\s-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60);
    anchor.href = url;
    anchor.download = `${slug || 'formato'}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (error) {
    if (stamp === epoch && list) {
      const note = document.createElement('p');
      note.className = 'cz-errors';
      note.setAttribute('role', 'alert');
      note.textContent = error?.message || 'No se pudo descargar el formato.';
      list.prepend(note);
      setTimeout(() => note.remove(), 8000);
    }
  } finally {
    if (stamp === epoch && button.isConnected) {
      button.disabled = false;
      button.textContent = label;
    }
  }
}

function draw() {
  if (!host) return;
  // Protección adicional por si un formulario antiguo intenta abrir Consolida.
  if (!CONSOLIDA_ENABLED && form.product === 'con') form.product = 'cap';
  // El panel de proyecciones se vuelve a montar: se suelta la instancia anterior
  // para no conservar tablas ni oyentes de una cotización descartada.
  projections?.destroy();
  projections = null;
  const main = ensureFrame();
  if (!main) return;
  if(form.product==='con') {
    main.innerHTML = `
    ${heroHtml()}
    <p class="cz-access-note">Catálogo habilitado por administración. La siguiente revisión obligatoria es el día 15.</p>
    ${stepperHtml()}
    <div id="cz-message" role="status" aria-live="polite"></div>
    ${consolidaFormHtml(conDraft, productChoices())}
    <section class="card stack cz-protections-step" data-cz-step="4" tabindex="-1"><div class="cz-step-section-head"><span class="cz-step-kicker">PERSONALIZA LA PROTECCIÓN</span><h2>Protecciones y primas</h2><p>Compara la suma asegurada y el costo anual de cada cobertura antes de continuar.</p></div>
      <div id="cz-con-coverage"></div>
    </section>
    <section class="card stack" data-cz-step="5" tabindex="-1"><h2>Revisar</h2>
      <div id="cz-con-review"></div>
    </section>
    <div id="cz-con-generate" data-cz-step="6"></div>
    <div class="cz-ds-actions">
      <button type="button" class="button secondary" data-cz-back>← Anterior</button>
      <button type="button" class="button" data-cz-next>Continuar →</button>
    </div>`;
    refresh();
    projections = mountProjections(host.querySelector('#cz-con-generate'), projectionOptions());
    showStep();
    return;
  }
  main.innerHTML = `
    ${heroHtml()}
    <p class="cz-access-note">Catálogo habilitado por administración. La siguiente revisión obligatoria es el día 15.</p>
    ${stepperHtml()}
    <div id="cz-message" role="status" aria-live="polite"></div>
    ${generalForm()}
    <section class="card stack cz-protections-step" data-cz-step="4" tabindex="-1"><div class="cz-step-section-head"><span class="cz-step-kicker">PERSONALIZA LA PROTECCIÓN</span><h2>Protecciones y primas</h2><p>Compara la suma asegurada y el costo anual de cada cobertura antes de continuar.</p></div>
      <div id="cz-table"></div>
      <div id="cz-result"></div>
    </section>
    <section class="card stack" data-cz-step="5" tabindex="-1"><h2>Revisar</h2>
      <div id="cz-summary"></div>
    </section>
    <div id="cz-projections" data-cz-step="6"></div>
    <div class="cz-ds-actions">
      <button type="button" class="button secondary" data-cz-back>← Anterior</button>
      <button type="button" class="button" data-cz-next>Continuar →</button>
    </div>`;
  refresh();
  showStep();
  // Mismo organizador para todos; Profesional y Consolida sólo con el formato tradicional.
  projections = mountProjections(host.querySelector('#cz-projections'), projectionOptions());
}

// Opciones del organizador de columnas: mismo panel para los tres productos,
// con la cotización vigente (snapshot) como única fuente de verdad.
function projectionOptions() {
  return {
    owner, profile: appState.profile, onSaved: persistFormat, offlineMode: () => offlineActive,
    getQuote: () => hasAccess() ? (form.product==='con' && snapshot ? {
      ...snapshot,input:{...snapshot.input,esquemaPago:Number(conDraft.esquemaPago),
        tasaReal:Number(conDraft.tasaReal),
        tasaNominal:conDraft.escenarioModo==='predefinido'
          ? CONSOLIDA_SCENARIOS.find(s=>s.id===Number(conDraft.escenario))?.nominal
          : ((1+Number(conDraft.tasaReal)/100)*(1+Number(conDraft.inflacion)/100)-1)*100,
        art93:Number(conDraft.art93),art151:Number(conDraft.art151),art185:Number(conDraft.art185),
        ahorrosAdicionales:{...conDraft.ahorrosAdicionales}},
    } : snapshot) : null,
    // El nombre se captura en Solicitante; es opcional en los tres productos.
    getClient: () => form.product === 'con'
      ? [conDraft.nombre,conDraft.apellidos].filter(Boolean).join(' ').trim()
      : form.nombre.trim(),
    getConsolidaScenario: () => ({...conDraft,ahorrosAdicionales:{...conDraft.ahorrosAdicionales}}),
    onConsolidaScenarioChange: (field,value) => {
      if(form.product!=='con' || !hasAccess())return;
      if(/^ahorroAdicional_[1-9]\d*$/.test(field)){
        const year=Number(field.slice('ahorroAdicional_'.length));
        if(!Number.isSafeInteger(year)||year>65-Number(conDraft.edad))return;
        const cantidad=String(value).trim();
        if(cantidad!=='' && (!Number.isFinite(Number(cantidad)) || Number(cantidad)<0))return;
        conDraft={...conDraft,ahorrosAdicionales:{...conDraft.ahorrosAdicionales,[year]:cantidad}};
        return;
      }
      if(!['escenarioModo','escenario','inflacion','tasaReal','esquemaPago'].includes(field))return;
      conDraft={...conDraft,[field]:String(value)};
      if(field==='escenario'||field==='escenarioModo')conDraft=applyConsolidaScenario(conDraft);
      if(snapshot?.input){snapshot={...snapshot,input:{...snapshot.input,inflacion:Number(conDraft.inflacion)||0}};}
    },
    authorize: async () => {
      if(offlineActive)throw new Error('La generación de documentos requiere conexión y autorización vigente del servidor.');
      const stamp = epoch;
      try {
        const result = await assertCotizadorAccess();
        if (stamp !== epoch || !host || !hasAccess()) throw new Error('Vuelve a abrir el Cotizador para verificar su vigencia.');
        return result;
      } catch (err) {
        if (stamp === epoch && host) lock(err.message);
        throw err;
      }
    },
  };
}

function hasAccess() {
  if (accessDeadline > performance.now()) return true;
  if (accessDeadline) lock('Llegó la fecha de revisión o venció la verificación. Espera la confirmación del administrador.');
  return false;
}

function lock(message) {
  accessDeadline = 0;
  // La vigencia se cayó: se vuelve al inicio del asistente conservando lo capturado.
  step = 1;
  clearTimeout(expiryTimer);
  projections?.destroy();
  projections = null;
  snapshot = null;
  const main = ensureFrame();
  if (main) main.innerHTML = `<header><p class="eyebrow">COTIZADOR</p><h1>Actualización y revisión mensual</h1></header><section class="card stack" role="status"><p>${e(message)}</p><p>El día 15 de cada mes se bloquean las cotizaciones hasta registrar la actualización y confirmar su funcionamiento en el dashboard administrativo. Horario: Ciudad de México.</p><button type="button" class="button" data-cz-retry>Revisar disponibilidad</button></section>`;
}

function activateOfflineAccess(){
  const grant=readOfflineAccess();
  if(!grant)return false;
  const wasOpen=!!host?.querySelector('#cz-form');
  offlineActive=true;
  accessDeadline=performance.now()+grant.remainingMs;
  clearTimeout(expiryTimer);
  expiryTimer=setTimeout(()=>{if(host)lock('Terminó la autorización temporal sin conexión. Conéctate para renovarla.');},grant.remainingMs);
  if(!wasOpen)draw();
  let note=host?.querySelector('.cz-offline-note');
  if(!note){host?.querySelector('.cz-module')?.insertAdjacentHTML('afterbegin','<p class="cz-offline-note" role="status">Sin conexión · Solo Cotizador. Los PDF y documentos del servidor requieren internet.</p>');note=host?.querySelector('.cz-offline-note');}
  if(note)note.hidden=false;
  const saved=host?.querySelector('[data-cz-server-formats]');if(saved)saved.hidden=true;
  return true;
}

async function verifyAccess() {
  if (!host || checking) return;
  checking = true;
  clearTimeout(pollTimer);
  const stamp = epoch, started = performance.now();
  try {
    // El acceso offline se obtiene sólo de una autorización previa, nunca de
    // una cuenta nueva o de un cambio manual del selector de productos.
    if(offlineOnly || navigator.onLine===false){
      if(!activateOfflineAccess())lock('No hay autorización offline vigente. Abre el Cotizador con internet para preparar el acceso.');
      return;
    }
    const status = await checkCotizadorAccess();
    if (stamp !== epoch || !host) return;
    if (!status.allowed) {
      if(status.reason==='unavailable' && activateOfflineAccess())return;
      clearOfflineAccess();
      lock(status.message || 'El administrador debe actualizar y validar el catálogo.');
      return;
    }
    offlineActive=false;
    saveOfflineAccess({session:appState?.session,profile:appState?.profile,authorization:status});
    const remaining = Math.min(Number(status.expires_in_ms), Date.parse(status.expires_at) - Date.parse(status.server_now) - (performance.now() - started));
    if (!Number.isFinite(remaining) || remaining <= 0) {
      lock('La autorización del catálogo venció.');
      return;
    }
    const wasOpen = !!host.querySelector('#cz-form');
    accessDeadline = performance.now() + Math.min(remaining, 60000);
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(() => {
      if (stamp === epoch) void verifyAccess();
    }, Math.min(remaining, 60000));
    if (!wasOpen) draw();
    const note=host.querySelector('.cz-offline-note');
    if(note)note.hidden=true;
    const saved=host.querySelector('[data-cz-server-formats]');if(saved)saved.hidden=false;
  } catch (err) {
    if (stamp === epoch && host && !activateOfflineAccess()) lock(err.message || 'No fue posible verificar la actualización del cotizador.');
  } finally {
    if (stamp === epoch && host) {
      checking = false;
      pollTimer = setTimeout(verifyAccess, offlineOnly || navigator.onLine===false ? 60000 : 30000);
    }
  }
}

export function mountCotizador(container, state, {offline=false}={}) {
  const id = state?.session?.user?.id;
  if (!id || state?.profile?.status !== 'activo') {
    resetCotizador();
    container.textContent = 'Necesitas una cuenta activa para usar el Cotizador.';
    return;
  }
  if (owner !== id) resetCotizador();
  else unmountCotizador();
  owner = id;
  appState = state;
  offlineOnly=offline;
  offlineActive=offline;
  events = new AbortController();
  host = container;
  epoch++;
  lock('Verificando la actualización del catálogo…');
  const signal = events.signal;
  host.addEventListener('input', event => {
    const target = event.target;
    if (target.dataset.czFq !== undefined) { formatQuery = target.value; renderFormats(); return; }
    if (target.name) {
      const box = host.querySelector(`[data-cz-err="${target.name}"]`);
      if (box && !box.hidden) { box.hidden = true; box.textContent = ''; }
      target.removeAttribute('aria-invalid');
      if (!host.querySelector('#cz-form [aria-invalid="true"]')) host.querySelector('.cz-step-alert')?.remove();
    }
    if (!hasAccess() || target.tagName !== 'INPUT' || !target.closest('#cz-form')) return;
    readForm();
    if (target.name === 'escenario' || target.name === 'escenarioModo') syncConsolidaScenario();
    refresh();
  }, {signal});
  host.addEventListener('change', event => {
    const target = event.target;
    if (target.dataset.czFr !== undefined) { formatRamo = target.value; renderFormats(); return; }
    if (target.dataset.czFf !== undefined) { formatFecha = target.value; renderFormats(); return; }
    if (!hasAccess()) return;
    if (target.name === 'enfoque') {
      const antes = form.product;
      readForm();
      avisoEnfoque = antes;
      // Los pagos regulares no existen en Abuelos; el resto de lo capturado se conserva.
      if (!PROFESIONAL[form.product].planes.some(x => String(x.id) === form.plan)) { form.plan = ''; form.plazo = ''; }
      seleccion = null;
      draw();
      host.querySelector('input[name="enfoque"]:checked')?.focus();
      return;
    }
    if (target.name === 'enfoqueTra') {
      readForm();
      // Menores no tiene el plan «A edad 65»; lo demás capturado se conserva.
      if (!currentProduct().planes.some(x => String(x.id) === form.plan)) form.plan = '';
      seleccion = null;
      draw();
      host.querySelector('input[name="enfoqueTra"]:checked')?.focus();
      return;
    }
    if (target.name === 'product') {
      if (target.value === 'con' && !CONSOLIDA_ENABLED) {
        target.checked = false;
        const current = host.querySelector(`input[name="product"][value="${form.product}"]`);
        if (current) current.checked = true;
        return;
      }
      // Cambiar de producto descarta la proyección importada: se confirma antes de perderla.
      if (target.value !== form.product && projections?.hasWork() &&
          !confirm('Cambiar de producto descartará la proyección importada y las combinaciones de esta sesión. ¿Continuar?')) {
        draw();
        return;
      }
      readForm();
      form.plan = '';
      form.plazo = '';
      form.ahorro = '';
      avisoEnfoque = '';
      seleccion = null;
      // Los datos del solicitante se conservan al cambiar de producto.
      conDraft = {...newConsolidaDraft(), nombre: form.nombre, genero: form.genero, edad: form.edad, habito: form.habito || 'no_fumador'};
      projections?.destroy();
      projections = null;
      draw();
      return;
    }
    if (target.dataset.czConCob !== undefined) {
      conDraft = toggleConsolidaCoverage(conDraft,target.dataset.czConCob,target.checked);
      refresh();
      return;
    }
    if (target.dataset.czCob !== undefined) {
      const boxes = [...host.querySelectorAll('[data-cz-cob]')];
      seleccion = boxes.filter(box => box.checked || box.dataset.czMandatory === 'true').map(box => Number(box.dataset.czCob));
      seleccion = toggleCoverage(seleccion, Number(target.dataset.czCob), target.checked, form.edad);
      refresh();
      return;
    }
    if (target.closest('#cz-form')) {
      readForm();
      if (target.name === 'plan' || target.name === 'menor') syncPlazos();
      if (target.name === 'plan' && esMenores(form.product)) {
        const hint = host.querySelector('#cz-trm-contratante-hint');
        if (hint) hint.textContent = contratanteHint(form.plan);
        const sa = host.querySelector('#cz-sa-min');
        if (sa) sa.textContent = saHintMenores(form.plan);
      }
      if (target.name === 'escenario' || target.name === 'escenarioModo') syncConsolidaScenario();
      refresh();
    }
  }, {signal});
  host.addEventListener('submit', event => event.preventDefault(), {signal});
  host.addEventListener('click', event => {
    const target = event.target;
    const download = target.closest?.('[data-cz-dl]');
    if (download) { void downloadFormat(download); return; }
    if (target.closest('[data-cz-retry]')) { void verifyAccess(); return; }
    if (target.closest('[data-cz-new]')) { newQuote(); return; }
    if (target.closest('[data-cz-next]')) {
      readForm();
      if (!validateStep(step)) return;
      if (step < STEPS.length) { step++; refresh(); showStep(true); }
      return;
    }
    if (target.closest('[data-cz-back]')) {
      if (step > 1) { step--; refresh(); showStep(true); }
      return;
    }
    const dot = target.closest('[data-cz-step-dot]');
    if (dot && !dot.disabled) {
      const n = Number(dot.dataset.czStepDot);
      if (n < step) { step = n; refresh(); showStep(true); }
    }
  }, {signal});
  window.addEventListener('offline', () => {void verifyAccess();}, {signal});
  window.addEventListener('online', () => void verifyAccess(), {signal});
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { hasAccess(); void verifyAccess(); }
  }, {signal});
  void verifyAccess();
}
