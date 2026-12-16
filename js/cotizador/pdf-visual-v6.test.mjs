import test from 'node:test';
import assert from 'node:assert/strict';
import {quote} from './engine.js';
import {buildProjectionPdf as buildV6} from './projection-pdf.js';

export function spyLibrary() {
  const texts=[], lines=[], paths=[], rects=[], pages=[];
  const font={encodeText:s=>s, widthOfTextAtSize:(s,n)=>s.length*n*.49};
  const library={rgb:(...c)=>c,StandardFonts:{Helvetica:'regular',HelveticaBold:'bold',HelveticaBoldOblique:'italic'},
    PDFDocument:{create:async()=>({embedFont:async()=>font,setTitle(){},setAuthor(){},
      addPage(size){const at=pages.length, page={size,
        drawText:(t,o)=>texts.push({at,text:t,...o}),
        drawRectangle:o=>rects.push({at,...o}),
        drawLine:o=>lines.push({at,...o}),
        drawSvgPath:(path,o)=>paths.push({at,path,...o}),
        drawCircle(){},drawImage(){}};pages.push(page);return page},
      getPages:()=>pages,save:async()=>new Uint8Array([37,80,68,70])})}};
  return {library,texts,lines,paths,rects,pages};
}
export function sampleDocument() {
  const input={product:'tra',edad:27,genero:1,plan:4,plazo:24,sa:400000,ahorro:null,seleccion:[5,8,2,3]};
  const columns=[{id:'c0',label:'Año'},{id:'c1',label:'Edad'},
    {id:'c2',label:'Prima Anual'},{id:'c3',label:'Protección Contratada'}];
  const rows=Array.from({length:73},(_,i)=>({c0:String(i+1),c1:String(i+27),c2:i<10?'15096':'0',c3:'400000'}));
  return {snapshot:{input,result:quote(input)},client:'CLIENTE DE PRUEBA',format:'proyeccion',
    issuedAt:'2026-11-13T14:00:00-06:00',confirmed:true,
    sections:[53,16,18,19,20,33,41,44],profile:{full_name:'ASESOR DE PRUEBA'},
    projection:{product:'tra',columns,rows}};
}

test('V6 dibuja el borde tenue y sin hueco hasta la curva del logo',async()=>{
  const spy=spyLibrary();await buildV6(sampleDocument(),spy.library);
  assert.equal(spy.pages.length,4);
  for(const i of [0,1,2,3]) {
    const top=spy.lines.find(x=>x.at===i&&x.start.y>700);
    assert.ok(top,`regla superior de la página ${i+1}`);
    assert.ok(Math.abs(top.start.y-713.2)<.01);
    assert.ok(Math.abs(top.end.x-410.801538)<.001);
    assert.equal(top.opacity,.62);
  }
  const border=spy.paths.find(x=>x.at===0&&x.path.startsWith('M 14 0'));
  assert.ok(border,'marco original redondeado');
  assert.match(border.path,/0 624/,'la base no se mueve al elevar el borde superior');
  const paper=spy.rects.find(x=>x.at===0&&Math.abs(x.x-431.469)<.001);
  assert.ok(paper);
  assert.equal(paper.y+paper.height,692.064);
  assert.ok(702.364286-(paper.y+paper.height)>10,'zona separada de la base del logo');
});

test('V6 conserva textos, cifras, columnas y filas de las proyecciones',async()=>{
  const spy=spyLibrary();await buildV6(sampleDocument(),spy.library);
  assert.ok(spy.texts.some(x=>x.text.includes('CLIENTE DE PRUEBA')));
  assert.equal(spy.texts.filter(x=>x.text==='PROTECCIÓN CONTRATADA').length,1);
  assert.equal(spy.texts.filter(x=>x.text==='Año').length,3);
  assert.ok(spy.texts.filter(x=>x.text==='73').length>=1);
  assert.equal(spy.texts.filter(x=>x.text==='400000').length,0,'cantidades monetarias conservan el formateo');
});
