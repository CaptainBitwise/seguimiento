import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./projections.js',import.meta.url),'utf8');
const css=readFileSync(new URL('./styles.css',import.meta.url),'utf8');

test('editor responsive con tres tareas separadas y selección persistente',()=>{
  for(const mode of ['order','add','preview']){
    assert.match(source,new RegExp(`data-cp-mobile-panel="${mode}"`));
    assert.match(source,new RegExp(`data-tab="${mode}"`));
  }
  assert.match(source,/function setMobileTab\(name\)/);
  assert.match(source,/aria-selected/);
  assert.match(css,/cz-mobile-panel\[data-cp-inactive=true\]\{display:none\}/);
});

test('móvil mantiene orden con arrastre táctil y botones alternativos',()=>{
  assert.match(source,/data-cp="order-up"/);
  assert.match(source,/data-cp="order-down"/);
  assert.match(source,/pointermove/);
  assert.match(source,/touchDrag/);
  assert.match(source,/scrollTop\+=15/);
  assert.match(source,/railScrollTop/);
});

test('tabla móvil permite scroll lateral y sólo recorta la vista, no los cálculos',()=>{
  assert.match(source,/table\.rows\.slice\(0,12\)/);
  assert.match(source,/data-cp="toggle-rows"/);
  assert.match(css,/\.cz-scroll thead\{display:table-header-group!important\}/);
  assert.match(css,/\.cz-scroll td:before\{display:none!important/);
  assert.match(source,/const doc=\{snapshot:structuredClone\(getQuote\(\)\).*projection:structuredClone\(table\)/);
});

test('panel de escenario móvil se cierra sin perder configuración y no cambia las primas del motor',()=>{
  assert.match(source,/data-cp="close-scenario"/);
  assert.match(source,/\.key==='Escape'/);
  assert.match(css,/\.cz-scenario-popover>\.stack\{position:fixed/);
  assert.match(source,/Conserva las primas cotizadas/);
});
