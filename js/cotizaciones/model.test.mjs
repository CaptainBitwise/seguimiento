import test from 'node:test';
import assert from 'node:assert/strict';
import {blankQuote,validateQuote,parseImport,parseTable,normalizePreference,escapeHtml} from './model.js';
import {buildQuotePdf} from './pdf.js';
const valid=()=>({...blankQuote(),client:'Persona de prueba',plan:'Plan del original',currency:'MXN',quoteDate:'2026-11-02',premium:'1,234.50',source:'Original de prueba',confirmed:true});
test('Importación preserva importes textuales sin inventar resultados',()=>{const q=valid();q.columns=[{id:'c0',label:'Año'},{id:'c1',label:'Aportación'}];q.rows=[{c0:'1',c1:'0.00'}];const got=parseImport(JSON.stringify(q));assert.equal(got.premium,'1,234.50');assert.equal(got.rows[0].c1,'0.00');assert.equal(got.insuredSum,'');assert.equal(got.capitaliza.strategy,'');});
test('JSON inválido, versión no compatible, producto desconocido y límites se rechazan',()=>{assert.throws(()=>parseImport('{'));assert.throws(()=>validateQuote({...valid(),version:2}));assert.throws(()=>validateQuote({...valid(),product:'desconocido'}));assert.throws(()=>validateQuote({...valid(),rows:Array(201).fill({})}));assert.throws(()=>validateQuote({...valid(),columns:[{id:'__proto__',label:'x'}]}));assert.throws(()=>validateQuote({...valid(),columns:[{id:'c0',label:'x'},{id:'c0',label:'y'}]}));});
test('Datos obligatorios y cotejo requeridos antes del PDF',()=>{assert.throws(()=>validateQuote({...valid(),confirmed:false},{document:true}));assert.throws(()=>validateQuote({...valid(),source:''},{document:true}));assert.throws(()=>validateQuote({...valid(),quoteDate:'2026-02-30'}));assert.throws(()=>validateQuote({...valid(),premium:'',insuredSum:''},{document:true}));});
test('TSV conserva columnas originales y rechaza filas incompletas',()=>{const t=parseTable('Año\tValor\n1\t1,200.15\n2\t0');assert.equal(t.rows[0].c1,'1,200.15');assert.equal(t.rows[1].c1,'0');assert.throws(()=>parseTable('Año\tValor\n1'));});
test('Preferencias eliminan identificadores ajenos y duplicados sin alterar fuente',()=>{const columns=[{id:'c0',label:'Año'},{id:'c1',label:'Valor'}];assert.deepEqual(normalizePreference(columns,{order:['c1','otro','c1'],hidden:['c0','otro']}),{order:['c1','c0'],hidden:['c0']});assert.equal(columns[0].id,'c0');});
test('Texto importado se escapa para HTML',()=>assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'));
function fakePdf(){const drawn=[],pages=[];const font={encodeText:s=>s,widthOfTextAtSize:(s,n)=>s.length*n*.5};return {drawn,library:{rgb:()=>0,StandardFonts:{Helvetica:'plain',HelveticaBold:'bold'},PDFDocument:{create:async()=>({embedFont:async()=>font,setTitle(){},setAuthor(){},setSubject(){},addPage(){const p={drawText:t=>drawn.push(t),drawRectangle(){},drawLine(){}};pages.push(p);return p;},getPages:()=>pages,save:async()=>new Uint8Array([37,80,68,70])})}}};}
test('Capitaliza conserva 11/11/11 como solicitud sin sustituir tasas ni cifras originales',async()=>{
 const q=valid();q.capitaliza.strategy='Original: 5.09%';q.rows=[{c0:'123.45'}];q.columns=[{id:'c0',label:'Saldo original'}];
 const expected={nominal5Years:11,nominal10Years:11,weightedDistribution:11,status:'requested'};
 assert.deepEqual(q.capitalizaConfiguration,expected);
 const old={...q};delete old.capitalizaConfiguration;
 for(const product of ['Capitaliza','Capitaliza PPR']){
  const restored=parseImport(JSON.stringify({...old,product}));
  assert.deepEqual(restored.capitalizaConfiguration,expected);
  assert.deepEqual(parseImport(JSON.stringify(restored)),restored);
  assert.equal(restored.capitaliza.strategy,'Original: 5.09%');assert.equal(restored.rows[0].c0,'123.45');
  const pdf=fakePdf();await buildQuotePdf(restored,{},'completo',pdf.library);
  assert.equal(pdf.drawn.filter(t=>t==='11%').length,3);
  assert.ok(pdf.drawn.includes('Original: 5.09%'));assert.match(pdf.drawn.join(' '),/pendiente de aplicar y verificar/);
 }
 assert.throws(()=>validateQuote({...q,capitalizaConfiguration:{...expected,status:'verified'}}));
 assert.throws(()=>validateQuote({...q,capitalizaConfiguration:{...expected,nominal5Years:12}}));
});
test('Documento completo conserva todas las columnas y notas, ficha no suprime condiciones',async()=>{const q=valid();q.notes='CONDICION_ESENCIAL';q.columns=Array.from({length:7},(_,i)=>({id:'c'+i,label:'COLUMNA_'+i}));q.rows=[Object.fromEntries(q.columns.map((c,i)=>[c.id,'VALOR_'+i]))];const pdf=fakePdf();await buildQuotePdf(q,{full_name:'AGENTE_ACTUAL',cua:'CUA123'},'completo',pdf.library);for(let i=0;i<7;i++)assert.ok(pdf.drawn.includes('VALOR_'+i));assert.ok(pdf.drawn.includes('AGENTE_ACTUAL'));assert.ok(pdf.drawn.includes('CONDICION_ESENCIAL'));const ficha=fakePdf();await buildQuotePdf(q,{},'ficha',ficha.library);assert.ok(ficha.drawn.includes('CONDICION_ESENCIAL'));assert.ok(!ficha.drawn.includes('VALOR_1'));});
