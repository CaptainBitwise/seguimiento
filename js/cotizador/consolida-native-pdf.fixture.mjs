import assert from 'node:assert/strict';
import {quote} from './engine.js';
import {generateNative} from './projection-engine.js';
import {normalizeSections} from './format-model.js';

export function nativeDocument(overrides={}) {
  const input = {product:'con',edad:25,genero:1,habito:'no_fumador',plan:4,plazo:22,
    sa:1000000,tc:2,seleccion:[1,8,2,7],inflacion:3.5,tasaReal:3,tasaNominal:6.6,
    art93:0,art151:0,art185:100,...overrides.input};
  const snapshot = {input,result:quote(input)};
  assert.equal(snapshot.result.ok,true,JSON.stringify(snapshot.result.errors));
  return {snapshot,client:'PDF NATIVE TEST',format:'proyeccion',
    sections:normalizeSections('con',{},'proyeccion'),
    projection:{...generateNative(snapshot,input.inflacion,65-input.edad),product:'con'},
    profile:{full_name:'TEST ADVISOR',phone:'2294502492',email:'test@example.invalid'},
    issuedAt:'2026-11-20T18:00:00Z',
    scenario:{type:'predefinido',scenarioId:3,inflation:3.5,real:3,
      nominal:input.tasaNominal,esquemaId:2},
    ...Object.fromEntries(Object.entries(overrides).filter(([key])=>key!=='input'))};
}
