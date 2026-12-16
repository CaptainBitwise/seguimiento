import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {consolidaProductCard} from './consolida-ui.js';
const view=readFileSync(new URL('./view.js',import.meta.url),'utf8');
const css=readFileSync(new URL('./styles.css',import.meta.url),'utf8');

test('Consolida se habilita conservando su ficha, sus protecciones y su motor',()=>{
  // La ficha sigue pudiendo renderizarse deshabilitada (control reutilizable),
  // pero el asistente ya abre Consolida con CONSOLIDA_ENABLED = true.
  const html=consolidaProductCard(false,false);
  assert.match(html,/value="con"[^>]*disabled/);
  assert.match(html,/aria-disabled="true"/);
  assert.match(html,/Temporalmente no disponible/);
  assert.match(view,/const CONSOLIDA_ENABLED = true/);
  assert.match(view,/consolidaProductCard\(form\.product === 'con', CONSOLIDA_ENABLED\)/);
  assert.match(view,/if \(!CONSOLIDA_ENABLED && form\.product === 'con'\) form\.product = 'cap'/);
  assert.match(view,/target\.value === 'con' && !CONSOLIDA_ENABLED/);
});

test('Capitaliza y Trasciende contienen las columnas y la tabla en su panel',()=>{
  assert.match(css,/\.cz-projections \[data-cp-columns\]\{display:grid;grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css,/\.cz-projections \.cz-sort-rail,\.cz-projections \.cz-scroll\{width:100%;min-width:0;max-width:100%/);
  assert.match(css,/\.cz-projections \.cz-scroll table\{width:max-content;min-width:100%;max-width:none\}/);
  assert.match(css,/\.cz-projections \.cz-scroll\{max-height:52vh;overflow-x:auto;overflow-y:auto\}/);
});
