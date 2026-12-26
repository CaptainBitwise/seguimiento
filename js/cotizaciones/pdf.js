import {validateQuote,FIELDS,EMPTY_VALUE,CAPITALIZA_RATE_LABELS} from './model.js';
export async function buildQuotePdf(input,profile,format='completo',library){
 const q=validateQuote(input,{document:true});
 const {PDFDocument,StandardFonts,rgb}=library||await import('../vendor/pdf-lib-1.17.1.esm.min.js');
 const doc=await PDFDocument.create();const regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 doc.setTitle(`${q.product} - ${q.client}`);doc.setAuthor('Aguilar & Asociados');doc.setSubject('Reproducción independiente de resultados proporcionados');
 const ink=rgb(.2,.2,.2),muted=rgb(.651,.651,.651),blue=rgb(0,.275,.506);let page,y;const left=42,width=511,bottom=55;
 const checked=s=>{const t=String(s??'');try{regular.encodeText(t);}catch{throw new Error('El documento contiene un carácter que la fuente PDF no admite. Revisa símbolos especiales o emojis en los datos.');}return t;};
 function wrap(value,maxWidth,size=10,font=regular){const text=checked(value||EMPTY_VALUE);const out=[];for(const paragraph of text.split('\n')){let line='';for(const ch of paragraph){if(font.widthOfTextAtSize(line+ch,size)>maxWidth&&line){out.push(line);line='';}line+=ch;}out.push(line);}return out;}
 function addPage(){page=doc.addPage([595,842]);y=764;}
 function ensure(h){if(y-h<bottom)addPage();}
 function text(value,{size=10,font=regular,color=ink,gap=5}={}){for(const line of wrap(value,width,size,font)){ensure(size+5);page.drawText(line,{x:left,y:y-size,size,font,color});y-=size+5;}y-=gap;}
 function section(label){ensure(45);y-=8;text(label,{size:13,font:bold,color:blue});}
 function field(label,value){ensure(37);text(label,{size:9,font:bold,color:muted,gap:0});text(value||EMPTY_VALUE);}
 addPage();text(q.product,{size:20,font:bold});text(format==='ficha'?'Ficha de resultados':'Propuesta y proyección',{size:12});
 text('Documento elaborado por Aguilar & Asociados con datos aportados por el agente. No es una propuesta oficial de GNP ni sustituye las condiciones de la aseguradora.',{size:9,color:muted});
 section('Datos de la cotización');
 for(const [key,label] of FIELDS.filter(([k])=>!['coverages','benefits','notes'].includes(k)))field(label,q[key]);
 section('Agente');for(const [label,value] of [['Nombre',profile?.full_name],['Clave / CUA',profile?.cua],['Teléfono profesional',profile?.phone],['Correo profesional',profile?.email]])field(label,value);
 section('Coberturas y beneficios');field('Coberturas',q.coverages);field('Beneficios',q.benefits);
 if(q.product.startsWith('Capitaliza')){section('Configuración solicitada de Capitaliza');for(const [key,label] of Object.entries(CAPITALIZA_RATE_LABELS))field(label,`${q.capitalizaConfiguration[key]}%`);text('Configuración solicitada, pendiente de aplicar y verificar en Nautilus. Estas tasas no recalculan ni describen necesariamente las cifras originales reproducidas en este documento. No constituyen rendimientos garantizados.',{size:9,color:muted});section('Parámetros transcritos del original');field('Estrategia: nombre del control y valor',q.capitaliza.strategy);field('Ahorro adicional 1: nombre del control y valor',q.capitaliza.additional1);field('Ahorro adicional 2: nombre del control y valor',q.capitaliza.additional2);text('Los parámetros se transcriben del resultado original. Las proyecciones ilustrativas no constituyen rendimientos garantizados.',{size:9,color:muted});}
 section('Notas y condiciones');text(q.notes||EMPTY_VALUE);
 if(format!=='ficha'){
 section('Proyecciones y tablas de valores');
 if(!q.rows.length)text('No se proporcionó una tabla de proyección.');
 else{
 // Every source column is printed; screen preferences never alter documents.
 const groups=[];for(let i=1;i<q.columns.length;i+=3)groups.push([q.columns[0],...q.columns.slice(i,i+3)]);if(q.columns.length===1)groups.push(q.columns);
 for(let g=0;g<groups.length;g++){const cols=groups[g],cell=width/cols.length,pad=5;
 const header=()=>{const lines=cols.map(c=>wrap(c.label,cell-2*pad,9,bold));const h=Math.max(...lines.map(v=>v.length))*12+12;ensure(h+35);page.drawRectangle({x:left,y:y-h,width,height:h,color:rgb(.961,.961,.961)});lines.forEach((ls,c)=>ls.forEach((l,i)=>page.drawText(l,{x:left+c*cell+pad,y:y-14-i*12,size:9,font:bold,color:blue})));y-=h;};
 text(groups.length>1?`Tabla ${g+1} de ${groups.length} (primera columna repetida)`:'Resultados originales',{size:10,font:bold});header();
 for(const row of q.rows){const lines=cols.map(c=>wrap(row[c.id]||EMPTY_VALUE,cell-2*pad,9));const h=Math.max(...lines.map(v=>v.length))*12+10;if(h>650)throw new Error('Una celda de proyección es demasiado extensa para el PDF.');if(y-h<bottom){addPage();header();}lines.forEach((ls,c)=>ls.forEach((l,i)=>page.drawText(l,{x:left+c*cell+pad,y:y-13-i*12,size:9,font:regular,color:ink})));y-=h;page.drawLine({start:{x:left,y},end:{x:left+width,y},thickness:.4,color:rgb(.741,.741,.741)});}
 y-=15;}
 }
 }else text('Esta ficha no incluye las tablas de proyección. Consulte el formato Propuesta y proyección o el documento original.',{size:9,color:muted});
 text('Las cifras se reproducen sin recalcular. Los campos no disponibles se identifican como No proporcionado. La vigencia corresponde exclusivamente a lo indicado en el original.',{size:9,color:muted});
 const pages=doc.getPages();const generated=new Date().toLocaleDateString('es-MX');pages.forEach((p,i)=>{p.drawText(`Generado ${generated} | Página ${i+1} de ${pages.length}`,{x:left,y:29,size:8,font:regular,color:muted});p.drawText('Aguilar & Asociados | Documento independiente',{x:300,y:29,size:8,font:regular,color:muted});});
 return doc.save();
}
