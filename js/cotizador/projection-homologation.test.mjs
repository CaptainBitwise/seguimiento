import test from 'node:test';
import assert from 'node:assert/strict';
import {aniosProyeccion, validarFilasProyeccion, generateNative} from './projection-engine.js';
import {defaultLayout, printableColumns} from './projection-model.js';
import {DEFAULT_RATE_10} from './scenario-catalog.js';
import {quote} from './engine.js';

const input={product:'tra',edad:27,genero:1,plan:4,plazo:24,sa:400000,seleccion:[5,8,2,7]};
const snapshot={input,result:quote(input)};

test('Trasciende a edad 100: 73 anualidades a los 27 años, no cien filas',()=>{
  assert.equal(aniosProyeccion('tra',4,27,24),73);
  assert.equal(validarFilasProyeccion('tra',4,27,24,73),73);
  assert.equal(validarFilasProyeccion('tra',4,27,24,26),26);
  assert.throws(()=>validarFilasProyeccion('tra',4,27,24,74),/1 a 73 anualidades/);
  assert.throws(()=>validarFilasProyeccion('tra',4,27,24,100),/1 a 73 anualidades/);
  assert.throws(()=>validarFilasProyeccion('tra',4,27,24,0),/1 a 73 anualidades/);
  assert.throws(()=>validarFilasProyeccion('tra',4,27,24,10.5),/1 a 73 anualidades/);
});

test('Capitaliza Temporal con plan «A edad 65»: 65 − edad anualidades (PDF M29)',()=>{
  assert.equal(validarFilasProyeccion('cap',7,29,25,36),36);
  assert.throws(()=>validarFilasProyeccion('cap',7,29,25,37),/1 a 36 anualidades/);
});

// Consigna: edades 18, 27, 55 y 80 con distintos plazos. Para «A edad 100»
// el horizonte es 100 − edad (nunca 100 filas) y ninguna interfaz puede
// emitir una tabla con más anualidades que las que admite el contrato.
test('Horizonte por edad 18/27/55/80: la tabla no puede exceder el contrato',()=>{
  for (const [edad, max] of [[18,82],[27,73],[55,45],[80,20]]) {
    assert.equal(aniosProyeccion('tra',4,edad,24),max,`tra edad ${edad}`);
    assert.equal(validarFilasProyeccion('tra',4,edad,24,max),max);
    assert.throws(()=>validarFilasProyeccion('tra',4,edad,24,max+1),
      new RegExp(`1 a ${max} anualidades`),`tra edad ${edad} rechaza ${max+1}`);
    const input={product:'tra',edad,genero:1,plan:4,plazo:24,sa:400000,seleccion:[5,8,2,7]};
    const table=generateNative({input,result:quote(input)},5,max);
    assert.equal(table.rows.length,max,`filas tra edad ${edad}`);
    assert.equal(table.rows[max-1].c1,'99',`la última edad de tra ${edad} sigue siendo 99`);
  }
  // Capitaliza distingue el plazo: «A edad 100 años» (24) llega a los 100 y
  // «Temporal» (25) proyecta los años de pago del plan —10 con el plan «10
  // años»— sin mirar la edad (PDFs H73/P10 → 10 filas a los 73, H46/P15 → 15).
  for (const [edad, m100, mTemporal] of [[18,82,10],[27,73,10],[55,45,10],[80,20,10]]) {
    assert.equal(aniosProyeccion('cap',4,edad,24),m100,`cap a 100, edad ${edad}`);
    assert.equal(aniosProyeccion('cap',4,edad,25),mTemporal,`cap temporal, edad ${edad}`);
    assert.throws(()=>validarFilasProyeccion('cap',4,edad,24,m100+1),
      new RegExp(`1 a ${m100} anualidades`));
    assert.throws(()=>validarFilasProyeccion('cap',4,edad,25,mTemporal+1),
      new RegExp(`1 a ${mTemporal} anualidades`));
    for (const [plazo, max] of [[24,m100],[25,mTemporal]]) {
      const input={product:'cap',edad,genero:1,plan:4,plazo,sa:500000,ahorro:60000,seleccion:[5,8,2]};
      const table=generateNative({input,result:quote(input)},5,max,DEFAULT_RATE_10);
      assert.equal(table.rows.length,max,`filas cap plazo ${plazo} edad ${edad}`);
    }
  }
});

test('La configuración de Trasciende replica 7 columnas Nautilus y agrupa Año en Básicas',()=>{
  const table=generateNative(snapshot,5,73);
  const layout=defaultLayout(table.columns,'trasciende','tra');
  assert.equal(layout.groups[table.columns[0].id],'Básicas');
  assert.equal(printableColumns(table,layout).length,7);
  assert.deepEqual(printableColumns(table,layout).map(c=>c.label),[
    'Año','Edad','Prima Anual','Protección Contratada','Prima Anual Acumulada',
    'Valor en Efectivo Proyectado','% Recuperación sobre Prima Básica'
  ]);
  assert.equal(table.rows.length,73);
  assert.deepEqual(table.rows.slice(0,3).map(r=>r.c2),['15096','15851','16643']);
  assert.deepEqual(table.rows.slice(0,3).map(r=>r.c6),['0','0','10787']);
  assert.equal(table.rows[72].c1,'99');
});

test('Los presets antiguos también mantienen Año como primera columna',()=>{
  const table=generateNative(snapshot,5,20);
  const saved={order:[table.columns[2].id,table.columns[3].id,table.columns[0].id]};
  assert.equal(printableColumns(table,saved)[0].label,'Año');
});
