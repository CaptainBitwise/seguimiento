import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote, recargoFijo} from './engine.js';
import {generateNative} from './projection-engine.js';
import {consolidaReserves, pendingConsolidaLabels} from './consolida-reserves.js';
import factors from './consolida-reserve-factors.js';

const input = {product:'con',edad:27,genero:1,habito:'no_fumador',plan:4,plazo:22,
  sa:700000,tc:2,seleccion:[1,8,2,7],inflacion:3.5};
const result = quote(input);
const make = (changes={}, inflation=3.5, years) => {
  const next = {...input,...changes};
  const nextResult = quote(next);
  assert.equal(nextResult.ok,true,JSON.stringify(nextResult.errors));
  return generateNative({input:next,result:nextResult},inflation,years ?? 65-next.edad);
};

test('monthly reserve badges clear only for complete, numeric columns', () => {
  const table = make();
  const pending = pendingConsolidaLabels(table);
  assert.deepEqual([...pending], []);
  const columns = Object.fromEntries(table.columns.map(column => [column.label,column.id]));
  for (const row of table.rows) {
    assert.equal(row[columns['Ahorro Adicional']],'0');
    assert.equal(row[columns['Ahorro Adicional Proyectado']],'0');
    assert.match(row[columns['Recuperación Proyectada']],/^\d+$/);
  }
  assert.equal(table.rows[0][columns['Recuperación Proyectada']],'0');
  const ptp = table.columns.find(c => c.label === 'Protección Total Proyectada').id;
  const partial = structuredClone(table);
  partial.rows[37][ptp] = '—';
  assert.ok(pendingConsolidaLabels(partial).has('Protección Total Proyectada'));
  partial.rows[37][ptp] = 'NaN';
  assert.ok(pendingConsolidaLabels(partial).has('Protección Total Proyectada'));
  assert.equal(pendingConsolidaLabels({...table,rows:[]}).size,12);
});

test('monthly model supports catalog profiles beyond the PDF samples', () => {
  const cases = [
    {edad:40},{edad:18},{genero:2},{habito:'fumador'},{sa:500000},
    {plan:1},{plan:3},{plan:5},{plan:6},
    {edad:35,genero:2,habito:'fumador',plan:5,sa:900000,tc:1},
  ];
  for (const changes of cases) {
    const next = {...input,...changes};
    const nextResult = quote(next);
    assert.equal(nextResult.ok,true,JSON.stringify({changes,errors:nextResult.errors}));
    const habit = next.habito === 'fumador' ? 1 : 2;
    assert.ok(factors.profiles[`${next.edad}:${next.genero}:${habit}:${next.plan}:${next.tc}`]);
    const years = 65-next.edad;
    const charge = recargoFijo('con',next.plan,next.plazo);
    const reserves = consolidaReserves(next,nextResult,3.5,years,charge);
    assert.equal(reserves?.length,years,JSON.stringify(changes));
    assert.ok(reserves.every(row => Object.values(row).every(Number.isSafeInteger)));
    const table = make(changes);
    assert.equal(table.rows.length,years);
    const columns = Object.fromEntries(table.columns.map(c => [c.label,c.id]));
    for (const label of ['Protección Total Garantizada','Protección Total Proyectada','Recuperación Garantizada']) {
      assert.ok(!pendingConsolidaLabels(table).has(label),`${JSON.stringify(changes)}: ${label}`);
    }
    assert.equal(table.rows.at(-1)[columns.Edad],'64');
    assert.equal(consolidaReserves(next,nextResult,3.5,years+1,charge),null);
  }
});

test('monthly model accepts finite nonnegative inflation instead of a PDF-only rate', () => {
  for (const inflation of [0,1,3.49,3.5,4,5]) {
    const reserves = consolidaReserves(input,quote(input),inflation,65-input.edad,2800);
    assert.equal(reserves?.length,38,String(inflation));
    const table = make({},inflation);
    assert.ok(!pendingConsolidaLabels(table).has('Protección Total Proyectada'));
    const ptp = table.columns.find(c => c.label === 'Protección Total Proyectada').id;
    assert.equal(Number(table.rows.at(-1)[ptp]),reserves.at(-1).projectedProtection);
  }
});

test('monthly model fails closed on invalid scope, horizon, quote and additional savings', () => {
  assert.ok(consolidaReserves(input,result,3.5,38,2800));
  for (const changes of [
    {product:'cap'},{plazo:23},{plan:2},{tc:3},{genero:3},{habito:'unknown'},
    {sa:0},{sa:500000.5},{riesgo:2},{moneda:2},{ahorro:100},{ahorrosAdicionales:{1:1000}},
    {ahorrosAdicionales:{38:1000}},{ahorrosAdicionales:{1:'invalid'}},
  ]) assert.equal(consolidaReserves({...input,...changes},result,3.5,38,2800),null,JSON.stringify(changes));
  for (const inflation of [-1,NaN,Infinity]) {
    assert.equal(consolidaReserves(input,result,inflation,38,2800),null);
  }
  for (const years of [0,-1,39,1.5,NaN,Infinity]) {
    assert.equal(consolidaReserves(input,result,3.5,years,2800),null);
  }
  assert.equal(consolidaReserves(input,result,3.5,1,2800)?.length,1);
  for (const changes of [{actualizacion:49},{IdProducto:17},{IdRiesgo:2},{IdMoneda:2}]) {
    assert.equal(consolidaReserves(input,{...result,scope:{...result.scope,...changes}},3.5,38,2800),null);
  }
  assert.equal(consolidaReserves(input,{...result,ok:false},3.5,38,2800),null);
  for (const charge of [-1,NaN,Infinity]) {
    assert.equal(consolidaReserves(input,result,3.5,38,charge),null);
  }
  assert.equal(consolidaReserves(input,{...result,rows:[]},3.5,38,2800),null);
  const changed = structuredClone(result);
  changed.rows.find(row => row.id === 1).prima = 0;
  assert.equal(consolidaReserves(input,changed,3.5,38,2800),null);
  assert.ok(consolidaReserves({...input,ahorrosAdicionales:{1:'',2:'0'}},result,3.5,38,2800));
  const regular = {...input,plan:1,sa:400000,tc:1};
  assert.equal(consolidaReserves({...regular,esquemaPago:1},quote(regular),3.5,38,2800),null);
});

test('monthly model fails closed when a valid quote has no reserve factors', () => {
  const key = '27:1:2:4:2';
  const profile = factors.profiles[key];
  assert.ok(profile);
  delete factors.profiles[key];
  try {
    assert.equal(consolidaReserves(input,result,3.5,38,2800),null);
    assert.ok(pendingConsolidaLabels(make()).has('Protección Total Proyectada'));
  } finally {
    factors.profiles[key] = profile;
  }
});
test('unsupported generated quotes keep PTG II, PTP and RG pending', () => {
  for (const changes of [{ahorrosAdicionales:{1:1000}},{esquemaPago:1,plan:1,tc:1,sa:400000}]) {
    const table=make(changes);
    const pending=pendingConsolidaLabels(table);
    assert.ok(pending.has('Protección Total Proyectada'));
    assert.ok(pending.has('Recuperación Garantizada'));
    if (Number(changes.tc ?? input.tc) === 2) assert.ok(pending.has('Protección Total Garantizada'));
  }
  const invalidMap = make({ahorrosAdicionales:{1:'invalid'}});
  const pending = pendingConsolidaLabels(invalidMap);
  for (const label of ['Ahorro Adicional','Protección Total Proyectada','Recuperación Garantizada',
    'Recuperación Proyectada','Ahorro Adicional Proyectado']) {
    assert.ok(pending.has(label),`invalid contribution map: ${label}`);
  }
});

test('reserve modules are precached and the quote boundary forwards savings', () => {
  const sw=readFileSync(new URL('../../sw.js',import.meta.url),'utf8');
  assert.match(sw,/consolida-reserves\.js/);
  assert.match(sw,/consolida-reserve-factors\.js/);
  const view=readFileSync(new URL('./view.js',import.meta.url),'utf8');
  const boundary=view.slice(view.indexOf('getQuote: () =>'),view.indexOf('// Consolida usa directamente'));
  assert.match(boundary,/ahorrosAdicionales:\{\.\.\.conDraft\.ahorrosAdicionales\}/);
  assert.match(boundary,/esquemaPago:Number\(conDraft\.esquemaPago\)/);
});
