import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildPlaceholders, buildFormatBlocks, normalizeSections} from './format-model.js';
import {CON_FORMAT_SOURCES, CON_NATIVE_BLOCKS, CON_NATIVE_HELPER_SOURCE, CON_NATIVE_RATE_SOURCE} from './con-native-format.js';
import {nativeDocument} from './consolida-native-pdf.fixture.mjs';

test('Consolida resolves its native locked sections without product-7 wording', () => {
  const document=nativeDocument();
  const sections=buildFormatBlocks(document);
  assert.deepEqual(sections.map(s=>s.id),[53,18,20,33,44]);
  const text=JSON.stringify(sections);
  assert.match(text,/garantizar el mejor retiro/);
  assert.match(text,/Con Consolida/);
  assert.match(text,/10 años/);
  assert.match(text,/Edad 65/);
  assert.match(text,/"value":"II"/);
  assert.doesNotMatch(text,/\|[\w-]+\||Trasciende|Capitaliza|asegurar el logro de tus objetivos/);
});

test('Consolida displays payment terms from its own catalog for all five plans', () => {
  for (const [plan,term] of [[1,40],[3,5],[4,10],[5,15],[6,20]]) {
    const placeholders=buildPlaceholders(nativeDocument({input:{plan}}));
    assert.equal(placeholders['|PLAZO_REAL_SIN_PREFIJO|'],`${term} años`);
    assert.equal(placeholders['|PRODUCTO|'],'Consolida');
  }
});

test('Consolida rates use the captured scenario, not the internal default Bajo', () => {
  const doc=nativeDocument();
  const placeholders=buildPlaceholders(doc);
  assert.equal(placeholders['|INFLACION|'],'3.50');
  assert.equal(placeholders['|TasaInteres|'],'6.60');
  const stale=nativeDocument({input:{inflacion:4,tasaReal:2,tasaNominal:null},
    scenario:{type:'predefinido',scenarioId:1,inflation:0,real:1,nominal:1}});
  const blocks=buildFormatBlocks(stale).find(s=>s.id===44).blocks;
  assert.ok(!blocks.some(b=>b.kind==='line'&&b.text.startsWith('Tasa')));
  assert.equal(buildPlaceholders(stale)['|INFLACION|'],'4.00');
  const custom={...stale,scenario:{type:'personalizado',inflation:4,real:2,nominal:6.08}};
  assert.equal(buildPlaceholders(custom)['|TasaInteres|'],'6.08');
});

test('Nominal rate provenance distinguishes predefined catalog 6.6 from the personalized full combination', () => {
  const predefined=nativeDocument();
  assert.equal(predefined.snapshot.input.tasaNominal,6.6);
  assert.equal(predefined.scenario.nominal,6.6);
  const full=((1+3/100)*(1+3.5/100)-1)*100;
  const personalized=nativeDocument({input:{tasaNominal:full},
    scenario:{type:'personalizado',inflation:3.5,real:3,nominal:full}});
  assert.equal(personalized.snapshot.input.tasaNominal,full);
  assert.notEqual(personalized.snapshot.input.tasaNominal,6.6);
  assert.ok(Math.abs(full-6.605)<1e-12);
  assert.equal(buildPlaceholders(personalized)['|TasaInteres|'],full.toFixed(2));
  assert.equal(buildPlaceholders(predefined)['|TasaInteres|'],'6.60');
  const staleScenario={...predefined,scenario:{...predefined.scenario,nominal:6.605}};
  assert.equal(buildPlaceholders(staleScenario)['|TasaInteres|'],'6.60','snapshot nominal wins');
  const missing={...personalized,snapshot:{...personalized.snapshot,
    input:{...personalized.snapshot.input,tasaNominal:null}},scenario:{type:'personalizado',inflation:3.5,real:3}};
  assert.equal(buildPlaceholders(missing)['|CON_RATE_AVAILABLE|'],'none','never infer a personalized rate from the catalog');
});

test('Missing native tax/benefit content is omitted, not replaced with another product', () => {
  const doc=nativeDocument({sections:normalizeSections('con',
    Object.fromEntries([16,19,41,43,47,54,55,46,29].map(id=>[id,true])),'proyeccion')});
  const sections=buildFormatBlocks(doc);
  for(const id of [54,55,29])assert.ok(!sections.some(s=>s.id===id),`section ${id}`);
  const text=JSON.stringify(sections);
  assert.match(text,/El 62% de los mexicanos no ahorra para su retiro/);
  assert.match(text,/AMAFORE/);
  assert.doesNotMatch(text,/INEGI|product[o]7|beneficioasegurado7|57%/);
  assert.deepEqual(CON_NATIVE_BLOCKS[54],[]);
  // 46 lleva el título; su arte es beneficioasegurado14.png, el de Consolida.
  assert.deepEqual(sections.find(s=>s.id===46).blocks,[{kind:'title',text:'Beneficios de estar asegurado'}]);
});

test('Retirement distribution only renders complete, explicitly calculated amounts', () => {
  const doc=nativeDocument({sections:[55,44],consolidaFormat:{
    primaRetiro:30000,art93:{porcentaje:20,monto:6000},
    art151:{porcentaje:30,monto:9000},art185:{porcentaje:50,monto:15000}}});
  const section=buildFormatBlocks(doc).find(s=>s.id===55);
  assert.ok(section);
  assert.deepEqual(section.blocks.find(b=>b.kind==='table').rows.map(r=>r.cells),
    [['Art 93 (No deducible)','20.00%','$6,000'],
      ['Art 151 fracc. V LISR','30.00%','$9,000'],['Art 185 LISR','50.00%','$15,000']]);
  assert.throws(()=>buildFormatBlocks({...doc,consolidaFormat:{primaRetiro:30000}}),/incompleta/);
  assert.throws(()=>buildFormatBlocks({...doc,consolidaFormat:{...doc.consolidaFormat,
    art185:{porcentaje:50,monto:16000}}}),/no coincide/);
});

const nativeDir=process.env.NAUTILUS_FORMAT_DIR || (process.env.LOCALAPPDATA &&
  join(process.env.LOCALAPPDATA,'Temp','opencode','nautilus-audit','consolida-formatos'));
test('Native f1 source identity matches every retained HTML SHA-256',
  {skip:!nativeDir || !existsSync(nativeDir) ? 'Retained native HTML is not available on this host.' : false},()=>{
    for(const [name,hash] of Object.entries(CON_FORMAT_SOURCES))
      assert.equal(createHash('sha256').update(readFileSync(join(nativeDir,name))).digest('hex'),hash,name);
    assert.equal(createHash('sha256').update(readFileSync(new URL('../../assets/nautilus/consolida/producto14.png',import.meta.url))).digest('hex'),
      'efe3d5d450b5453315a1417c46c82a143993369628ff01681ce1577b09279577');
    const helper=join(nativeDir,'..','..','nautilus_src',CON_NATIVE_HELPER_SOURCE.file);
    if(existsSync(helper))
      assert.equal(createHash('sha256').update(readFileSync(helper)).digest('hex'),CON_NATIVE_HELPER_SOURCE.sha256);
    const rateSource=join(nativeDir,'..','qml-inflated',CON_NATIVE_RATE_SOURCE.file);
    if(existsSync(rateSource))
      assert.equal(createHash('sha256').update(readFileSync(rateSource)).digest('hex'),CON_NATIVE_RATE_SOURCE.sha256);
  });
