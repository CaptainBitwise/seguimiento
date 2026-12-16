import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote} from './engine.js';
import {coverageTableHtml} from './quote-ui.js';
const view=readFileSync(new URL('./view.js',import.meta.url),'utf8');
const css=readFileSync(new URL('./styles.css',import.meta.url),'utf8');
const shell=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const shellCss=readFileSync(new URL('../../styles.css',import.meta.url),'utf8');
const sw=readFileSync(new URL('../../sw.js',import.meta.url),'utf8');
const source=view.slice(view.indexOf('function tableHtml(result) {'),view.indexOf('function errorsHtml(result) {'));
const tableHtml=new Function('coverageTableHtml',source+';return tableHtml;')(coverageTableHtml);
const ui=readFileSync(new URL('./quote-ui.js',import.meta.url),'utf8');

test('sidebar desktop reserva scroll para menú y hace visible soporte',()=>{
  assert.match(shell,/class="sidebar-nav-block" id="aa-sidebar-menu"/);
  assert.match(shell,/ESTAMOS PARA APOYARTE/);
  assert.match(shell,/href="https:\/\/wa\.me\/522294502492"/);
  assert.match(shellCss,/\.sidebar-nav-block\{flex:1 1 auto;min-height:0;overflow-y:auto/);
  assert.match(shellCss,/\.sidebar-bottom\{flex:0 0 auto/);
});
test('sidebar móvil colapsa menú pero conserva soporte y botón accesible',()=>{
  assert.match(shell,/data-action="nav-toggle" aria-controls="aa-sidebar-menu" aria-expanded="false"/);
  assert.match(shell,/action==='nav-toggle'/);
  assert.match(shellCss,/\.sidebar\.is-open \.sidebar-nav-block\{display:block\}/);
  assert.match(shellCss,/\.sidebar-bottom\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
});
test('protecciones distinguen disponible, obligatoria, precio y suma',()=>{
  const f={product:'tra',edad:29,genero:2,plan:4,plazo:24,sa:400000};
  const q=quote(f);
  assert.equal(q.ok,true);
  const html=tableHtml(q);
  assert.match(html,/cz-coverage-guide/);
  assert.match(html,/cz-tag-required/);
  assert.match(html,/cz-tag-optional/);
  assert.match(html,/Suma asegurada/);
  assert.match(html,/Prima anual/);
  assert.match(html,/cz-coverage-value/);
  assert.equal((html.match(/class="cz-coverage-row /g)||[]).length,q.coverages.length);
});
test('coberturas no disponibles muestran motivo y se bloquea su selección',()=>{
  const q=quote({product:'tra',edad:30,genero:1,plan:4,plazo:24,sa:400000});
  const html=tableHtml(q);
  assert.match(html,/cz-tag-unavailable/);
  assert.match(html,/Cobertura no disponible/);
  assert.match(html,/disabled/);
  assert.match(view,/box\.checked \|\| box\.dataset\.czMandatory === 'true'/);
});
test('flujo conserva seis pasos y aligeró resultado sin modificar cotizador/PDF',()=>{
  assert.match(view,/const STEPS = \['Producto', 'Solicitante', 'Parámetros', 'Protecciones', 'Revisar', 'Generar'\]/);
  assert.match(ui,/Consultar modalidades de pago/);
  assert.match(sw,/'\.\/js\/cotizador\/quote-ui\.js'/);
  assert.match(view,/data-cz-step="6"/);
  assert.match(css,/cz-coverage-scroll \.cz-coverage-table thead\{display:none\}/);
  assert.match(sw,/const CACHE = 'seguimiento-shell-v[0-9]{8}-[a-z0-9-]+'/);
  assert.match(sw,/'\.\/js\/cotizador\/data-fumador\.js'/);
  assert.match(sw,/'\.\/js\/cotizador\/trasciende-vg-factors-fumador\.js'/);
});
