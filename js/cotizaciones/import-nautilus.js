import {blankQuote,validateQuote} from './model.js';

// Reads a local Nautilus HTML export as inert template content. Never mount or execute it.
export function parseNautilusHtml(text){
 if(typeof text!=='string'||text.length>1500000)throw new Error('El HTML supera el límite de 1.5 MB.');
 const template=document.createElement('template');template.innerHTML=text;
 const doc=template.content;
 const productIds={'2':'Platino','3':'Privilegio','7':'Trasciende','12':'Profesional','17':'Capitaliza'};
 const image=[...doc.querySelectorAll('img[src]')].map(n=>n.getAttribute('src')).find(s=>/Titulos\/producto\d+\.png/i.test(s));
 const product=productIds[image?.match(/producto(\d+)\.png/i)?.[1]];
 const grid=doc.querySelector('#proyeccion .datos');
 if(!product||!grid)throw new Error('Este HTML no contiene un Formato Flexible de Nautilus compatible con proyección.');
 doc.querySelectorAll('script,style,iframe,object,embed,[hidden],[style]').forEach(n=>{
  if(n.matches('script,style,iframe,object,embed,[hidden]')||/display\s*:\s*none|visibility\s*:\s*hidden/i.test(n.getAttribute('style')||''))n.remove();
 });
 const clean=n=>(n?.textContent||'').replace(/\|[A-ZÁÉÍÓÚÑ0-9_-]+\|/g,'').replace(/\s+/g,' ').trim();
 const lines=n=>n?[...n.children].map(clean).filter(Boolean).join('\n'):'';
 const q=blankQuote();q.product=product;
 q.columns=[...grid.querySelectorAll(':scope > .cabecera > .celda')].map((n,i)=>({id:'c'+i,label:clean(n)}));
 if(!q.columns.length)throw new Error('No se encontraron encabezados de proyección.');
 q.rows=[...grid.querySelectorAll(':scope > .renglon')].map(row=>{
  const cells=[...row.querySelectorAll(':scope > .celda')];
  if(cells.length!==q.columns.length)throw new Error('Una fila del original no coincide con sus encabezados.');
  return Object.fromEntries(q.columns.map((c,i)=>[c.id,clean(cells[i])]));
 });
 const facts={};doc.querySelectorAll('#especificacionesplan .dato').forEach(n=>{facts[clean(n.querySelector('.leyenda,.leyendaauto')).normalize('NFD').replace(/[\u0300-\u036f:]/g,'').toLowerCase()]=clean(n.querySelector('.caja'));});
 q.plan=facts.plazo||'';q.currency=facts.moneda||'';q.insuredSum=facts.proteccion||'';
 q.client=clean(doc.querySelector('#bienvenida span span'));
 if(/^solicitante(?:\s*\d+)?$/i.test(q.client))q.client='';
 const rawDate=doc.querySelector('#fecha')?.getAttribute('value')||'';
 const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
 const date=rawDate.match(/(\d{1,2})\s*\/\s*([a-zá]+)\s*\/\s*(\d{4})/i);
 if(date&&months.includes(date[2].toLowerCase()))q.quoteDate=`${date[3]}-${String(months.indexOf(date[2].toLowerCase())+1).padStart(2,'0')}-${date[1].padStart(2,'0')}`;
 q.source='HTML local de Nautilus; '+(doc.querySelector('#versionVidaLite')?.getAttribute('value')||'versión no indicada');
 q.coverages=lines(doc.querySelector('#proteccioncontratada'));
 q.benefits=lines(doc.querySelector('#beneficiosasegurado'));
 q.notes=[lines(doc.querySelector('#especificacionesplan')),lines(doc.querySelector('#personas')),lines(doc.querySelector('#ahorro')),...[...doc.querySelectorAll('#proyeccion .aclaraciones')].map(clean),lines(doc.querySelector('#observacionesDeLaCotizacion'))].filter(Boolean).join('\n\n');
 // Never infer PPR eligibility, missing premium/validity, agent identity or rate settings.
 q.confirmed=false;
 return validateQuote(q);
}
