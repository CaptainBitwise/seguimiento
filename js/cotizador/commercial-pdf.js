// PDF comercial separado del generador Nautilus. No importa projection-pdf.js.
// Las cifras se reciben del modelo creado con quote(), paymentForms() y generateNative().
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const longDate=iso=>{const [y,m,d]=String(iso).split('-').map(Number);return MONTHS[m-1]?`${d} de ${MONTHS[m-1]} de ${y}`:String(iso);};
const THEMES={
  blue:{dark:'#10243D',primary:'#1D4166',surface:'#F7F5EF',ink:'#182C43',muted:'#52647A',line:'#D9E1E9'},
  rose:{dark:'#692D48',primary:'#8B3D60',surface:'#FFF8F5',ink:'#432637',muted:'#755567',line:'#EBCDD7'},
};
// Caracteres que las fuentes estándar de PDF (WinAnsi) sí dibujan.
const WIN_ANSI=/^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]$/;
const PLAIN={'Ł':'L','ł':'l','Đ':'D','đ':'d','ı':'i'};
const safe=v=>[...String(v??'').normalize('NFC').replace(/\s/g,' ')].map(ch=>{
  if(WIN_ANSI.test(ch))return ch;
  const plain=PLAIN[ch]||ch.normalize('NFKD').replace(/[̀-ͯ]/g,'');
  return [...plain].every(c=>WIN_ANSI.test(c))?plain:'?';
}).join('');

export async function buildCommercialPdf(m,logos={},lib) {
  const {PDFDocument,PDFString,StandardFonts,rgb} = lib || await import('../vendor/pdf-lib-1.17.1.esm.min.js');
  const pdf=await PDFDocument.create();
  pdf.setTitle(`Propuesta Aguilar - ${m.productName} - ${m.client}`);
  pdf.setAuthor(m.agent.name||'Aguilar y Asociados');
  pdf.setSubject(`Propuesta informativa emitida el ${m.issuedAt}`);
  pdf.setLanguage?.('es-MX');
  const normal=await pdf.embedFont(StandardFonts.Helvetica);
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif=await pdf.embedFont(StandardFonts.TimesRoman);
  const c=h=>rgb(...[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255));
  const theme=m.theme==='rose'?'rose':'blue';
  const pal=Object.fromEntries(Object.entries(THEMES[theme]).map(([k,v])=>[k,c(v)]));
  const gold=c('#BA9B62'), cashColor=c('#8A6D35'), paidColor=c('#6B7686'), white=rgb(1,1,1);
  const art=logos.art?.theme===theme?logos.art.png||{}:{};
  const W=612,H=792,left=46,right=566,content=right-left,floor=56;
  const money=n=>n===null||n===undefined?'—':new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(n);
  const short=v=>v>=1e6?`$${Number((v/1e6).toFixed(1))} M`:v>=1e3?`$${Math.round(v/1e3)} mil`:`$${Math.round(v)}`;
  let page,y;

  const width=(str,font,size)=>font.widthOfTextAtSize(safe(str),size);
  const text=(str,x,base,size=10,font=normal,color=pal.ink)=>page.drawText(safe(str),{x,y:base,size,font,color});
  const textRight=(str,x,base,size=10,font=normal,color=pal.ink)=>text(str,x-width(str,font,size),base,size,font,color);
  const textCenter=(str,x,base,size,font,color)=>text(str,x-width(str,font,size)/2,base,size,font,color);
  /** Cifra en una sola línea: reduce el cuerpo sólo hasta un mínimo legible. */
  const fitSize=(str,max,size,font,min=9)=>{let s=size;while(s>min&&width(str,font,s)>max)s-=.5;return s;};
  const fit=(str,x,base,max,size,font=normal,color=pal.ink)=>text(str,x,base,fitSize(str,max,size,font),font,color);
  function wrap(str,max,size,font=normal){
    const out=[];let current='';
    for(let word of safe(str).split(' ').filter(Boolean)){
      if(current&&width(`${current} ${word}`,font,size)>max){out.push(current);current='';}
      // Una palabra más ancha que la columna se parte.
      while(!current&&word.length>1&&width(word,font,size)>max){
        let n=word.length-1;while(n>1&&width(word.slice(0,n),font,size)>max)n--;
        out.push(word.slice(0,n));word=word.slice(n);
      }
      current+=(current?' ':'')+word;
    }
    if(current)out.push(current);
    return out;
  }
  const rule=(at,{x=left,to=right,color=pal.line,thickness=.8,dash}={})=>
    page.drawLine({start:{x,y:at},end:{x:to,y:at},color,thickness,...(dash?{dashArray:dash}:{})});
  const box=(x,top,w,h,color)=>page.drawRectangle({x,y:top-h,width:w,height:h,color});

  const embedded=new Map();
  async function image(data){
    const b64=data?.split(',')[1];if(!b64)return null;
    if(!embedded.has(data))embedded.set(data,pdf.embedPng(Uint8Array.from(atob(b64),ch=>ch.charCodeAt(0))).catch(()=>null));
    return embedded.get(data);
  }
  /** Dibuja dentro de la caja sin deformar; `align` de 0 (izquierda) a 1 (derecha). */
  async function picture(data,x,base,maxW,maxH,align=.5){
    const img=await image(data);if(!img)return false;
    const r=Math.min(maxW/img.width,maxH/img.height), w=img.width*r, h=img.height*r;
    page.drawImage(img,{x:x+(maxW-w)*align,y:base+(maxH-h)/2,width:w,height:h});
    return true;
  }
  function link(url,x,base,w,h){
    if(!PDFString)return;
    const annot=pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[x,base,x+w,base+h],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:PDFString.of(url)}});
    page.node.addAnnot(pdf.context.register(annot));
  }

  function nextPage(){
    page=pdf.addPage([W,H]);
    if(pdf.getPageCount()===1){y=H;return;}
    fit(`Propuesta ${m.productName} · ${m.client}`,left,H-36,content,9,normal,pal.muted);
    rule(H-46,{color:gold});
    y=H-64;
  }
  function need(height){if(y-height<floor){nextPage();return true;}return false;}
  /** Título de sección; `keep` es lo que debe caber con él en la misma página. */
  async function title(str,icon,keep=60){
    need(34+keep);
    const drawn=await picture(art[icon],left,y-22,20,20,0);
    text(str,left+(drawn?28:0),y-17,18,serif,pal.dark);
    y-=34;
  }

  // ── Primera página ───────────────────────────────────────────────────────
  nextPage();
  // Sin proyección se compacta el ritmo para que la propuesta quepa en menos páginas.
  const compact=!m.timeline?.points?.length, gap=compact?11:18;
  const colW=290;
  // Sin nombre capturado, el modelo usa «Apreciable»: como título se ve incompleto.
  const heading=m.client==='Apreciable'?'Tu propuesta':m.client;
  let nameSize=32,nameLines=wrap(heading,colW,nameSize,serif);
  while(nameSize>20&&nameLines.length>2){nameSize-=2;nameLines=wrap(heading,colW,nameSize,serif);}
  const headH=Math.max(186,150+nameLines.length*(nameSize*1.12))-(compact?10:0);
  box(0,H,W,headH,pal.surface);
  if(!await picture(art.hero,360,H-headH+4,W-360,headH-82,1)){
    // Sin ilustración: arcos finos.
    for(const radius of [28,42,56])page.drawCircle({x:494,y:H-headH/2-28,size:radius,borderColor:gold,borderWidth:.8,borderOpacity:.55,opacity:0});
  }
  if(!await picture(logos.aguilar,left,H-78,110,52,0))text('Aguilar y Asociados',left,H-54,13,bold,pal.dark);
  if(!await picture(logos.gnp,right-110,H-76,110,48,1))textRight('GNP Seguros',right,H-54,13,bold,pal.dark);
  y=H-104;
  fit(`Propuesta ${m.productName} · ${longDate(m.issuedAt)}`,left,y,colW,10,normal,pal.muted);
  y-=14;
  for(const row of nameLines){y-=nameSize*1.02;text(row,left,y,nameSize,serif,pal.dark);y-=nameSize*.1;}

  const chosen=m.payments.find(p=>p.id===m.selectedPaymentId)||m.payments[0];
  const figureH=compact?90:96, figureTop=H-headH, splitX=left+268, onDark=c(theme==='rose'?'#EFD3DE':'#C9D4E3');
  box(0,figureTop,W,figureH,pal.dark);
  rule(figureTop,{x:0,to:W,color:gold,thickness:1.5});
  page.drawLine({start:{x:splitX-22,y:figureTop-18},end:{x:splitX-22,y:figureTop-figureH+18},color:gold,thickness:.8});
  const figure=(x,w,label,value,detail)=>{
    fit(label,x,figureTop-24,w,10,normal,onDark);
    fit(value,x,figureTop-figureH+33,w,42,serif,white);
    fit(detail,x,figureTop-figureH+16,w,9,normal,onDark);
  };
  figure(left,splitX-left-40,'Suma asegurada base',money(m.sa),'En pesos (MXN)');
  figure(splitX,right-splitX,`Pago ${chosen.descripcion.toLowerCase()}${m.savings>0?', con tu ahorro incluido':''}`,money(chosen.prima),
    `${chosen.pagos} ${chosen.pagos===1?'pago':'pagos'} al año · Total anualizado ${money(chosen.anualizada)}`);
  y=figureTop-figureH-gap;

  if(m.event){
    const lines=wrap(m.event.disclaimer,content-24,9);
    const h=42+lines.length*12;need(h+10);
    box(left,y,3,h,gold);
    text(m.event.heading,left+14,y-11,9,normal,pal.muted);
    text(m.event.title,left+14,y-29,15,serif,pal.dark);
    lines.forEach((row,i)=>text(row,left+14,y-44-i*12,9,normal,pal.muted));
    y-=h+18;
  }

  // ── Plan ─────────────────────────────────────────────────────────────────
  const facts=[['Edad',`${m.age} años`],['Hábito',m.habit],['Plazo de pago',m.plan],['Protección',m.plazo]];
  const factW=content/4;
  const factLines=facts.map(([,v])=>wrap(v,factW-12,14,serif));
  const factH=24+Math.max(...factLines.map(x=>x.length))*16;
  rule(y);
  facts.forEach(([label],i)=>{
    const x=left+i*factW;
    text(label,x,y-14,9,normal,pal.muted);
    factLines[i].forEach((row,n)=>text(row,x,y-31-n*16,14,serif,pal.dark));
  });
  y-=factH+4;rule(y);y-=gap;

  // ── Formas de pago ───────────────────────────────────────────────────────
  await title('Formas de pago','wallet',30+m.payments.length*24);
  const cols=[left+10,left+212,left+360,right-8];
  text('Modalidad',cols[0],y-9,9,bold,pal.muted);
  textRight('Pagos al año',cols[1],y-9,9,bold,pal.muted);
  textRight('Importe por recibo',cols[2],y-9,9,bold,pal.muted);
  textRight('Total anualizado',cols[3],y-9,9,bold,pal.muted);
  y-=15;rule(y,{color:pal.dark});
  for(const p of m.payments){
    const on=p.id===m.selectedPaymentId, h=on?30:23, base=y-(on?19:15);
    need(h);
    if(on){box(left,y,content,h,pal.surface);box(left,y,4,h,pal.primary);}
    text(p.descripcion,cols[0],base,on?12:10.5,on?bold:normal);
    if(on)text('Elegida',cols[0]+width(p.descripcion,bold,12)+8,base,9,normal,pal.primary);
    textRight(String(p.pagos),cols[1],base,10.5);
    textRight(money(p.prima),cols[2],base-1,on?18:12,serif,pal.dark);
    textRight(money(p.anualizada),cols[3],base,on?11.5:10.5,on?bold:normal);
    y-=h;rule(y);
  }
  y-=gap;

  // ── Coberturas ───────────────────────────────────────────────────────────
  const saX=right-104, nameW=saX-left-110;
  const coverHead=()=>{
    text('Cobertura',left,y-9,9,bold,pal.muted);
    textRight('Suma asegurada',saX,y-9,9,bold,pal.muted);
    textRight('Prima anual',right,y-9,9,bold,pal.muted);
    y-=15;rule(y,{color:pal.dark});
  };
  const covers=m.coverages.map(cover=>{const rows=wrap(cover.nombre,nameW,10.5);return{cover,rows,h:12+rows.length*14};});
  await title('Coberturas y aportaciones','shield',15+covers.slice(0,3).reduce((s,x)=>s+x.h,0));
  coverHead();
  for(const {cover,rows,h} of covers){
    if(need(h))coverHead();
    rows.forEach((row,i)=>text(row,left,y-16-i*14,10.5));
    textRight(cover.sa==null?'Amparada':money(cover.sa),saX,y-16,11,bold);
    textRight(money(cover.prima),right,y-16,13,serif,pal.dark);
    y-=h;rule(y);
  }
  const totals=m.savings>0
    ?[['Prima anual de coberturas',m.insurance],['Aportación anual al ahorro',m.savings],['Total anual cotizado',m.annual]]
    :[['Prima anual cotizada',m.annual]];
  const totalH=(totals.length-1)*20+34;
  need(totalH+6);
  if(totals.length>1)box(left,y-4,content,(totals.length-1)*20,pal.surface);
  y-=4;
  totals.forEach(([label,value],i)=>{
    if(i<totals.length-1){
      text(label,left+10,y-14,10.5);
      textRight(money(value),right-10,y-14,13,serif,pal.dark);
      y-=20;return;
    }
    box(left,y,content,34,pal.dark);
    text(label,left+10,y-21,11.5,bold,white);
    textRight(money(value),right-10,y-24,21,serif,white);
    y-=34;
  });
  y-=compact?14:24;

  // ── Proyección ───────────────────────────────────────────────────────────
  const t=m.timeline;
  if(t?.points?.length){
    const cashName=m.product==='cap'?'Saldo total disponible':'Valor en efectivo';
    // Hasta los 65 cuando el plan llega más lejos: si no, los primeros años no se distinguen.
    const trimmed=t.toAge>65&&t.fromAge<60;
    const end=trimmed?Math.max(t.points.findIndex(p=>p.age>=65),Math.min(t.points.length-1,t.payingYears+4)):t.points.length-1;
    const points=t.points.slice(0,end+1);
    const note=wrap(t.note,content,9);
    const chartH=122;
    await title('Proyección por edad','growth',note.length*13+chartH+106);
    note.forEach(row=>{text(row,left,y-9,9,normal,pal.muted);y-=13;});
    y-=4;
    const key=t.milestones.find(p=>p.age===65)||t.milestones.find(p=>p.label==='Terminas de pagar')||t.milestones.at(-1);
    box(left,y,content,52,pal.surface);
    const series=[['Protección',key.protection,pal.primary,null,2.6,pal.dark],['Aportado',key.paid,paidColor,[7,4],1.6,pal.dark],...(t.hasCash?[[cashName,key.cash,cashColor,[1.5,3],2.4,cashColor]]:[])];
    fit(`A los ${key.age} años`,left+10,y-22,94,15,serif,pal.dark);
    text('No garantizado',left+10,y-38,8.5,normal,pal.muted);
    const slot=(content-112)/series.length;
    series.forEach(([label,value,color,dash,thick,ink],i)=>{
      const x=left+112+i*slot;
      rule(y-14,{x,to:x+18,color,thickness:thick,dash});
      fit(label,x+23,y-17,slot-30,8.5,normal,pal.muted);
      fit(money(value),x,y-42,slot-8,i===1?17:21,serif,ink);
    });
    y-=58;
    text(`${m.product==='cap'?`Gráfica con tasa histórica de 10 años (${t.rate10}). `:''}De los ${t.fromAge} a los ${points[end].age} años${end<t.points.length-1?'; la tabla incluye hitos posteriores':''}.`,left,y-9,9,bold,pal.dark);
    y-=25;
    const gx=left+48, gw=right-gx-6, gTop=y, gBottom=y-chartH, gh=chartH;
    // Eje con cortes redondos: cuatro intervalos iguales sobre una potencia de diez.
    const peak=Math.max(4,...points.map(p=>Math.max(p.protection,p.paid||0,t.hasCash?p.cash:0)));
    const unit=10**Math.floor(Math.log10(peak/4)), top=4*unit*[1,1.5,2,2.5,3,4,5,6,8,10].find(f=>4*unit*f>=peak);
    const px=i=>gx+gw*(points.length===1?0:i/(points.length-1)), py=v=>gBottom+gh*(v/top);
    for(const f of [0,.25,.5,.75,1]){
      rule(py(top*f),{x:gx,to:gx+gw,thickness:.5});
      textRight(short(top*f),gx-7,py(top*f)-3,8,normal,pal.muted);
    }
    const every=Math.max(1,Math.ceil(points.length/10));
    points.forEach((p,i)=>{if(i%every===0)textCenter(`${p.age}`,px(i),gBottom-13,8,normal,pal.muted);});
    textRight('Edad',gx-7,gBottom-13,8,normal,pal.muted);
    // drawSvgPath mide «y» hacia abajo desde el origen (la esquina superior izquierda).
    const pt=(a,b)=>`${a.toFixed(1)} ${(H-b).toFixed(1)}`;
    const path=(d,options)=>page.drawSvgPath(d,{x:0,y:H,...options});
    const line=get=>{let pen='M';return points.map((p,i)=>{const v=get(p);if(v===null||v===undefined){pen='M';return '';}const step=`${pen} ${pt(px(i),py(v))}`;pen='L';return step;}).join(' ');};
    if(t.hasCash){
      path(`${line(p=>p.cash)} L ${pt(px(end),gBottom)} L ${pt(px(0),gBottom)} Z`,{color:gold,opacity:.16});
      path(line(p=>p.cash),{borderColor:cashColor,borderWidth:2.4,borderDashArray:[1.5,3]});
    }
    if(points.some(p=>p.paid!==null))path(line(p=>p.paid),{borderColor:paidColor,borderWidth:1.6,borderDashArray:[7,4]});
    path(line(p=>p.protection),{borderColor:pal.primary,borderWidth:2.6});
    const payIndex=Math.min(end,t.payingYears-1), payX=px(payIndex);
    page.drawLine({start:{x:payX,y:gBottom},end:{x:payX,y:gTop},thickness:.7,color:pal.dark,dashArray:[2,3]});
    text('Terminas de pagar',Math.min(payX+4,gx+gw-78),gTop+4,8,bold,pal.dark);
    y=gBottom-28;

    const milestoneTable=rate5=>{
      const suffix=rate5?'5':'', rate=rate5?t.rate5:t.rate10;
      need(34+t.milestones.length*18);
      if(m.product==='cap'){text(`Escenario con tasa histórica de ${rate5?5:10} años${rate?` (${rate})`:''}`,left,y-10,10,bold,pal.dark);y-=18;}
      const x=[left,left+232,left+348,right];
      text('Edad y momento',x[0],y-9,9,bold,pal.muted);
      textRight('Protección',x[1],y-9,9,bold,pal.muted);
      textRight('Aportado',x[2],y-9,9,bold,pal.muted);
      if(t.hasCash)textRight(cashName,x[3],y-9,9,bold,pal.muted);
      y-=15;rule(y,{color:pal.dark});
      for(const p of t.milestones){
        text(`${p.age} años`,x[0],y-12.5,11.5,serif,pal.dark);
        text(p.label,x[0]+52,y-12.5,9,normal,pal.muted);
        textRight(money(p['protection'+suffix]),x[1],y-12.5,10.5,bold,pal.dark);
        textRight(money(p.paid),x[2],y-12.5,10);
        if(t.hasCash)textRight(money(p['cash'+suffix]),x[3],y-12.5,10.5,bold,cashColor);
        y-=18;rule(y);
      }
      y-=10;
    };
    milestoneTable(false);
    if(t.hasRate5)milestoneTable(true);
    y-=2;
  }

  // ── Contacto y aviso ─────────────────────────────────────────────────────
  const legal=`Cotización informativa sujeta a suscripción, condiciones y confirmación de la aseguradora. No constituye una póliza ni garantiza cobertura vigente. Emitida: ${m.issuedAt}.`;
  const legalLines=wrap(legal,content,9);
  // Al inicio de una página la cabecera ya trae su línea.
  if(!need(84+legalLines.length*13))rule(y,{color:gold,thickness:1});
  const contactTop=y;
  // Dos columnas: quién asesora y cómo localizarlo.
  const midX=left+226, midW=right-midX-74;
  await picture(art.closing,right-62,contactTop-66,62,60,1);
  text('Cuenta conmigo',left,contactTop-24,18,serif,pal.dark);
  fit(m.agent.name||'Aguilar y Asociados',left,contactTop-43,midX-left-14,11.5,bold);
  const digits=(m.agent.phone||'').replace(/\D/g,'');
  const wa=digits.length===10?'52'+digits:digits.length>=11&&digits.length<=15?digits:'';
  let base=contactTop-20;
  if(m.agent.phone){
    text(m.agent.phone,midX,base,10.5);
    if(digits.length>=10)link(`tel:${m.agent.phone.replace(/[^+\d]/g,'')}`,midX,base-3,width(m.agent.phone,normal,10.5),14);
    base-=16;
  }
  if(m.agent.email){
    const size=fitSize(m.agent.email,midW,10.5,normal);
    text(m.agent.email,midX,base,size);
    link(`mailto:${encodeURI(m.agent.email)}`,midX,base-3,width(m.agent.email,normal,size),14);
    base-=16;
  }
  if(wa){
    const label='Escribir por WhatsApp', w=width(label,bold,10.5);
    text(label,midX,base,10.5,bold,pal.primary);rule(base-3,{x:midX,to:midX+w,color:pal.primary});
    link(`https://wa.me/${wa}`,midX,base-4,w,16);
  }
  y=contactTop-70;
  legalLines.forEach(row=>{text(row,left,y-9,9,normal,pal.muted);y-=13;});

  const pages=pdf.getPages();
  pages.forEach((sheet,i)=>{
    page=sheet;
    rule(42);
    text('Propuesta informativa · Aguilar y Asociados',left,29,9,normal,pal.muted);
    textRight(`Página ${i+1} de ${pages.length}`,right,29,9,normal,pal.muted);
  });
  return pdf.save();
}
