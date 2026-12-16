import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote, MIN_SUM_INSURED} from './engine.js';
import {generateNative} from './projection-engine.js';
import {validateDocument, defaultLayout, moveLayoutColumn, printableColumns} from './projection-model.js';

const baseTra={product:'tra',edad:27,genero:1,plan:4,plazo:24,sa:400000,seleccion:[5,8,2,7]};

test('SA mínima del producto validada aun si únicamente cotiza fallecimiento',()=>{
  assert.deepEqual(MIN_SUM_INSURED,{cap:10000,tra:400000,con:400000,dot:400000});
  for(const [product,min,extra] of [['cap',10000,{ahorro:20000}],['tra',400000,{}]]){
    const base={product,edad:30,genero:1,plan:4,plazo:24,sa:min,seleccion:[5],...extra};
    assert.equal(quote(base).ok,true);
    const below=quote({...base,sa:min-1});
    assert.equal(below.ok,false);
    assert.equal(below.errors[0]?.field,'sa');
    assert.match(below.errors[0].message,new RegExp(min.toLocaleString('es-MX')));
  }
});

test('Validar documento no depende de marca manual pero sí de cotización y proyección válidas',()=>{
  const snapshot={input:baseTra,result:quote(baseTra)};
  const projection={...generateNative(snapshot,5,73),product:'tra'};
  assert.equal(validateDocument({snapshot,client:'Cliente prueba',projection,format:'proyeccion',sections:[44]}),true);
  // Decisión 2026-12-11: el nombre es opcional; el documento dice «Apreciable».
  assert.equal(validateDocument({snapshot,client:'',projection,format:'proyeccion',sections:[44]}),true);
  assert.throws(()=>validateDocument({snapshot,client:'Cliente prueba',projection:{columns:[],rows:[],product:'tra'},format:'proyeccion',sections:[44]}),/Genera o importa/);
});

test('Arrastre horizontal puede mover al final, entre grupos y mantiene Año primero',()=>{
  const columns=[{id:'c0',label:'Año'},{id:'c1',label:'Edad'},{id:'c2',label:'Prima Anual'},{id:'c3',label:'Valor en Efectivo'}];
  const layout=defaultLayout(columns,'all','tra');
  const right=moveLayoutColumn(columns,layout,'c1','c3',{after:true});
  assert.deepEqual(right.order,['c0','c2','c3','c1']);
  const cross=moveLayoutColumn(columns,right,'c1','c3',{groupTarget:true});
  assert.equal(cross.groups.c1,cross.groups.c3);
  assert.deepEqual(cross.order,['c0','c2','c1','c3']);
  const fixed=moveLayoutColumn(columns,cross,'c0','c3',{after:true});
  assert.deepEqual(fixed.order,cross.order);
  assert.equal(printableColumns({columns},fixed)[0].label,'Año');
});

test('Panel omite control manual de anualidades y verificación manual',()=>{
  const view=readFileSync(new URL('./projections.js',import.meta.url),'utf8');
  assert.doesNotMatch(view,/name="cp-years"/);
  assert.doesNotMatch(view,/name="cp-confirmed"/);
  assert.doesNotMatch(view,/Por defecto se proyecta hasta la edad límite/);
  assert.match(view,/cz-sort-rail/);
  assert.match(view,/cz-scenario-popover/);
});
