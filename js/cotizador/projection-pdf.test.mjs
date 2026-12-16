import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProjectionPdf, NAUTILUS_HOMOLOGADO} from './projection-pdf.js';
import {PRINT_COLUMN_NOTICE} from './projection-model.js';
import {quote} from './engine.js';

function fakePdf() {
  const drawn = [], pages = [];
  const font = {encodeText: s => s, widthOfTextAtSize: (s, n) => s.length * n * .5};
  const library = {rgb: () => 0, StandardFonts: {Helvetica: 'regular', HelveticaBold: 'bold'},
    PDFDocument: {create: async () => ({
      embedFont: async () => font, setTitle() {}, setAuthor() {},
      addPage(size) { const page = {size, drawText: (text, options) => drawn.push({text, page:pages.indexOf(page), ...options}), drawRectangle() {}, drawLine() {}, drawCircle() {}}; pages.push(page); return page; },
      getPages: () => pages, save: async () => new Uint8Array([37, 80, 68, 70]),
    })}};
  return {drawn, library, pages};
}

test('El estudio de 59 años usa carta, 26 filas por hoja y el asesor en cada pie', async () => {
  const input = {product:'tra',edad:41,genero:1,plan:4,plazo:24,sa:400000,ahorro:null,seleccion:[5,8,2,3]};
  const {drawn,library,pages} = fakePdf();
  const columns = [{id:'c0',label:'Año'},{id:'c1',label:'Edad'},{id:'c2',label:'Prima Anual'},
    {id:'c3',label:'Protección Contratada'},{id:'c4',label:'Prima Anual Acumulada'},
    {id:'c5',label:'Valor en Efectivo Proyectado'},{id:'c6',label:'% Recuperación sobre Prima Básica'}];
  await buildProjectionPdf({snapshot:{input,result:quote(input)},client:'Solicitante',format:'proyeccion',
    confirmed:true,sections:[16,18,19,20,33,41,44],profile:{full_name:'Asesor de prueba',phone:'2294502492',email:'asesor@example.com'},
    projection:{product:'tra',columns,rows:Array.from({length:59},(_,i)=>Object.fromEntries(columns.map((c,n)=>[c.id,n===0?`Y${i+1}`:n===1?String(41+i):'$0'])))},
  },library);
  assert.equal(pages.length,4);
  assert.ok(pages.every(p=>p.size[0]===612&&p.size[1]===792));
  const yearAt = n => drawn.find(x=>x.text===`Y${n}`).page;
  assert.equal(yearAt(1),1); assert.equal(yearAt(26),1); assert.equal(yearAt(27),2);
  assert.equal(yearAt(52),2); assert.equal(yearAt(53),3); assert.equal(yearAt(59),3);
  const firstRow=drawn.find(x=>x.text==='Y1'), secondRow=drawn.find(x=>x.text==='Y2');
  assert.ok(Math.abs(firstRow.y-614.648572)<.000001);
  assert.ok(Math.abs(firstRow.y-secondRow.y-11.224285714)<.000001);
  for(let i=0;i<4;i++) {
    assert.equal(drawn.filter(x=>x.page===i&&x.text==='Asesor de prueba').length,1);
    // El pie formatea el teléfono como en el original: "(22) 9450 2492".
    assert.equal(drawn.filter(x=>x.page===i&&x.text==='(22) 9450 2492').length,1);
    assert.equal(drawn.filter(x=>x.page===i&&x.text==='asesor@example.com').length,1);
    assert.ok(drawn.some(x=>x.page===i&&x.text.startsWith('Fecha de expedición:')));
    assert.equal(drawn.find(x=>x.page===i&&x.text==='Asesor de prueba').y,60.085715);
    // Pie: número de página y la versión de Nautilus con la que está homologado
    // el cálculo. Nunca el sello «vr …» del ejecutable (no fingir emisión de Nautilus).
    assert.ok(drawn.some(x=>x.page===i&&x.text===`Página ${i+1}/4`));
    const homologado=drawn.find(x=>x.page===i&&x.text===NAUTILUS_HOMOLOGADO);
    assert.ok(homologado,'falta la versión homologada en el pie');
    assert.equal(homologado.y,28.491429);
    assert.ok(!drawn.some(x=>x.page===i&&/\bvr \d/.test(x.text)));
  }
  const all=drawn.map(x=>x.text).join(' ');
  assert.ok(!all.includes('Ficha de primas'));
  assert.ok(!all.includes('Documento de Aguilar'));
  assert.ok(!all.includes('Versión de catálogos'));
  assert.ok(!all.includes('No se importó'));
});

for (const product of ['cap', 'tra']) {
  for (const count of [7, 8, 10]) {
    test(`PDF ${product}: ${count} columnas, una tabla sin títulos de grupo`, async () => {
      const input = {product, edad: 35, genero: 1, plan: 4, plazo: product === 'cap' ? 25 : 24,
        sa: 500000, ahorro: product === 'cap' ? 60000 : null, seleccion: [5, 2]};
      const columns = Array.from({length: count}, (_, i) => ({id: `c${i}`, label: `COL${i}`}));
      const row = Object.fromEntries(columns.map((c, i) => [c.id, i ? `VAL${i}` : '0']));
      const layout = {groups: Object.fromEntries(columns.map(c => [c.id, 'GROUP-SHOULD-NOT-PRINT']))};
      const {drawn, library} = fakePdf();
      await buildProjectionPdf({snapshot: {input, result: quote(input)}, client: 'Prueba',
        format: 'proyeccion', confirmed: true, sections: [44], layout,
        projection: {product, columns, rows: [row]}}, library);
      const texts = drawn.map(x => x.text);
      for (let i = 0; i < count; i++) {
        assert.equal(texts.filter(t => t === `COL${i}`).length, i < 8 ? 1 : 0);
        // Las celdas numéricas se imprimen con el formato compartido: '0' → '$0'.
        assert.equal(texts.filter(t => t === (i ? `VAL${i}` : '$0')).length, i < 8 ? 1 : 0);
      }
      assert.ok(!texts.some(t => t.includes('GROUP-SHOULD-NOT-PRINT')));
      assert.equal(texts.join(' ').includes(PRINT_COLUMN_NOTICE), count > 8);
      // Every selected value is on the same row (not split into group tables).
      const values = drawn.filter(x => /^(VAL\d+|\$0)$/.test(x.text));
      assert.equal(new Set(values.map(x => x.y)).size, 1);
    });
  }
}
