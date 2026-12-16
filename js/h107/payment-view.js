import {escape as e,field,options} from '../domain.js';
import {FRECUENCIAS} from './config.js';
import {paymentRequired,paymentIncluded,normalizePayment} from './payment.js';
export function paymentPanel(d){
 const p=d.domiciliacion,required=paymentRequired(d),active=paymentIncluded(d);
 const input=(key,title,extra='')=>field(`domiciliacion.${key}`,title,p[key],`data-model="domiciliacion.${key}" autocomplete="off" spellcheck="false" ${extra}`);
 return `<section class="stack h107-payment">
  <label class="h107-payment-check"><input type="checkbox" data-model="domiciliacion.incluir" ${active?'checked':''} ${required?'disabled':''}> ${required?'La periodicidad mensual requiere un formato de domiciliación.':'Agregar formato de domiciliación (opcional)'}</label>
  ${!active?'':`<p class="muted">Débito: Domiciliación Bancaria. Crédito: Cargo a Tarjeta de Crédito. Los datos se usan solo en este navegador; no se guardan ni se envían al servidor. Nunca captures el CVV. Las firmas se dejan en blanco.</p>
  <div class="form-grid"><label class="field">Tipo de tarjeta<select data-model="domiciliacion.tarjeta"><option value="">Selecciona</option><option value="debito" ${p.tarjeta==='debito'?'selected':''}>Débito</option><option value="credito" ${p.tarjeta==='credito'?'selected':''}>Crédito</option></select></label>
  ${d.movement!=='periodicidad'?`<label class="field">Periodicidad del cobro<select data-model="domiciliacion.frecuencia">${options(FRECUENCIAS,p.frecuencia,'Selecciona')}</select></label>`:''}
  <label class="field">¿El titular es el mismo contratante?<select data-model="domiciliacion.mismoTitular"><option value="si" ${p.mismoTitular==='si'?'selected':''}>Sí</option><option value="no" ${p.mismoTitular==='no'?'selected':''}>No</option></select></label></div>
  ${p.mismoTitular==='si'?`<p class="callout">Titular: ${e(normalizePayment(d).titular)} · Parentesco: Titular.</p>`:`<div class="form-grid">${input('titular','Nombre completo del titular','maxlength="180"')}${input('parentesco','Parentesco con el contratante','maxlength="60"')}</div>`}
  <div class="form-grid">${input('contacto','Teléfono o correo del contratante','maxlength="100"')}
  <label class="field">Moneda de la póliza<select data-model="domiciliacion.moneda"><option value="">Selecciona</option><option value="MN" ${p.moneda==='MN'?'selected':''}>M.N.</option><option value="USD" ${p.moneda==='USD'?'selected':''}>USD</option></select></label>
  <label class="field">Concepto de Vida<select data-model="domiciliacion.concepto">${options(['Prima','Aportación'],p.concepto)}</select></label></div>
  ${p.tarjeta==='debito'?`<p class="muted">Captura la CLABE, la tarjeta de débito o ambas. Es necesario indicar al menos una.</p><div class="form-grid">${input('clabe','CLABE (18 dígitos)','inputmode="numeric" maxlength="18"')}${input('debito','Número de tarjeta de débito (16 dígitos)','inputmode="numeric" maxlength="16"')}${input('banco','Banco de la cuenta o tarjeta de débito','maxlength="80"')}</div>`:''}
  ${p.tarjeta==='credito'?`<div class="form-grid">${input('credito','Número de tarjeta de crédito','inputmode="numeric" maxlength="16"')}${input('vencimiento','Vencimiento (MM/AA)','inputmode="numeric" maxlength="5" placeholder="04/31"')}
  <label class="field">Tipo de tarjeta de crédito<select data-model="domiciliacion.red"><option value="">Selecciona</option><option value="visa_mastercard" ${p.red==='visa_mastercard'?'selected':''}>Visa / Mastercard</option><option value="amex" ${p.red==='amex'?'selected':''}>American Express</option></select></label>
  ${required?'<p class="callout">Para mensual se marcará Cargo Automático (CAT).</p>':`<label class="field">Tipo de cargo<select data-model="domiciliacion.modalidad"><option value="automatico" ${p.modalidad==='automatico'?'selected':''}>Automático (CAT)</option><option value="unico" ${p.modalidad==='unico'?'selected':''}>Único (CUT)</option></select></label>`}</div>`:''}
  <small>Se reutilizan la póliza, la fecha, el contratante y los datos del agente del H107. No se solicitan importes ni identificación oficial.</small>`}
 </section>`;
}
