import test from 'node:test';
import assert from 'node:assert/strict';
import {applicantPaneHtml} from './quote-ui.js';
import {readFileSync} from 'node:fs';
import {quote, cuota, ageBounds, habitIdOf} from './engine.js';
import {generateNative} from './projection-engine.js';
import {validateDocument} from './projection-model.js';
import {SCOPE, CUOTAS} from './data.js';
import {SCOPE_FUMADOR, CUOTAS_FUMADOR} from './data-fumador.js';
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const example=product=>({product, genero:1, habito:'fumador', edad:30, plan:4, plazo:24, sa:product==='cap'?10000:400000, ahorro:product==='cap'?20000:null});

// Identificadores verificados en Nautilus_CPL.mdb (tabla Habito y js.habito).
test('Los identificadores de hábito de Nautilus son 1 = Fumador y 2 = No Fumador',()=>{
  assert.equal(SCOPE.IdHabito,2);
  assert.equal(SCOPE_FUMADOR.IdHabito,1);
  assert.equal(habitIdOf('fumador'),1);
  assert.equal(habitIdOf('no_fumador'),2);
  assert.equal(habitIdOf('otro'),null);
});

// Los buckets nuevos existen y sólo difieren en CuotaBase, no en la rejilla.
test('data-fumador.js conserva la rejilla de data.js y cambia sólo las cuotas',()=>{
  for(const pkey of ['cap','tra']){
    for(const kind of Object.keys(CUOTAS[pkey])){
      const a=CUOTAS[pkey][kind], b=CUOTAS_FUMADOR[pkey][kind];
      assert.deepEqual(b.keys,a.keys,`${pkey}.${kind}: la rejilla de Fumador no coincide con la de No fumador`);
      assert.equal(b.vals.length,b.keys.length);
      if(b.keys.length) assert.ok(b.vals.some((v,i)=>v!==a.vals[i]),`${pkey}.${kind}: Fumador reutiliza cuotas de No fumador`);
    }
  }
});

for(const product of ['cap','tra']){
  test(`${product}: Fumador cotiza con sus propias cuotas y con alcance IdHabito=1`,()=>{
    const r=quote(example(product));
    assert.equal(r.ok,true);
    assert.deepEqual(r.errors,[]);
    assert.equal(r.scope.IdHabito,1);
    assert.equal(r.scope.habito,'Fumador');
    assert.ok(r.rows.length>0);
    assert.ok(Number.isInteger(r.totalAnual) && r.totalAnual>0);
    assert.deepEqual(r.coverages.filter(c=>c.seleccionada&&c.prima===null),[]);
  });

  test(`${product}: Fumador y No fumador no comparten primas`,()=>{
    const {habito,...base}=example(product);
    const fumador=quote(example(product));
    const noFumador=quote({...base,habito:'no_fumador'});
    assert.equal(noFumador.ok,true);
    assert.equal(noFumador.scope.IdHabito,2);
    assert.notEqual(fumador.totalAnual,noFumador.totalAnual);
    // Ninguna prima de Fumador puede salir del bucket de No fumador.
    const conCuotaPropia=fumador.rows.filter(f=>{
      const n=noFumador.rows.find(x=>x.id===f.id);
      return n && n.prima!==f.prima;
    });
    assert.ok(conCuotaPropia.length>0,'Fumador calculó exactamente las mismas primas que No fumador');
  });

  test(`${product}: los datos históricos sin hábito siguen siendo No fumador`,()=>{
    const {habito,...old}=example(product);
    const legacy=quote(old);
    const explicit=quote({...old,habito:'no_fumador'});
    assert.deepEqual(explicit,legacy);
    assert.equal(legacy.ok,true);
    assert.equal(legacy.scope.IdHabito,2);
  });
}

test('Un hábito desconocido no cae automáticamente en No fumador',()=>{
  const result=quote({...example('tra'),habito:'otro'});
  assert.equal(result.ok,false);
  assert.equal(result.errors[0]?.field,'habito');
  assert.equal(result.scope,null);
});

test('Las cuotas por hábito se consultan por separado y el valor por omisión es No fumador',()=>{
  assert.notEqual(cuota('cap',5,30,4,1,24,1),cuota('cap',5,30,4,1,24,2));
  assert.notEqual(cuota('tra',5,30,4,1,24,1),cuota('tra',5,30,4,1,24,2));
  assert.equal(cuota('cap',5,30,4,1,24),cuota('cap',5,30,4,1,24,2));
  // Rejillas idénticas: los límites de edad son los mismos en ambos hábitos.
  assert.deepEqual(ageBounds('cap',4,24,1,1),ageBounds('cap',4,24,1,2));
  assert.deepEqual(ageBounds('tra',4,24,1,1),ageBounds('tra',4,24,1,2));
});

test('La proyección de Fumador se genera con sus propias series VEP',()=>{
  const input=example('tra');
  const result=quote(input);
  const generada=generateNative({input,result},0,10);
  assert.ok(generada.columns.some(c=>c.label==='Valor en Efectivo Proyectado'));
  const noFumador=generateNative({input:{...input,habito:'no_fumador'},result:quote({...input,habito:'no_fumador'})},0,10);
  assert.notEqual(JSON.stringify(generada.rows),JSON.stringify(noFumador.rows));
});

test('La proyección y el formato rechazan un hábito desconocido',()=>{
  const input=example('tra');
  const result=quote(input);
  assert.throws(()=>generateNative({input:{...input,habito:'otro'},result},0,10),/Hábito no reconocido/);
  assert.throws(()=>validateDocument({snapshot:{input:{...input,habito:'otro'},result},client:'Persona prueba',format:'ficha',sections:[20,33]}),/Hábito no reconocido/);
});

test('El formato de Fumador se prepara con la cotización válida',()=>{
  const input=example('tra');
  const result=quote(input);
  assert.equal(validateDocument({snapshot:{input,result},client:'Persona prueba',format:'ficha',sections:[20,33]}),true);
});

test('El formulario expone ambas opciones, aviso visible y captura hábito explícito',()=>{
  const code=read('./view.js'),css=read('./styles.css');
  const pane=applicantPaneHtml({habito:'fumador'});
  assert.match(code,/applicantPaneHtml\(form\)/);
  assert.match(pane,/name="habito" type="radio" value="no_fumador" >/);
  assert.match(pane,/name="habito" type="radio" value="fumador" checked>/);
  assert.match(code,/habito: form\.habito/);
  assert.match(code,/form\.habito === 'fumador'/);
  assert.match(css,/cz-habit-warning/);
  // Sin bloqueos de tarifas pendientes.
  assert.doesNotMatch(code,/todavía no está integradas|cálculo pendiente|Pendiente de tarifas/);
});

test('El service worker precachéa los archivos de Fumador',()=>{
  const sw=read('../../sw.js');
  assert.match(sw,/'\.\/js\/cotizador\/data-fumador\.js'/);
  assert.match(sw,/'\.\/js\/cotizador\/trasciende-vg-factors-fumador\.js'/);
});
