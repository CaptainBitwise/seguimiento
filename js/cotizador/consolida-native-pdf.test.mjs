import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildProjectionPdf} from './projection-pdf.js';
import {formatProjectionCell} from './number-format.js';
import {normalizeSections} from './format-model.js';
import {nativeDocument} from './consolida-native-pdf.fixture.mjs';

function spyPdf() {
  const drawn=[],pages=[],images=[];
  const font={encodeText:s=>s,widthOfTextAtSize:(s,size)=>s.length*size*.5};
  const library={rgb:(...v)=>v,StandardFonts:{Helvetica:'normal',HelveticaBold:'bold',HelveticaBoldOblique:'italic'},
    PDFDocument:{create:async()=>({
      setTitle(){},setAuthor(){},embedFont:async()=>font,
      embedPng:async bytes=>({width:Buffer.from(bytes).readUInt32BE(16),height:Buffer.from(bytes).readUInt32BE(20)}),
      addPage(size){const at=pages.length,page={size,
        drawText:(text,options)=>drawn.push({at,text,...options}),drawImage:(_,options)=>images.push({at,...options}),
        drawLine(){},drawRectangle(){},drawCircle(){},drawSvgPath(){}};pages.push(page);return page;},
      getPages:()=>pages,save:async()=>new Uint8Array([37,80,68,70]),
    })}};
  return {drawn,pages,library,images};
}

// No network/server/browser: fetch reads exactly the requested checked-in asset.
async function withAssets(fn) {
  const previous=globalThis.fetch, requested=[];
  globalThis.fetch=async value=>{
    const name=String(value);
    assert.ok(name.startsWith('assets/nautilus/'),name);
    requested.push(name);
    const bytes=readFileSync(new URL(`../../${name}`,import.meta.url));
    return {ok:true,arrayBuffer:async()=>bytes};
  };
  try{return await fn(requested);}finally{globalThis.fetch=previous;}
}

test('Consolida PDF renders 12 calculated columns through an 8-column layout without changing cells',async()=>{
  const doc=nativeDocument();
  const columns=doc.projection.columns;
  const selected=[...columns.slice(0,6),...columns.slice(-2)];
  doc.layout={order:selected.map(c=>c.id).concat(columns.filter(c=>!selected.includes(c)).map(c=>c.id)),
    hidden:columns.filter(c=>!selected.includes(c)).map(c=>c.id)};
  const before=structuredClone(doc.projection);
  const spy=spyPdf();
  await withAssets(async requested=>{
    await buildProjectionPdf(doc,spy.library);
    assert.ok(requested.includes('assets/nautilus/consolida/producto14.png'));
    assert.ok(!requested.some(s=>/producto(?:1|7|13|17)\.png|beneficioasegurado(?!14\.)|mesgratis/.test(s)));
  });
  assert.equal(spy.pages.length,3);
  assert.equal(doc.projection.columns.length,13);
  assert.deepEqual(doc.projection,before);
  for(const [index,row] of doc.projection.rows.entries()){
    const at=1+Math.floor(index/26), y=614.648572-(index%26)*11.224285714;
    const cells=spy.drawn.filter(x=>x.at===at&&Math.abs(x.y-y)<.00001);
    assert.deepEqual(cells.map(x=>x.text),selected.map(c=>formatProjectionCell(c.label,row[c.id])));
  }
  const text=spy.drawn.map(x=>x.text).join(' ');
  assert.match(text,/Consolida/);
  // Nautilus las imprime sin costo en Consolida (cotización real del 30/12/2026, liberación 175).
  assert.match(text,/Seguridad en Vida\*/);assert.match(text,/Cláusula de Últimos Gastos\*/);assert.match(text,/La indemnización mostrada/);
  assert.doesNotMatch(text,/Trasciende|Capitaliza|Nautilus vr|aprobada por GNP/);
  assert.match(text,/Tasa de Interés\* 6.60% \/ Tasa de Inflación 3.50%/);
  assert.equal(spy.drawn.filter(x=>x.text==='TEST ADVISOR').length,3);
});

test('All available Consolida sections flow without blank pages or footer collisions',async()=>{
  const doc=nativeDocument({sections:normalizeSections('con',
    Object.fromEntries([16,19,41,43,47,54,55,46,29].map(id=>[id,true])),'proyeccion')});
  const spy=spyPdf();
  await withAssets(()=>buildProjectionPdf(doc,spy.library));
  assert.ok(spy.images.length>0);
  for(let at=0;at<spy.pages.length;at++){
    const body=spy.drawn.filter(x=>x.at===at&&x.y>90&&x.y<710);
    assert.ok(body.length>0,`page ${at+1} must not be blank`);
    assert.ok(body.every(x=>x.x>=45&&x.x<567),`page ${at+1} horizontal bounds`);
  }
  assert.deepEqual(spy.drawn.filter(x=>x.y>90&&x.y<100).map(({at,text,y})=>({at,text,y})),[],
    'body must not enter the footer margin');
  const text=spy.drawn.map(x=>x.text).join(' ');
  assert.match(text,/AMAFORE/);
  assert.doesNotMatch(text,/INEGI|57%|Beneficios fiscales/);
});

test('Consolida ficha without projection is valid and does not invent a projection',async()=>{
  const spy=spyPdf(),doc=nativeDocument({format:'ficha',sections:[53,18,20,33],projection:null});
  await withAssets(()=>buildProjectionPdf(doc,spy.library));
  assert.ok(spy.drawn.some(x=>x.text==='PROTECCIÓN CONTRATADA'));
  assert.ok(!spy.drawn.some(x=>x.text==='PROYECCIÓN'));
});

test('Consolida rejects empty, foreign and unresolved projection content before saving',async()=>{
  for(const mutate of [
    doc=>{doc.projection.rows=[];},
    doc=>{doc.projection.product='tra';},
    doc=>{doc.projection.rows[0][doc.projection.columns[0].id]='—';},
  ]){
    const doc=nativeDocument();mutate(doc);
    await assert.rejects(buildProjectionPdf(doc,spyPdf().library));
  }
});

const require=createRequire(import.meta.url);
let realLibrary;
for(const modulePath of ['pdf-lib',process.env.PDF_LIB_MODULE,
  process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Temp','opencode','pdfcheck','node_modules','pdf-lib'),
  process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Temp','opencode','pdfcmp','node_modules','pdf-lib')].filter(Boolean)){
  try{realLibrary=require(modulePath);break;}catch{}
}

function pageTexts(pdf,lib) {
  return pdf.getPages().map(page=>{
    const contents=page.node.Contents();
    assert.ok(contents,'page has content streams');
    const refs=contents instanceof lib.PDFArray?contents.asArray():[contents];
    const source=refs.map(ref=>Buffer.from(lib.decodePDFRawStream(pdf.context.lookup(ref,lib.PDFRawStream)).decode()).toString('latin1')).join('\n');
    assert.match(source,/\bBT\b/,'not an empty page stream');
    assert.match(source,/\bTj\b/,'text is actually serialized');
    assert.doesNotMatch(source,/NaN|undefined/,'operator arguments are serializable');
    return [...source.matchAll(/<([a-f\d]+)>\s*Tj/gi)].map(m=>Buffer.from(m[1],'hex').toString('latin1'));
  });
}

const art185=JSON.parse(readFileSync(new URL('./consolida-art185-series.json',import.meta.url),'utf8'));
const art151=JSON.parse(readFileSync(new URL('./consolida-pdf-series.json',import.meta.url),'utf8'));
const referenceCases=[
  ...art185.cases.map(c=>({...c,name:c.file,article:185})),
  ...art151.cases.map(c=>({...c,age:27,selection:c.plan===1?[1,8,2]:[1,8,2,7],article:151})),
];
for(const c of referenceCases){
  test(`Real PDF streams preserve all native reference cells: Art.${c.article} ${c.name}`,
    {skip:!realLibrary?'pdf-lib is not installed or retained in the local cache.':false},async()=>{
      const doc=nativeDocument({input:{edad:c.age,plan:c.plan,sa:c.sa,tc:c.tc,seleccion:c.selection,
        art151:c.article===151?100:0,art185:c.article===185?100:0}});
      const labels=c.article===185?art185.source.columns:[
        'Año','Edad','Prima Anual','Prima Total  Acumulada','Protección Total Garantizada',
        'Protección Total Proyectada','Monto Deducible al Art. 151 (PPR)','Recuperación Garantizada'];
      const selected=labels.map(label=>doc.projection.columns.find(col=>col.label===label));
      assert.ok(selected.every(Boolean));
      doc.layout={order:selected.map(col=>col.id),hidden:doc.projection.columns.filter(col=>!selected.includes(col)).map(col=>col.id)};
      const bytes=await withAssets(()=>buildProjectionPdf(doc,realLibrary));
      assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');
      const pdf=await realLibrary.PDFDocument.load(bytes);
      assert.equal(pdf.getPageCount(),3);
      const text=pageTexts(pdf,realLibrary);
      assert.ok(text[0].some(t=>t.includes('Consolida')));
      for(const [index,row] of c.rows.entries()){
        const page=1+Math.floor(index/26),strings=row.map((value,j)=>formatProjectionCell(labels[j],value));
        const all=text[page];
        assert.ok(all.join('\0').includes(strings.join('\0')),`native row ${index+1} is printed intact`);
      }
      for(const [index,page] of text.entries()){
        assert.ok(page.includes(`Página ${index+1}/3`));
        assert.ok(page.includes('TEST ADVISOR'));
        assert.ok(!page.some(s=>s.includes('Nautilus vr')));
      }
      if(process.env.CONSOLIDA_PDF_OUTPUT && c.article===185&&c.plan===4)
        writeFileSync(process.env.CONSOLIDA_PDF_OUTPUT,bytes);
    });
}

test('Real PDF parser detects a genuinely blank control page',
  {skip:!realLibrary?'pdf-lib is unavailable.':false},async()=>{
    const pdf=await realLibrary.PDFDocument.create();pdf.addPage([612,792]);
    const loaded=await realLibrary.PDFDocument.load(await pdf.save());
    assert.throws(()=>pageTexts(loaded,realLibrary),/content streams|empty page stream/);
  });

test('Real PDF serializes every available native section with original assets',
  {skip:!realLibrary?'pdf-lib is unavailable.':false},async()=>{
    const doc=nativeDocument({sections:normalizeSections('con',
      Object.fromEntries([16,19,41,43,47,54,55,46,29].map(id=>[id,true])),'proyeccion')});
    const bytes=await withAssets(()=>buildProjectionPdf(doc,realLibrary));
    const pdf=await realLibrary.PDFDocument.load(bytes);
    const pages=pageTexts(pdf,realLibrary);
    assert.ok(pages.length>=3);
    assert.ok(pdf.getPages().every(page=>page.getWidth()===612&&page.getHeight()===792));
    const text=pages.flat().join(' ');
    assert.match(text,/AMAFORE/);
    assert.match(text,/GNP requerirá al solicitante/);
    assert.doesNotMatch(text,/INEGI|Nautilus vr/);
  });

test('Real PDF preserves computed nonzero savings and recovery for Regular 4 and VPL 2',
  {skip:!realLibrary?'pdf-lib is unavailable.':false},async()=>{
    for(const [plan,esquemaPago] of [[1,4],[4,2]]){
      const doc=nativeDocument({input:{plan,esquemaPago,ahorrosAdicionales:{1:1000,40:2500}}});
      const labels=['Año','Edad','Prima Anual','Prima Total  Acumulada','Ahorro Adicional',
        'Recuperación Garantizada','Recuperación Proyectada','Ahorro Adicional Proyectado'];
      const selected=labels.map(label=>doc.projection.columns.find(c=>c.label===label));
      assert.ok(selected.every(Boolean));
      doc.layout={order:selected.map(c=>c.id),hidden:doc.projection.columns.filter(c=>!selected.includes(c)).map(c=>c.id)};
      const before=structuredClone(doc.projection);
      const bytes=await withAssets(()=>buildProjectionPdf(doc,realLibrary));
      const pdf=await realLibrary.PDFDocument.load(bytes),text=pageTexts(pdf,realLibrary);
      for(const [index,row] of doc.projection.rows.entries()){
        const strings=selected.map(c=>formatProjectionCell(c.label,row[c.id]));
        assert.ok(text[1+Math.floor(index/26)].join('\0').includes(strings.join('\0')),`plan ${plan}, row ${index+1}`);
      }
      assert.deepEqual(doc.projection,before,'PDF must not mutate or recalculate the engine output');
    }
  });
