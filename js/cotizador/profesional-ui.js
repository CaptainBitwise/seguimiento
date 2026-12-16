// Captura de Profesional y Profesional Abuelos dentro del asistente estándar:
// mismos pasos, campos (cz-field), errores por campo (fieldErr) y tarjetas
// (cz-ds-choice) que Capitaliza, Trasciende y Dotal. Las reglas viven en
// profesional.js; aquí sólo hay presentación y validación de pasos.
import {escape as e} from '../domain.js';
import {nameFieldHtml, habitFieldHtml, fieldErr} from './quote-ui.js';
import {formatMoney} from './engine.js';
import {PROFESIONAL, PRIMAS_COTEJADAS, QUIEN_PAGA, esProfesional, planesDe, plazosDisponibles, motivoSinPlazos,
  rangoAsegurado, rangoMenor, valorPlazo, LIBERACION} from './profesional.js';

const opts = (items, selected, placeholder) =>
  `<option value="">${e(placeholder)}</option>` +
  items.map(o => `<option value="${o.id}" ${String(o.id) === String(selected) ? 'selected' : ''}>${e(o.label)}</option>`).join('');

/** Tarjeta del paso 1. Profesional y Abuelos comparten tarjeta: el enfoque se elige abajo. */
export function profesionalProductCard(product) {
  return `<label class="cz-ds-choice">
    <input type="radio" name="product" value="pro" ${esProfesional(product) ? 'checked' : ''}>
    <span class="cz-ds-choice-mark cz-ds-choice-product-logo" aria-hidden="true"><img src="assets/nautilus/producto12.png" alt="" loading="eager"></span>
    <span class="cz-ds-choice-body"><strong>Profesional</strong><small>Ahorro garantizado para la educación de un menor</small></span>
  </label>`;
}

function enfoqueCard(key, product) {
  const p = PROFESIONAL[key];
  const [amin, amax] = p.personas.asegurado;
  const hechos = key === 'pro'
    ? [`Asegurado de ${amin} a ${amax} años (hasta 80 con pagos limitados)`, 'Incluye protección por fallecimiento', 'Paga todo el plazo o en 1, 5 o 10 años']
    : [`Asegurado de ${amin} a ${amax} años`, 'Solo ahorro garantizado, sin protección por fallecimiento', 'Siempre paga en 1, 5 o 10 años'];
  return `<label class="cz-ds-choice">
    <input type="radio" name="enfoque" value="${key}" ${product === key ? 'checked' : ''}>
    <span class="cz-ds-choice-body"><strong>${e(QUIEN_PAGA[key].titulo)}</strong><small>${e(p.nombre)}</small>
      <ul class="cz-pf-facts">${hechos.map(h => `<li>${e(h)}</li>`).join('')}</ul></span>
  </label>`;
}

/** Debajo de las tarjetas de producto: ¿quién paga el plan? */
export function enfoqueHtml(product, aviso = '') {
  if (!esProfesional(product)) return '';
  return `<fieldset class="cz-pf-enfoque">
      <legend class="cz-ds-legend">¿Quién paga el plan?</legend>
      <div class="cz-ds-choices">${enfoqueCard('pro', product)}${enfoqueCard('pab', product)}</div>
      <p class="cz-pf-aviso" role="status" aria-live="polite">${e(aviso)}</p>
    </fieldset>`;
}

/** Paso 2: mismos campos que el resto, más la edad del menor. */
export function profesionalApplicantHtml(form) {
  const key = form.product;
  const sexo = [['', 'Selecciona'], ['1', 'Hombre'], ['2', 'Mujer']]
    .map(([id, label]) => `<option value="${id}" ${String(form.genero) === id ? 'selected' : ''}>${label}</option>`).join('');
  const [amin, amax] = rangoAsegurado(key, form.plan);
  const [mmin, mmax] = rangoMenor(key);
  const extra = key === 'pro' && Number(form.plan || 1) === 1 ? ' (hasta 80 con pagos limitados)' : '';
  return `<fieldset class="cz-ds-pane" data-cz-step="2" tabindex="-1" hidden>
      <legend class="cz-ds-legend">Datos del solicitante y del menor</legend>
      <div class="cz-grid cz-applicant">
        ${nameFieldHtml(form.nombre)}
        <label class="cz-field">Sexo de ${e(QUIEN_PAGA[key].corto)}
          <select name="genero">${sexo}</select>
          ${fieldErr('genero')}
        </label>
        <label class="cz-field">${e(QUIEN_PAGA[key].edad)}
          <input name="edad" type="number" inputmode="numeric" min="${amin}" max="${key === 'pro' ? 80 : amax}" step="1" value="${e(form.edad)}" placeholder="Ej. ${key === 'pro' ? 35 : 62}" aria-describedby="cz-pf-edad-hint">
          <small id="cz-pf-edad-hint" class="cz-sa-hint">De ${amin} a ${amax} años${extra}.</small>
          ${fieldErr('edad')}
        </label>
        <label class="cz-field">Edad del menor
          <input name="menor" type="number" inputmode="numeric" min="${mmin}" max="${mmax}" step="1" value="${e(form.menor)}" placeholder="Ej. 5" aria-describedby="cz-pf-menor-hint">
          <small id="cz-pf-menor-hint" class="cz-sa-hint">De ${mmin} a ${mmax} años. Define hasta cuándo puede durar el plan.</small>
          ${fieldErr('menor')}
        </label>
        ${habitFieldHtml(form.habito)}
      </div>
    </fieldset>`;
}

/** Opciones de plazo: cada una dice a qué edad recibe el menor el ahorro. */
export function plazoOptionsHtml(form) {
  const menor = form.menor === '' ? null : Number(form.menor);
  const lista = plazosDisponibles(form.product, form.plan, form.menor)
    .map(z => ({id: z.id, label: `${z.valor} años${menor === null ? '' : ` · lo recibe a los ${menor + z.valor}`}`}));
  return opts(lista, form.plazo, lista.length || !form.plan ? 'Selecciona' : 'Sin plazos para esta forma de pago');
}

export function plazoHint(form) {
  if (!form.plan) return 'Elige primero los años de pago.';
  const lista = plazosDisponibles(form.product, form.plan, form.menor);
  if (!lista.length) return motivoSinPlazos(form.product, form.plan, form.menor);
  return `Disponibles: ${lista[0].valor} a ${lista.at(-1).valor} años. El ahorro se entrega a más tardar a los ${PROFESIONAL[form.product].plazos.at(-1).valor} años del menor.`;
}

/** Paso 3: forma de pago, plazo y montos. */
export function profesionalParamsHtml(form) {
  const key = form.product;
  const p = PROFESIONAL[key];
  const minAhorro = p.restriccionSA[`6|${p.planes[0].id}`]?.[0] ?? 60000;
  const minProt = key === 'pro' ? p.restriccionSA[`5|${p.planes[0].id}`]?.[0] ?? 60000 : null;
  return `<fieldset class="cz-ds-pane" data-cz-step="3" tabindex="-1" hidden>
      <legend class="cz-ds-legend">Ahorro y forma de pago</legend>
      <div class="cz-grid">
        <label class="cz-field">Años de pago
          <select name="plan" aria-describedby="cz-pf-plan-hint">${opts(planesDe(key), form.plan, 'Selecciona')}</select>
          <small id="cz-pf-plan-hint" class="cz-sa-hint">${key === 'pab' ? 'Abuelos siempre paga en 1, 5 o 10 años.' : 'Regulares: paga durante todo el plazo.'}</small>
          ${fieldErr('plan')}
        </label>
        <label class="cz-field">Plazo del ahorro
          <select name="plazo" aria-describedby="cz-pf-plazo-hint">${plazoOptionsHtml(form)}</select>
          <small id="cz-pf-plazo-hint" class="cz-sa-hint">${e(plazoHint(form))}</small>
          ${fieldErr('plazo')}
        </label>
        <label class="cz-field">Ahorro garantizado que recibirá el menor
          <input name="ahorro" type="number" inputmode="numeric" min="${minAhorro}" step="1000" value="${e(form.ahorro)}" placeholder="Ej. 500000" aria-describedby="cz-pf-ahorro-hint">
          <small id="cz-pf-ahorro-hint" class="cz-sa-hint">Mínimo ${formatMoney(minAhorro)} MXN.${key === 'pro' ? ' No puede ser mayor que la protección.' : ''}</small>
          ${fieldErr('ahorro')}
        </label>
        ${key === 'pro' ? `<label class="cz-field">Protección por fallecimiento (suma asegurada)
          <input name="sa" type="number" inputmode="numeric" min="${minProt}" step="1000" value="${e(form.sa)}" placeholder="Igual al ahorro" aria-describedby="cz-pf-sa-hint">
          <small id="cz-pf-sa-hint" class="cz-sa-hint">Mínimo ${formatMoney(minProt)} MXN. Si la dejas vacía, se iguala al ahorro.</small>
          ${fieldErr('sa')}
        </label>` : '<input type="hidden" name="sa" value="">'}
        <label class="cz-field">Moneda<input value="Nacional (MXN)" readonly></label>
        <label class="cz-field">Periodicidad<input value="Anual" readonly></label>
      </div>
      <p id="cz-pf-recibe" class="cz-pf-recibe" aria-live="polite">${e(recibeTexto(form))}</p>
      ${key === 'pab' ? '<p class="muted">Profesional Abuelos no lleva protección por fallecimiento: la cifra principal es el ahorro garantizado.</p>' : ''}
    </fieldset>`;
}

export function recibeTexto(form) {
  const plazo = valorPlazo(form.product, form.plazo);
  const menor = form.menor === '' ? null : Number(form.menor);
  const ahorro = Number(form.ahorro);
  if (plazo === null || menor === null || !(ahorro > 0)) return 'Completa la edad del menor, el plazo y el ahorro para ver qué recibirá.';
  return `El menor recibe ${formatMoney(ahorro)} a los ${menor + plazo} años (dentro de ${plazo} años).`;
}

/** Aviso al cambiar de enfoque: qué cambió y qué se conservó. */
export function avisoCambio(antes, ahora, form) {
  if (!esProfesional(antes) || antes === ahora) return '';
  const cambios = ahora === 'pab'
    ? ['los pagos son de 1, 5 o 10 años', 'ya no hay protección por fallecimiento']
    : ['vuelve la protección por fallecimiento', 'puedes pagar durante todo el plazo'];
  const [amin, amax] = rangoAsegurado(ahora, form.plan);
  const edad = form.edad === '' ? null : Number(form.edad);
  if (edad !== null && (edad < amin || edad > (ahora === 'pro' ? 80 : amax)))
    cambios.push(`la edad ${edad} no aplica para ${QUIEN_PAGA[ahora].corto} (${amin} a ${amax}); captúrala de nuevo`);
  return `Cambiaste a ${PROFESIONAL[ahora].nombre}: ${cambios.join('; ')}. Se conservan la edad del menor y el ahorro.`;
}

/** Validación de pasos 2 y 3; devuelve [[campo, mensaje]]. */
export function validateProfesionalStep(n, form, result) {
  const failures = [];
  const key = form.product;
  if (n === 2) {
    if (!['1', '2'].includes(form.genero)) failures.push(['genero', 'Selecciona el sexo del solicitante.']);
    if (!['no_fumador', 'fumador'].includes(form.habito)) failures.push(['habito', 'Selecciona un hábito válido.']);
    const [amin, amax] = rangoAsegurado(key, form.plan);
    const max = key === 'pro' ? 80 : amax;
    const edad = Number(form.edad);
    if (form.edad === '' || !Number.isSafeInteger(edad) || edad < amin || edad > max)
      failures.push(['edad', `La edad de ${QUIEN_PAGA[key].corto} debe estar entre ${amin} y ${max} años.`]);
    const [mmin, mmax] = rangoMenor(key);
    const menor = Number(form.menor);
    if (form.menor === '' || !Number.isSafeInteger(menor) || menor < mmin || menor > mmax)
      failures.push(['menor', `La edad del menor está fuera del rango de aceptación: ${mmin} a ${mmax} años.`]);
  }
  if (n === 3) {
    const campos = new Set(['plan', 'plazo', 'ahorro', 'sa', 'edad']);
    for (const err of result?.errors ?? []) if (campos.has(err.field)) failures.push([err.field, err.message]);
  }
  return failures;
}

/** Paso 5: renglones del resumen. */
export function profesionalSummaryRows(form) {
  const p = PROFESIONAL[form.product];
  const label = (list, id) => (list.find(x => String(x.id) === String(id)) || {}).label || '—';
  const plazo = valorPlazo(form.product, form.plazo);
  const rows = [
    ['Producto', `${p.nombre} · Educación`],
    ['Paga', QUIEN_PAGA[form.product].titulo],
    ['Nombre', form.nombre.trim() || 'Apreciable'],
    ['Sexo del solicitante', form.genero === '1' ? 'Hombre' : form.genero === '2' ? 'Mujer' : '—'],
    ['Edad', form.edad ? `${form.edad} años` : '—'],
    ['Hábito', form.habito === 'fumador' ? 'Fumador' : 'No fumador'],
    ['Edad del menor', form.menor !== '' ? `${form.menor} años` : '—'],
    ['Años de pago', label(p.planes, form.plan)],
    ['Plazo del ahorro', plazo ? `${plazo} años` : '—'],
    ['Ahorro garantizado', form.ahorro ? formatMoney(Number(form.ahorro)) : '—'],
  ];
  if (form.product === 'pro') rows.push(['Protección por fallecimiento', formatMoney(Number(form.sa || form.ahorro || 0))]);
  if (form.menor !== '' && plazo) rows.push(['El menor lo recibe a los', `${Number(form.menor) + plazo} años`]);
  return rows;
}

/** Aviso fijo mientras las primas no estén cotejadas con Nautilus. */
export function cotejoNoteHtml() {
  return PRIMAS_COTEJADAS ? '' : `<p class="cz-pf-cotejo" role="note"><strong>Primas pendientes de cotejo con Nautilus.</strong> Se calculan con las tarifas de la liberación ${LIBERACION}, pero todavía no se comparan al peso contra cotizaciones impresas. Úsalas solo como referencia interna.</p>`;
}
