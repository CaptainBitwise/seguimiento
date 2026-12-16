// Captura de Trasciende Menores dentro del asistente estándar. Las reglas viven en
// trasciende-menores.js; aquí sólo hay presentación y validación de pasos.
import {escape as e} from '../domain.js';
import {nameFieldHtml, habitFieldHtml, fieldErr} from './quote-ui.js';
import {formatMoney} from './engine.js';
import {PRODUCT_TRM, rangoMenorTrm, rangoContratanteTrm, rangoSaTrm, contratanteObligatorio} from './trasciende-menores.js';

const esTrasciende = product => product === 'tra' || product === 'trm';

function enfoqueCard(value, titulo, detalle, hechos, product) {
  return `<label class="cz-ds-choice">
    <input type="radio" name="enfoqueTra" value="${value}" ${product === value ? 'checked' : ''}>
    <span class="cz-ds-choice-body"><strong>${e(titulo)}</strong><small>${e(detalle)}</small>
      <ul class="cz-pf-facts">${hechos.map(h => `<li>${e(h)}</li>`).join('')}</ul></span>
  </label>`;
}

/** Debajo de las tarjetas de producto: ¿a quién protege Trasciende? */
export function enfoqueTrasciendeHtml(product) {
  if (!esTrasciende(product)) return '';
  const [mmin, mmax] = rangoMenorTrm();
  return `<fieldset class="cz-pf-enfoque">
      <legend class="cz-ds-legend">¿A quién protege?</legend>
      <div class="cz-ds-choices">
        ${enfoqueCard('tra', 'Adulto', 'Trasciende', ['Asegurado de 18 a 80 años', 'Coberturas opcionales de invalidez, accidente y mujer'], product)}
        ${enfoqueCard('trm', 'Menor de edad', 'Trasciende Menores', [`Asegurado de ${mmin} a ${mmax} años`, 'Muerte Accidental del Contratante incluida', 'Paga en 1, 5, 10, 15 o 20 años'], product)}
      </div>
    </fieldset>`;
}

/** Paso 2: datos del menor. */
export function menoresApplicantHtml(form) {
  const sexo = [['', 'Selecciona'], ['1', 'Hombre'], ['2', 'Mujer']]
    .map(([id, label]) => `<option value="${id}" ${String(form.genero) === id ? 'selected' : ''}>${label}</option>`).join('');
  const [mmin, mmax] = rangoMenorTrm(form.plan);
  return `<fieldset class="cz-ds-pane" data-cz-step="2" tabindex="-1" hidden>
      <legend class="cz-ds-legend">Datos del menor</legend>
      <div class="cz-grid cz-applicant">
        ${nameFieldHtml(form.nombre)}
        <label class="cz-field">Sexo del menor
          <select name="genero">${sexo}</select>
          ${fieldErr('genero')}
        </label>
        <label class="cz-field">Edad del menor
          <input name="edad" type="number" inputmode="numeric" min="${mmin}" max="${mmax}" step="1" value="${e(form.edad)}" placeholder="Ej. 5" aria-describedby="cz-trm-edad-hint">
          <small id="cz-trm-edad-hint" class="cz-sa-hint">De ${mmin} a ${mmax} años.</small>
          ${fieldErr('edad')}
        </label>
        ${habitFieldHtml(form.habito)}
      </div>
    </fieldset>`;
}

export function contratanteHint(plan) {
  const [cmin, cmax] = rangoContratanteTrm(plan);
  const regla = !plan ? 'Obligatoria salvo con pago único.' : contratanteObligatorio(plan) ? 'Obligatoria con este plazo de pago.' : 'Opcional con pago único.';
  return `${regla} De ${cmin} a ${cmax} años; activa la Muerte Accidental del Contratante.`;
}

/** Paso 3: edad del contratante (su obligación depende del plazo de pago). */
export function contratanteFieldHtml(form) {
  const [cmin, cmax] = rangoContratanteTrm(form.plan);
  return `<label class="cz-field">Edad del contratante
          <input name="contratante" type="number" inputmode="numeric" min="${cmin}" max="${cmax}" step="1" value="${e(form.contratante)}" placeholder="Ej. 35" aria-describedby="cz-trm-contratante-hint">
          <small id="cz-trm-contratante-hint" class="cz-sa-hint">${e(contratanteHint(form.plan))}</small>
          ${fieldErr('contratante')}
        </label>`;
}

export function saHintMenores(plan) {
  const [smin, smax] = rangoSaTrm(plan);
  return `De ${formatMoney(smin)} a ${formatMoney(smax)} MXN.`;
}

/** Paso 5: renglones del resumen. */
export function menoresSummaryRows(form) {
  const plan = PRODUCT_TRM.planes.find(p => String(p.id) === String(form.plan));
  return [
    ['Producto', 'Trasciende Menores · Protección y ahorro para el menor'],
    ['Nombre', form.nombre.trim() || 'Apreciable'],
    ['Sexo del menor', form.genero === '1' ? 'Hombre' : form.genero === '2' ? 'Mujer' : '—'],
    ['Edad del menor', form.edad !== '' ? `${form.edad} ${form.edad === '1' ? 'año' : 'años'}` : '—'],
    ['Hábito', form.habito === 'fumador' ? 'Fumador' : 'No fumador'],
    ['Edad del contratante', form.contratante !== '' ? `${form.contratante} años` : 'Sin contratante'],
    ['Plazo de pago', plan?.label ?? '—'],
    ['Protección', '100 años'],
    ['Suma asegurada', form.sa ? formatMoney(Number(form.sa)) : '—'],
  ];
}

/** Validación de pasos 2 y 3; devuelve [[campo, mensaje]]. */
export function validateMenoresStep(n, form, result) {
  const failures = [];
  if (n === 2) {
    if (!['1', '2'].includes(form.genero)) failures.push(['genero', 'Selecciona el sexo del menor.']);
    if (!['no_fumador', 'fumador'].includes(form.habito)) failures.push(['habito', 'Selecciona un hábito válido.']);
    const [mmin, mmax] = rangoMenorTrm(form.plan);
    const edad = Number(form.edad);
    if (form.edad === '' || !Number.isSafeInteger(edad) || edad < mmin || edad > mmax)
      failures.push(['edad', `La edad del menor debe estar entre ${mmin} y ${mmax} años.`]);
  }
  if (n === 3) {
    if (!form.plan) failures.push(['plan', 'Selecciona el plazo de pago.']);
    const campos = new Set(['contratante', 'sa']);
    for (const err of result?.errors ?? []) if (campos.has(err.field)) failures.push([err.field, err.message]);
  }
  return failures;
}
