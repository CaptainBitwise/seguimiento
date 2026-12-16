export const PRODUCTS = ['Capitaliza','Capitaliza PPR','Trasciende','Profesional','Privilegio','Platino'];
export const FIELDS = [
 ['client','Asegurado'],['contractor','Contratante'],['plan','Plan y plazo'],['currency','Moneda / unidad'],
 ['insuredSum','Suma asegurada'],['premium','Prima (importe original)'],['frequency','Periodicidad de la prima'],
 ['quoteDate','Fecha de cotización'],['validity','Vigencia indicada en el original'],['source','Referencia del resultado original'],
 ['coverages','Coberturas'],['benefits','Beneficios'],['notes','Notas y condiciones del original']
];
export const EMPTY_VALUE = 'No proporcionado';
// User-requested scenario, not a calculated or verified Nautilus result.
export const CAPITALIZA_RATES = Object.freeze({nominal5Years:11,nominal10Years:11,weightedDistribution:11});
export const CAPITALIZA_RATE_LABELS = Object.freeze({nominal5Years:'Tasa nominal a 5 años',nominal10Years:'Tasa nominal a 10 años',weightedDistribution:'Tasa ponderada de la distribución'});
export function blankQuote(){return {version:1,product:PRODUCTS[0],...Object.fromEntries(FIELDS.map(([k])=>[k,''])),capitaliza:{strategy:'',additional1:'',additional2:''},capitalizaConfiguration:{...CAPITALIZA_RATES,status:'requested'},columns:[],rows:[],confirmed:false};}
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function str(v,name,max=1000){if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v))throw new Error(`Revisa ${name}: debe ser texto de hasta ${max} caracteres.`);return v.trim();}
export function validateQuote(input,{document=false}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||input.version!==1)throw new Error('El archivo no corresponde al formato de intercambio Aguilar v1.');
 if(!PRODUCTS.includes(input.product))throw new Error('Producto no compatible.');
 const q=blankQuote();q.product=input.product;
 if(input.capitalizaConfiguration!==undefined){
  const c=input.capitalizaConfiguration;
  if(!c||Array.isArray(c)||typeof c!=='object'||c.status!=='requested'||Object.keys(CAPITALIZA_RATES).some(k=>c[k]!==CAPITALIZA_RATES[k]))throw new Error('La configuración solicitada de Capitaliza requiere ambas tasas nominales y la tasa ponderada en 11%. No representa tasas verificadas del original.');
 }
 for(const [key,label] of FIELDS)q[key]=str(input[key]??'',label,['coverages','benefits','notes'].includes(key)?12000:1000);
 if(q.quoteDate&&!/^\d{4}-\d{2}-\d{2}$/.test(q.quoteDate))throw new Error('La fecha debe usar AAAA-MM-DD.');
 if(q.quoteDate){const d=new Date(q.quoteDate+'T12:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==q.quoteDate)throw new Error('La fecha de cotización no existe.');}
 for(const k of Object.keys(q.capitaliza))q.capitaliza[k]=str(input.capitaliza?.[k]??'',k,1000);
 if(!Array.isArray(input.columns)||input.columns.length>40)throw new Error('Se permiten hasta 40 columnas.');
 const ids=new Set();q.columns=input.columns.map(c=>{if(!c||typeof c!=='object'||!/^c\d{1,2}$/.test(c.id)||ids.has(c.id))throw new Error('Identificadores de columnas no válidos o repetidos.');ids.add(c.id);const label=str(c.label,'encabezado',100);if(!label)throw new Error('Cada columna necesita un encabezado.');return {id:c.id,label};});
 if(!Array.isArray(input.rows)||input.rows.length>200)throw new Error('Se permiten hasta 200 filas de proyección.');
 if(input.rows.length&&!q.columns.length)throw new Error('Las proyecciones requieren encabezados.');
 q.rows=input.rows.map(r=>{if(!r||typeof r!=='object'||Array.isArray(r))throw new Error('Fila de proyección no válida.');return Object.fromEntries(q.columns.map(c=>[c.id,str(own(r,c.id)?r[c.id]:'','valor de proyección',1000)]));});
 q.confirmed=input.confirmed===true;
 if(document){if(!q.client||!q.plan||!q.currency||!q.source||!q.quoteDate)throw new Error('Completa asegurado, plan, moneda, fecha y referencia del original antes de generar el documento.');if(!q.confirmed)throw new Error('Confirma que cotejaste los datos con el resultado original.');if(!q.premium&&!q.insuredSum&&!q.rows.length)throw new Error('Captura al menos un resultado del original.');}
 return q;
}
export function parseImport(text){if(typeof text!=='string'||text.length>1500000)throw new Error('El archivo supera el límite de 1.5 MB.');let parsed;try{parsed=JSON.parse(text);}catch{throw new Error('El archivo no es JSON válido.');}return validateQuote(parsed);}
export function parseTable(text){
 if(!text.trim())return {columns:[],rows:[]};
 const lines=text.replace(/\r/g,'').trim().split('\n');const headers=lines.shift().split('\t');
 if(headers.length>24||headers.some(s=>!s.trim()))throw new Error('Usa hasta 24 encabezados separados por tabuladores.');
 const columns=headers.map((label,i)=>({id:'c'+i,label:label.trim()}));
 const rows=lines.filter(l=>l.trim()).map(l=>{const cells=l.split('\t');if(cells.length!==columns.length)throw new Error('Cada fila debe tener el mismo número de celdas que los encabezados.');return Object.fromEntries(columns.map((c,i)=>[c.id,cells[i].trim()]));});
 const q=validateQuote({...blankQuote(),columns,rows});return {columns:q.columns,rows:q.rows};
}
export function tableText(q){return q.columns.length?[q.columns.map(c=>c.label).join('\t'),...q.rows.map(r=>q.columns.map(c=>r[c.id]||'').join('\t'))].join('\n'):'';}
export function normalizePreference(columns,p={}){const ids=columns.map(c=>c.id);const order=[...new Set((Array.isArray(p.order)?p.order:[]).filter(id=>ids.includes(id)))];for(const id of ids)if(!order.includes(id))order.push(id);return {order,hidden:[...new Set((Array.isArray(p.hidden)?p.hidden:[]).filter(id=>ids.includes(id)))]};}
export function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
