// Limited, inert XLSX reader for Nautilus projection exports. No macros, formulas,
// network relationships, scripts or spreadsheet recalculation are executed.
import {validateTable} from './projection-model.js';

const LIMIT = 12_000_000;
const textDecoder = new TextDecoder('utf-8', {fatal:true});
function xml(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('El XML del Excel no es compatible.');
  const doc = new DOMParser().parseFromString(text,'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('El Excel contiene XML inválido.');
  return doc;
}
function nodes(node, name) { return [...node.getElementsByTagNameNS('*',name)]; }
function percent(value) {
  const m = value.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!m) throw new Error('Un porcentaje de Excel usa una representación no compatible. Copia la tabla como texto.');
  const digits = m[2] + (m[3] || '').padEnd(2,'0');
  const decimal = Math.max(0,(m[3] || '').length - 2);
  const whole = (decimal ? digits.slice(0,-decimal) : digits).replace(/^0+(?=\d)/,'');
  const fraction = decimal ? digits.slice(-decimal).replace(/0+$/,'') : '';
  return `${m[1]}${whole}${fraction ? '.'+fraction : ''}%`;
}
export async function parseXlsx(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > 4_000_000) throw new Error('Usa un Excel de hasta 4 MB.');
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let end = -1;
  for (let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--) if (view.getUint32(i,true)===0x06054b50) {end=i;break;}
  if (end<0 || view.getUint16(end+4,true)!==0 || view.getUint16(end+6,true)!==0) throw new Error('El archivo no es un XLSX compatible.');
  const count=view.getUint16(end+10,true), directory=view.getUint32(end+16,true);
  if (count>1000) throw new Error('El Excel tiene demasiados elementos.');
  const files = new Map(); let offset=directory,total=0;
  for(let i=0;i<count;i++) {
    if(offset+46>bytes.length || view.getUint32(offset,true)!==0x02014b50) throw new Error('Índice de Excel inválido.');
    const flags=view.getUint16(offset+8,true), method=view.getUint16(offset+10,true), size=view.getUint32(offset+24,true), compressed=view.getUint32(offset+20,true);
    const length=view.getUint16(offset+28,true), extra=view.getUint16(offset+30,true), comment=view.getUint16(offset+32,true), local=view.getUint32(offset+42,true);
    if(offset+46+length+extra+comment>bytes.length || flags&1 || ![0,8].includes(method)) throw new Error('Excel cifrado o compresión no compatible.');
    const name=textDecoder.decode(bytes.subarray(offset+46,offset+46+length));
    total+=size;
    if(total>LIMIT || files.has(name)) throw new Error('El Excel descomprimido supera el límite permitido o contiene entradas repetidas.');
    files.set(name,{method,size,compressed,local});offset+=46+length+extra+comment;
  }
  async function read(name, optional=false) {
    const f=files.get(name);if(!f){if(optional)return null;throw new Error('Falta una parte requerida del Excel.');}
    const at=f.local;
    if(at+30>bytes.length || view.getUint32(at,true)!==0x04034b50) throw new Error('Contenido de Excel inválido.');
    const start=at+30+view.getUint16(at+26,true)+view.getUint16(at+28,true);
    if(start+f.compressed>bytes.length) throw new Error('Contenido de Excel incompleto.');
    const compressed=bytes.slice(start,start+f.compressed);
    let result=compressed;
    if(f.method===8) {
      if(typeof DecompressionStream==='undefined') throw new Error('Este navegador no abre XLSX. Copia las celdas y pégalas abajo.');
      const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let length=0;
      for(;;){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>f.size || length>LIMIT){await reader.cancel();throw new Error('El Excel excede el tamaño declarado.');}chunks.push(part.value);}
      result=new Uint8Array(length);let n=0;for(const chunk of chunks){result.set(chunk,n);n+=chunk.length;}
    }
    if(result.length!==f.size) throw new Error('Tamaño de Excel inválido.');
    return xml(textDecoder.decode(result));
  }
  const workbook=await read('xl/workbook.xml'), sheets=nodes(workbook,'sheet');
  if(sheets.length!==1) throw new Error('Importa un Excel con una sola hoja de proyección. Para otras hojas, copia y pega su tabla.');
  const relationships=await read('xl/_rels/workbook.xml.rels');
  const rid=sheets[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
  const relationship=nodes(relationships,'Relationship').find(n=>n.getAttribute('Id')===rid);
  const target=relationship?.getAttribute('Target')||'';
  if(relationship?.getAttribute('TargetMode')==='External' || !/^(?:\/xl\/)?(?:worksheets\/)[\w.-]+\.xml$/.test(target)) throw new Error('La hoja de Excel usa una referencia no compatible.');
  const path=target.startsWith('/')?target.slice(1):'xl/'+target;
  const sheet=await read(path), stringDoc=await read('xl/sharedStrings.xml',true), styleDoc=await read('xl/styles.xml',true);
  const strings=stringDoc?nodes(stringDoc,'si').map(n=>nodes(n,'t').map(t=>t.textContent).join('')):[];
  const formats=styleDoc?nodes(styleDoc,'cellXfs').flatMap(n=>[...n.children].map(c=>Number(c.getAttribute('numFmtId')))):[];
  const sheetRows=nodes(sheet,'row');
  if(sheetRows.length<2 || sheetRows.length>201) throw new Error('El Excel debe tener encabezados y hasta 200 filas de resultados.');
  const matrix=sheetRows.map(row=>{
    const cells=[];
    for(const cell of nodes(row,'c')) {
      if(nodes(cell,'f').length) throw new Error('El Excel contiene fórmulas. Exporta los resultados como valores o pega las celdas.');
      const address=cell.getAttribute('r')?.match(/^([A-Z]+)\d+$/);
      if(!address) throw new Error('Una celda de Excel no tiene referencia válida.');
      let col=0;for(const letter of address[1])col=col*26+letter.charCodeAt(0)-64;
      if(col>24) throw new Error('Se permiten hasta 24 columnas.');
      const type=cell.getAttribute('t'), raw=nodes(cell,'v')[0]?.textContent||'';
      let value=raw;
      if(type==='s'){if(!/^\d+$/.test(raw) || strings[Number(raw)]===undefined)throw new Error('Texto de Excel inválido.');value=strings[Number(raw)];}
      else if(type==='inlineStr')value=nodes(cell,'t').map(t=>t.textContent).join('');
      else if(type && !['n','str'].includes(type))throw new Error('Una celda usa un tipo no compatible.');
      else if(raw && [9,10].includes(formats[Number(cell.getAttribute('s')||0)]))value=percent(raw);
      else if(raw && formats[Number(cell.getAttribute('s')||0)]>10)throw new Error('El Excel usa fechas o un formato personalizado. Copia la tabla como texto para conservar su presentación.');
      cells[col-1]=value;
    }
    return cells;
  });
  const headers=matrix.shift();
  if(!headers.length || Array.from({length:headers.length},(_,i)=>headers[i]).some(v=>!v?.trim())) throw new Error('La primera fila debe contener encabezados sin huecos.');
  const columns=headers.map((label,i)=>({id:'c'+i,label}));
  if(matrix.some(row=>row.length>columns.length))throw new Error('Hay datos fuera de los encabezados del Excel.');
  const rows=matrix.map(row=>Object.fromEntries(columns.map((c,i)=>[c.id,row[i]||''])));
  const title=sheets[0].getAttribute('name')||'';
  const product=/capitaliza/i.test(title)?'cap':/trasciende/i.test(title)?'tra':null;
  return {...validateTable({columns,rows}),product,source:'Excel de Nautilus: '+title};
}
