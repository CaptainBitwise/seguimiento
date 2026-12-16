import test from 'node:test';
import assert from 'node:assert/strict';
import {quote} from './engine.js';
import {generateNative} from './projection-engine.js';
import {validateDocument,validateConsolidaProjection,defaultLayout} from './projection-model.js';

const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan:4,plazo:22,
  sa:1000000,tc:2,seleccion:[1,8,2,7],inflacion:3.5,tasaReal:3,
  art93:0,art151:0,art185:100,ahorrosAdicionales:{1:1000,20:2500}};
const snapshot={input,result:quote(input)};
const native=()=>({...generateNative(snapshot,3.5,40),product:'con'});
const doc=()=>({snapshot,client:'Solicitante',projection:native(),format:'proyeccion',sections:[20,33,44]});

test('Consolida PDF accepts complete current calculations including additional savings',()=>{
  const document=doc();
  document.layout=defaultLayout(document.projection.columns,'consolida','con');
  assert.ok(document.layout.hidden.length>0,'Hiding columns does not delete calculations');
  assert.equal(validateDocument(document),true);
});

test('Consolida PDF refuses pending, changed, stale, partial or missing columns even if hidden',()=>{
  const examples=[
    table=>{table.rows[1].c10='—';},
    table=>{table.rows[1].c10='NaN';},
    table=>{table.rows[1].c10=String(Number(table.rows[1].c10)+1);},
    table=>{table.rows.pop();},
    table=>{table.columns=table.columns.filter(c=>c.id!=='c10');},
    table=>{table.columns.push({...table.columns[0]});},
  ];
  for(const change of examples){
    const document=doc();change(document.projection);
    assert.throws(()=>validateDocument(document),/Consolida|Recalcula|columnas/);
  }
  const changed={...snapshot,input:{...input,ahorrosAdicionales:{1:9000}}};
  assert.throws(()=>validateConsolidaProjection(changed,native()),/desactualizada/);
});

test('Consolida premium sheet does not require projection unless section 44 is included',()=>{
  const document={snapshot,client:'Solicitante',format:'ficha',sections:[20,33]};
  assert.equal(validateDocument(document),true);
  assert.throws(()=>validateDocument({...document,sections:[20,33,44]}),/proyección completa/);
});

// El nombre del solicitante es opcional en Consolida: sin nombre el documento
// se genera y la sección «Apreciable:» colapsa por sí sola.
test('Consolida genera el documento sin nombre del solicitante',()=>{
  const document={...doc(),client:''};
  document.layout=defaultLayout(document.projection.columns,'consolida','con');
  assert.equal(validateDocument(document),true);
  assert.equal(validateDocument({...document,format:'ficha',projection:null,sections:[20,33]}),true);
});
