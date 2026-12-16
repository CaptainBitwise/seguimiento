// Presentación común del cotizador: los productos comparten tabla de
// coberturas, totales, formas de pago y resumen. Un producto nuevo sólo arma
// sus filas; aquí no hay tarifas ni reglas de negocio.
import {escape as e} from '../domain.js';
import {formatMoney} from './engine.js';
import {paymentForms} from './payment-forms.js';

export function fieldErr(name) {
  return `<small class="cz-field-error" data-cz-err="${name}" hidden></small>`;
}

export function nameFieldHtml(value) {
  return `<label class="cz-field cz-field-wide">Nombre del asegurado
          <input name="nombre" maxlength="180" autocomplete="off" value="${e(value)}" placeholder="Nombre y apellidos">
        </label>`;
}

export function habitFieldHtml(habito) {
  const choice = (value, icon, label) => `<label class="cz-habit-choice">
              <input name="habito" type="radio" value="${value}" ${habito === value ? 'checked' : ''}>
              <span class="cz-habit-icon" aria-hidden="true">${icon}</span>
              <span class="cz-habit-text"><strong>${label}</strong></span>
            </label>`;
  return `<div class="cz-habit-field" aria-labelledby="cz-habito-label">
          <span id="cz-habito-label" class="cz-habit-label">Hábito del solicitante</span>
          <div class="cz-habit-options" role="radiogroup" aria-labelledby="cz-habito-label">
            ${choice('no_fumador', '🚭', 'No fumador')}
            ${choice('fumador', '🚬', 'Fumador')}
          </div>
          ${fieldErr('habito')}
        </div>`;
}

/** Paso 2, idéntico en todos los productos. */
export function applicantPaneHtml({nombre = '', genero = '', edad = '', habito = 'no_fumador'}) {
  const sexo = [['', 'Selecciona'], ['1', 'Hombre'], ['2', 'Mujer']]
    .map(([id, label]) => `<option value="${id}" ${String(genero) === id ? 'selected' : ''}>${label}</option>`).join('');
  return `<fieldset class="cz-ds-pane" data-cz-step="2" tabindex="-1" hidden>
      <legend class="cz-ds-legend">Datos del solicitante</legend>
      <div class="cz-grid cz-applicant">
        ${nameFieldHtml(nombre)}
        <label class="cz-field">Sexo del solicitante
          <select name="genero">${sexo}</select>
          ${fieldErr('genero')}
        </label>
        <label class="cz-field">Edad
          <input name="edad" type="number" inputmode="numeric" min="0" max="99" step="1" value="${e(edad)}" placeholder="Ej. 35">
          ${fieldErr('edad')}
        </label>
        ${habitFieldHtml(habito)}
      </div>
    </fieldset>`;
}

/**
 * Tabla de coberturas.
 * rows: {attrs, name, mandatory, available, included, note, sa, prima}
 */
export function coverageTableHtml(rows, hint = '') {
  const selected = rows.filter(r => r.included && r.available).length;
  const optional = rows.filter(r => !r.mandatory && r.available).length;
  const money = value => value === null || value === undefined ? '—' : formatMoney(value);
  const body = rows.map(r => {
    const included = r.available && r.included;
    const label = r.mandatory ? 'Cobertura obligatoria: ' : r.available ? 'Incluir cobertura: ' : 'Cobertura no disponible: ';
    const check = `<input type="checkbox" ${r.attrs} ${included ? 'checked' : ''} ${r.mandatory || !r.available ? 'disabled' : ''} aria-label="${e(label + r.name)}">`;
    const tag = !r.available ? '<span class="cz-tag cz-tag-unavailable">No disponible</span>' : r.mandatory ? '<span class="cz-tag cz-tag-required">Obligatoria</span>' : '<span class="cz-tag cz-tag-optional">Opcional</span>';
    const note = r.note ? `<small class="cz-reason">${e(r.note)}</small>` : '';
    const rowClass = !r.available ? 'cz-off' : included ? 'cz-coverage-selected' : 'cz-coverage-unselected';
    return `<tr class="cz-coverage-row ${rowClass}"><td class="cz-check" data-label="Incluir">${check}</td><td class="cz-coverage-name" data-label="Cobertura"><span class="cz-cover-title">${e(r.name)}</span>${tag}${note}</td><td class="cz-num" data-label="Suma asegurada"><span class="cz-coverage-value">${money(r.sa)}</span></td><td class="cz-num" data-label="Prima anual"><span class="cz-coverage-value">${money(r.prima)}</span></td></tr>`;
  }).join('');
  return `<div class="cz-coverage-guide">
    <div><strong>Elige las coberturas que necesita tu cliente</strong><p>Las obligatorias ya están incluidas. Puedes activar o desactivar las opcionales disponibles; si una depende de otra, se ajustan juntas.${hint ? ` ${e(hint)}` : ''}</p></div>
    <div class="cz-coverage-stats" aria-live="polite"><span><strong>${selected}</strong> incluidas</span><span><strong>${optional}</strong> opcionales disponibles</span></div>
  </div>
  <div class="cz-scroll cz-coverage-scroll" tabindex="0" role="region" aria-label="Coberturas, sumas aseguradas y primas">
    <table class="cz-coverage-table"><thead><tr><th scope="col">Incluir</th><th scope="col">Cobertura</th><th scope="col">Suma asegurada</th><th scope="col">Prima anual</th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
}

// Modalidades de pago estilo Nautilus: "N pagos de $X" y "Anualizado $Y".
export function payFormsHtml(product, result, plan) {
  if (!result?.ok) return '';
  const rows = paymentForms(product, result.totalAnual, plan);
  if (!rows.length) return '';
  const items = rows.map(r => {
    const tag = r.recargo ? ` <span class="cz-tag">+${e(String(r.recargo))}%</span>` : '';
    return `<li class="cz-payform">
      <span class="cz-payform-name">${e(r.descripcion)}${tag}</span>
      <span class="cz-payform-pay">${r.pagos} ${r.pagos === 1 ? 'pago' : 'pagos'} de <strong>${formatMoney(r.prima)}</strong></span>
      <span class="cz-payform-year">Anualizado <strong>${formatMoney(r.anualizada)}</strong></span>
    </li>`;
  }).join('');
  return `<section class="cz-payforms" aria-label="Formas de pago">
    <h3>Formas de pago</h3>
    <ul class="cz-payforms-list">${items}</ul>
    <p class="muted">Recargo por pago fraccionado del catálogo de Nautilus aplicado al total anual; importes redondeados al peso.</p>
  </section>`;
}

export function payDetailsHtml(product, result, plan) {
  const forms = payFormsHtml(product, result, plan);
  return forms ? `<details class="cz-coverage-paydetails"><summary>Consultar modalidades de pago</summary>${forms}</details>` : '';
}

export function totalsHtml(product, result, plan) {
  if (!result?.ok) return '<p class="muted">Completa y revisa los datos para obtener el total anual.</p>';
  if (!result.rows.length) return '<p class="muted">Completa los datos generales para ver las primas.</p>';
  const ahorro = product === 'cap';
  return `<div class="cz-coverage-totals" aria-label="Resumen de primas">
    <div><span>Prima anual del seguro</span><strong>${formatMoney(result.primaSeguro)}</strong></div>
    ${ahorro ? `<div><span>Prima anual de ahorro</span><strong>${formatMoney(result.primaAhorro)}</strong></div>` : ''}
    <div class="cz-coverage-payable"><span>Total anual a pagar</span><strong>${formatMoney(result.totalAnual)}</strong></div>
  </div>
  ${payDetailsHtml(product, result, plan)}
  <p class="cz-coverage-note">Las primas corresponden a las coberturas seleccionadas${ahorro ? ' más la aportación anual de ahorro' : ''}. Las proyecciones se cotejan con Nautilus.</p>`;
}

/** Paso 5. rows: [etiqueta, valor]; coverages: nombres incluidos. */
export function reviewHtml({product, rows, result, plan, coverages}) {
  const total = result?.ok ? formatMoney(result.totalAnual) : 'Completa los datos para calcularla';
  return `<dl class="cz-ds-summary">${rows.map(([k, v]) => `<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`).join('')}</dl>
    <p class="cz-ds-sum-total"><span>Total anual a pagar</span><strong>${e(total)}</strong></p>
    ${payFormsHtml(product, result, plan)}
    <h3>Coberturas incluidas</h3>
    <ul class="cz-lines">${coverages.length ? coverages.map(nombre => `<li><span>${e(nombre)}</span><strong>Incluida</strong></li>`).join('') : '<li><span class="muted">Sin coberturas seleccionadas</span></li>'}</ul>
    <p class="muted">Riesgo Estándar · MXN. Revisa los datos antes de continuar.</p>`;
}
