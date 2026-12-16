import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newConsolidaDraft, consolidaProductCard, consolidaFormHtml,consolidaCoverageHtml,consolidaReviewHtml,consolidaPaymentFormsHtml,consolidaQuote,toggleConsolidaCoverage,normalizeConsolidaCoverages,CONSOLIDA_COBERTURAS} from './consolida-ui.js';
const view=readFileSync(new URL('./view.js',import.meta.url),'utf8');
const sw=readFileSync(new URL('../../sw.js',import.meta.url),'utf8');

test('Consolida tiene ficha propia y no usa el modelo Capitaliza como precio',()=>{
  const d=newConsolidaDraft();
  const html=consolidaFormHtml(d,consolidaProductCard(true));
  assert.match(html,/value="con" checked/);
  assert.match(html,/Retiro y protección/);
  for(const term of ['Datos del solicitante','Plazo de pago','Objetivo de ahorro','Art. 93','Art. 151','Art. 185'])assert.ok(html.includes(term),term);
  for(const term of ['Renta vitalicia con garantía','Vista rápida de proyección','Escenario financiero','Ahorro adicional proyectado'])assert.ok(!html.includes(term),`No debe permanecer en Parámetros: ${term}`);
  assert.match(view,/if\(form\.product==='con'\)/);
  // El paso 6 se alimenta de un snapshot {input, result} de Consolida, no de null.
  assert.match(view,/seleccion: result\?\.ok \? result\.rows\.map\(r => r\.id\)/);
  assert.match(view,/const CONSOLIDA_ENABLED = true/);
});

test('El panel muestra las diez coberturas reales de la captura sin inventar primas',()=>{
  const d=newConsolidaDraft();
  assert.equal(CONSOLIDA_COBERTURAS.length,10);
  assert.deepEqual(d.coberturas,['fallecimiento','bit','ise']);
  const html=consolidaCoverageHtml(d);
  assert.match(html,/Fallecimiento \/ Supervivencia/);
  assert.match(html,/Invalidez Sin Espera \(ISE\)/);
  assert.match(html,/DIBA/);
  assert.doesNotMatch(html,/\$\d/);
  assert.match(html,/data-cz-con-cob=/);
});

test('La revisión no crea primas y el PDF exige cálculo vigente',()=>{
  const summary=consolidaReviewHtml(newConsolidaDraft());
  assert.match(summary,/Consolida/);
  assert.doesNotMatch(summary,/Vista previa de proyección/);
  assert.match(summary,/Objetivo de ahorro/);
  // El paso 6 monta el organizador real de columnas (projections.js).
  assert.match(view,/mountProjections\(host\.querySelector\('#cz-con-generate'\)/);
  const projections=readFileSync(new URL('./projections.js',import.meta.url),'utf8');
  // El botón ya no está bloqueado por producto: se habilita sólo con la
  // proyección completa y actual, y sigue exigiendo conexión y autorización.
  assert.match(projections,/data-cp="pdf" \$\{offlineMode\(\)\?'disabled':''\}/);
  assert.match(projections,/function refreshPdfAvailability/);
  assert.match(projections,/button\.disabled=busy\|\|Boolean\(reason\)/);
});

test('El cache incluye el nuevo módulo sin quitar Nautilus',()=>{
  assert.match(sw,/consolida-ui\.js/);
  assert.match(sw,/const CACHE = 'seguimiento-shell-v[0-9]{8}-[a-z0-9-]+'/);
  assert.match(sw,/projection-pdf\.js/);
  assert.match(sw,/comercial|commercial-html\.js/);
  assert.match(sw,/assets\/nautilus\/consolida\/producto14\.png/);
  const ui=readFileSync(new URL('./consolida-ui.js',import.meta.url),'utf8');
  assert.match(ui,/assets\/nautilus\/consolida\/producto14\.png/);
  assert.doesNotMatch(ui,/<svg/);
});

test('IMA y DIBA son alternativas y la cobertura obligatoria permanece seleccionada',()=>{
  const original=newConsolidaDraft();
  const diba=toggleConsolidaCoverage(original,'diba',true);
  assert.ok(diba.coberturas.includes('diba'));
  assert.ok(!diba.coberturas.includes('ima'));
  const ima=toggleConsolidaCoverage(diba,'ima',true);
  assert.ok(ima.coberturas.includes('ima'));
  assert.ok(!ima.coberturas.includes('diba'));
  const mandatory=toggleConsolidaCoverage(ima,'fallecimiento',false);
  assert.ok(mandatory.coberturas.includes('fallecimiento'));
  assert.deepEqual(normalizeConsolidaCoverages(['fallecimiento','ima','diba']),['fallecimiento','ima']);
  const html=consolidaCoverageHtml(diba);
  assert.match(html,/data-cz-con-cob="fallecimiento" checked disabled/);
  assert.match(html,/data-cz-con-cob="diba" checked/);
  assert.match(html,/IMA y DIBA son alternativas/);
});


test('Consolida presenta modalidad anual, semestral, trimestral y mensual en Protecciones y Revisar',()=>{
  const d={...newConsolidaDraft(), edad:'27',genero:'1',pago:'4',sa:'400000',
    coberturas:['fallecimiento','bit','ise','ima']};
  const r=consolidaQuote(d);
  assert.equal(r.ok,true);
  assert.equal(r.totalAnual,23328);
  const detail=consolidaPaymentFormsHtml(d,r);
  assert.match(detail,/Consultar modalidades de pago/);
  for(const name of ['Anual','Semestral','Trimestral','Mensual'])assert.match(detail,new RegExp(name));
  for(const precio of ['$23,328','$12,089','$6,070','$2,029'])assert.ok(detail.includes(precio),precio);
  for(const recargo of ['3.64%','4.08%','4.38%'])assert.ok(detail.includes(recargo),recargo);
  assert.match(consolidaCoverageHtml(d,r),/Consultar modalidades de pago/);
  assert.match(consolidaReviewHtml(d,r),/Formas de pago/);
  assert.match(consolidaReviewHtml(d,r),/\$23,328/);
  assert.equal(consolidaPaymentFormsHtml(d,null),'');
});

// Normalizado con Trasciende y Capitaliza: un solo campo «Nombre del
// asegurado» y sin apellidos. El nombre es opcional; si se captura se imprime
// solo en el saludo «Apreciable:».
test('Consolida pide un solo nombre, opcional, como Trasciende y Capitaliza',()=>{
  const html=consolidaFormHtml(newConsolidaDraft(),consolidaProductCard(true));
  assert.match(html,/Nombre del asegurado/);
  assert.doesNotMatch(html,/name="apellidos"/);
  assert.doesNotMatch(html,/Apellido\(s\)/);
  assert.doesNotMatch(view,/Captura el nombre del solicitante\./);
  assert.doesNotMatch(view,/Captura los apellidos del solicitante\./);
  // El nombre sigue alimentando el saludo del formato sin bloquear la captura.
  assert.match(view,/getClient: \(\) => form\.product === 'con'/);
});
