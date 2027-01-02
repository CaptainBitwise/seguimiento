import {formatMoney} from './engine.js';
import {productName, printableColumns, normalizeLayout, PRINT_COLUMN_LIMIT, PRINT_COLUMN_NOTICE, validateDocument, SIN_NOMBRE, clientOrDefault} from './projection-model.js';
import {buildFormatBlocks} from './format-model.js';
import {formatProjectionCell} from './number-format.js';

// Letter paper and the content box measured in the original Nautilus PDF.
const PAGE = [612, 792], LEFT = 57.447692, RIGHT = 567, WIDTH = RIGHT - LEFT;
const ASSET_DIR = 'assets/nautilus/';
const ICONS = {20:'datoscotizacion.png',33:'proteccion.png',43:'proteccionop.png',44:'proyeccion.png',46:'beneficios.png',47:'preguntas.png',52:'ahorro.png',29:'comentarios.png'};
export const PROJECTION_ROWS_PER_PAGE = 26;
// Versión de Nautilus contra la que están homologadas tarifas, reglas y proyecciones.
// Se imprime como referencia veraz, no como el sello «vr …» del ejecutable de GNP.
// Actualizar junto con cada auditoría de una versión nueva de Nautilus.
export const NAUTILUS_HOMOLOGADO = 'Cálculo homologado con Nautilus 3.1.11.14 (liberación 175)';

// Los seis tamaños tipográficos que emplea el formato original, medidos en
// puntos sobre cotizador-tra-Nautilus2.pdf. El original no usa ningún otro:
// cuerpo 9.397, títulos y etiquetas 9.806, infografía 7.763, notas 7.354,
// pie y glosario 6.537 y el destacado «¡Te doy un dato!» 13.891.
const T = {body:9.397, title:9.806, info:7.763, note:7.354, foot:6.537, callout:13.891};
// Interlineado medido en el encabezado de la tabla de proyección: el bloque
// se centra a 16.5 pt por encima de la primera fila, separa sus líneas 9.56 y
// la regla superior de la fila queda a 10.4 pt de su línea base.
const HEAD_LEAD = 9.56, HEAD_CENTER = 16.5, HEAD_RULE = 10.4;
// El borde naranja debe llegar al INICIO de la curva del asset, no al tramo
// inferior del logo. Posición cotejada sobre la primera hoja del original.
const HEADER_RULE_Y = 713.20, HEADER_ASSET_X = 410.801538;

// Geometría del banner «¡Te doy un dato!», medida punto por punto sobre
// cotizador-tra-Nautilus2.pdf (pt, origen abajo-izquierda). El papel ocupa
// x 431.469…558.031 y y 578.897…702.064; la cinta sobresale por la
// izquierda, llega al borde derecho de la caja y fija el suelo de la
// columna estrecha: junto a ella el texto no pasa de x 428.469.
const TK = {
  // Respeta una separación de ~21 pt respecto de la línea superior y de
  // ~10 pt respecto de la base del logo. No se modifica ningún texto del ticket.
  paperX: 431.469, paperW: 126.562, floor: 568.897, top: 692.064,
  ribbonX: 428.469, ribbonY: 547.280, ribbonW: 138.531, ribbonH: 21.617,
  iconX: 432.485, iconY: 660.770, iconW: 16.463, iconH: 14.550,
  titleX: 454.971, titleY: 664.096,
  textX: 452.561, textW: 98.5, line1: 648.299, lead: 8.3145, gap: 14.550,
  arrowX: 442.523, arrowW: 6.826, arrowH: 9.146, arrowDy: 2.910,
  srcRight: 555.3, srcY: 578.459, shadeTop: 683.750,
};
// La sombra derecha no es un bloque plano: es un degradado horizontal
// continuo (#ccc perdiendo opacidad hacia la derecha) muestreado cada
// 0.5 pt en el original, rematado arriba por una rampa vertical de 8.31 pt
// que arranca en blanco y alcanza la opacidad plena al llegar al cuerpo.
const SHADOW = [[558.850,559.600,.97],[559.600,560.000,.90],[560.000,560.600,.86],
  [560.600,561.100,.79],[561.100,561.750,.68],[561.750,562.300,.55],
  [562.300,563.000,.40],[563.000,563.700,.24],[563.700,564.350,.16],
  [564.350,565.000,.09],[565.000,565.750,.02]];
const SHADE = [.10,.30,.60,1];

// pdf-lib under-measures WinAnsi text vs how renderers rasterize it (~0.45%);
// padding keeps wrapped lines and right/center alignment inside RIGHT=567.
const pad = m => m * 1.006;

// El PDF de referencia emite todo su texto bajo una matriz `cm` anisotrópica
// (0.535384615 0 0 0.554285714, presente 420 veces en los streams): las
// corridas de glifos miden 0.840× y las alturas 0.888× respecto de Helvetica
// al tamaño declarado (medido letra por letra en cotizador-tra-Nautilus2.pdf:
// 35 corridas de la línea «Fecha…» con ratio estable 0.840; alturas 0.888).
// pdf-lib no deja emitir esa matriz alrededor de cada texto, así que se
// dibuja a tamaño×0.888 con Tz 94.6 — 0.888×0.946 = 0.840, la misma escala
// neta en ambos ejes.
const TEXT_Y = 0.888, TEXT_X = 0.946;
const textWidth = (font, text, size) => font.widthOfTextAtSize(text, size * TEXT_Y) * TEXT_X;

// El pie del formato original imprime el teléfono como "(22) 9450 2492"; el
// perfil lo guarda sólo con dígitos. Formato de presentación, nunca de valor.
function phoneText(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length === 10 ? `(${digits.slice(0, 2)}) ${digits.slice(2, 6)} ${digits.slice(6)}` : String(value ?? '');
}

export async function buildProjectionPdf(document, library) {
  validateDocument(document);
  const {snapshot, client, profile, projection, layout} = document;
  const {input, result} = snapshot;
  const con = input.product === 'con';
  const artId = {con: 14, cap: 17, tra: 7, trm: 7, dot: 10, pro: 12, pab: 20}[input.product];
  const productArt = con ? 'consolida/producto14.png' : `producto${artId}.png`;
  const benefitArt = `beneficioasegurado${artId}.png`;
  const {PDFDocument, StandardFonts, rgb, PDFOperator, PDFOperatorNames} = library || await import('../vendor/pdf-lib-1.17.1.esm.min.js');
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaBoldOblique || StandardFonts.HelveticaBold);
  const blue = rgb(0,.275,.506), ink = rgb(.2,.2,.2), gray = rgb(.651,.651,.651);
  const orange = rgb(.996,.439,.027), light = rgb(.961,.961,.961), border = rgb(.741,.741,.741), white = rgb(1,1,1);
  pdf.setTitle(`${productName(input.product)} - ${clientOrDefault(client)}`);
  pdf.setAuthor(profile?.full_name || '');
  // Source/catalog diagnostics belong in portal metadata, not on the proposal.
  const sections = buildFormatBlocks(document);
  if (!sections.length) throw new Error('El documento no contiene secciones con contenido.');
  if (con && sections.some(s=>s.id===44)) {
    if (projection?.product !== 'con' || !projection.rows?.length)
      throw new Error('Genera la proyección de Consolida antes de emitir el documento.');
    const selected = printableColumns(projection, layout);
    const numeric = value => {
      const text = String(value ?? '').trim().replace(/^\$/, '').replace(/,/g, '');
      return /^-?\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text));
    };
    if (!selected.length || projection.rows.some(row=>selected.some(c=>!numeric(row[c.id]))))
      throw new Error('La proyección de Consolida contiene cifras pendientes en las columnas seleccionadas.');
  }
  const images = new Map();
  async function asset(name) {
    if (images.has(name)) return images.get(name);
    let image = null;
    try {
      const base = globalThis.document?.baseURI ? new URL(ASSET_DIR, globalThis.document.baseURI).href : ASSET_DIR;
      const response = await fetch(base + name);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      image = await pdf.embedPng(await response.arrayBuffer());
    } catch {
      if (globalThis.document?.baseURI)
        throw new Error(`No se pudo cargar el gráfico original «${name}». Revisa assets/nautilus antes de generar el PDF.`);
      // Node verification has no same-origin asset server.
    }
    images.set(name, image);
    return image;
  }
  const sharedArt = ['logoprincipal.png','viviresincreible.png','gnplogo.png','title-original.png'];
  await Promise.all((con ? [...sharedArt,productArt,benefitArt,...Object.values(ICONS)] : [...sharedArt,
    'ticket-info-original.png','benefit-gradient-original.png','closeticket.png','bulletflecha.png','mesgratisFF.png','paloma.png',
    productArt,benefitArt,...Object.values(ICONS)]).map(asset));
  let page, y, floor=110;
  const date = new Intl.DateTimeFormat('es-MX', {day:'2-digit',month:'long',year:'numeric',timeZone:'America/Mexico_City'})
    .formatToParts(document.issuedAt ? new Date(document.issuedAt) : new Date());
  const part = type => date.find(p => p.type === type)?.value || '';
  const month = part('month');
  const issued = `${part('day')} / ${month.charAt(0).toUpperCase()+month.slice(1)} / ${part('year')}`;
  function image(name, x, bottom, width, height) {
    const item = images.get(name);
    if (item) page.drawImage(item, {x, y:bottom, width, height});
  }
  function draw(value, x, baseline, {size=T.body,font=regular,color=ink,align='left',width=0}={}) {
    const text = String(value ?? '');
    font.encodeText(text);
    const measured = pad(textWidth(font, text, size));
    page.drawText(text, {x:align === 'center' ? x+(width-measured)/2 : align === 'right' ? x+width-measured : x,
      y:baseline, size:size*TEXT_Y, font, color});
  }
  function wrap(value, width, size=T.body, font=regular) {
    const output = [];
    for (const paragraph of String(value ?? '').split('\n')) {
      font.encodeText(paragraph);
      let line = '';
      for (const word of paragraph.split(/\s+/)) {
        if (line && pad(textWidth(font, line+' '+word, size)) > width) {output.push(line); line='';}
        // Split only a single overlong token, never ordinary words.
        if (pad(textWidth(font, word, size)) > width) {
          for (const ch of word) {
            if (line && pad(textWidth(font, line+ch, size)) > width) {output.push(line); line='';}
            line += ch;
          }
        } else line += (line ? ' ' : '') + word;
      }
      output.push(line);
    }
    return output;
  }
  // El original justifica en el banner todas las líneas que no cierran un
  // párrafo: el sobrante (ancho de columna − medida natural) se reparte por
  // igual entre los espacios. Cada palabra se sitúa en su propia coordenada
  // para que la línea termine exactamente en el borde de la columna sin
  // depender de la métrica de espacios del visor.
  function justified(text, x, baseline, width, size, {font=regular, color=ink}={}) {
    const words = String(text ?? '').split(/\s+/).filter(Boolean);
    if (words.length < 2) return draw(text, x, baseline, {size, font, color});
    const extra = Math.max(0, width - textWidth(font, String(text), size)) / (words.length - 1);
    let cx = x;
    for (const word of words) {
      if (cx !== x) cx += textWidth(font, ' ', size) + extra;
      page.drawText(word, {x:cx, y:baseline, size:size*TEXT_Y, font, color});
      cx += textWidth(font, word, size);
    }
  }
  function newPage(first=false) {
    page = pdf.addPage(PAGE);
    // Escala horizontal de la matriz anisotrópica del original; el fake de
    // tests no expone pushOperators y el navegador nunca llega a este punto.
    // El argumento va como cadena: PDFOperator.sizeInBytes() suma `arg.length`
    // de los args que no son PDFObject — con un número JS eso es `undefined`
    // → NaN → el content stream se serializa vacío (página en blanco).
    if (page.pushOperators && PDFOperator)
      page.pushOperators(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [String(100*TEXT_X)]));
    draw(`Fecha de expedición: ${issued}`, 57.046154, 724.397143, {size:T.body});
    image('logoprincipal.png',HEADER_ASSET_X,702.364286,156.198462,49.885714);
    // En el PNG, la curva inicia ~10.8 pt por encima de su base. La regla
    // debe terminar justo en ese inicio: la V5 la dibujaba demasiado abajo
    // y dejaba un hueco visible antes de la diagonal. La opacidad reproduce
    // el naranja tenue del trazo de Nautilus sin añadir colores ajenos.
    page.drawLine({start:{x:first?59:45,y:HEADER_RULE_Y},end:{x:HEADER_ASSET_X,y:HEADER_RULE_Y},
      thickness:.45,color:orange,opacity:.62});
    if (first) {
      // Se prolonga la altura del marco para mantener su anclaje inferior
      // intacto aunque el borde superior se eleve 10.8 pt.
      if(page.drawSvgPath)page.drawSvgPath('M 14 0 Q 0 0 0 14 L 0 610 Q 0 624 14 624',
        {x:45,y:HEADER_RULE_Y,borderColor:orange,borderWidth:.45,borderOpacity:.62});
      else page.drawLine({start:{x:45,y:HEADER_RULE_Y-14},end:{x:45,y:89},thickness:.45,color:orange,opacity:.62});
    }
    y = first ? 703.611429 : 697.5;
  }
  function ensure(height) {if (y-height < floor) newPage();}
  function paragraph(value, {width=WIDTH,size=T.body,font=regular,color=ink,leading=size+2,x=LEFT,gap=5,align='left'}={}) {
    const lines = wrap(value, width, size, font);
    ensure(lines.length*leading+gap);
    for (const line of lines) {draw(line, x, y-size, {size,font,color,align,width}); y-=leading;}
    y -= gap;
  }
  // El formato original pinta la viñeta de Observaciones como un círculo
  // vectorial (Ø≈2pt en x=68.49) y arranca el texto en x=74.312308; no emite
  // el glifo «•». Geometría medida en original-layout.json.
  const OBS_X = 74.312308, OBS_W = RIGHT - OBS_X;
  function bulletParagraph(value, {size=T.note,leading:lead=7.9,gap=1}={}) {
    const lines = wrap(value, OBS_W, size, regular);
    ensure(lines.length*lead+gap);
    for (let i = 0; i < lines.length; i++) {
      const baseline = y - size;
      if (i === 0) page.drawCircle({x:68.49, y:baseline + size*0.30555, size:size*0.13415, color:ink});
      draw(lines[i], OBS_X, baseline, {size});
      y -= lead;
    }
    y -= gap;
  }
  function sectionHeader(title, id) {
    ensure(24);
    const h = 16.5;
    if (images.get('title-original.png')) image('title-original.png', LEFT, y-h, WIDTH, h);
    else page.drawRectangle({x:LEFT,y:y-h,width:WIDTH,height:h,color:blue});
    if(page.drawSvgPath) {
      page.drawSvgPath('M 0 0 H 8.25 A 8.25 8.25 0 0 0 0 8.25 Z',{x:LEFT,y,color:white});
      page.drawSvgPath('M 0 8.25 A 8.25 8.25 0 0 0 8.25 16.5 H 0 Z',{x:LEFT,y,color:white});
    }
    image(ICONS[id], LEFT+7, y-h+1, 16, 16);
    draw(String(title).toUpperCase(), LEFT+28.107693, y-h+5.567143, {size:T.title,font:bold,color:white});
    y -= h+5;
  }
  function coverageTable(optional=false) {
    const amparadas = new Set([8,10,11,16]);
    const rows = optional ? result.coverages.filter(c => !c.seleccionada && c.disponible) : result.rows;
    const values = rows.map(row => [row.nombre, (con ? row.sinSa : amparadas.has(row.id)) ? 'Amparada' : row.sa != null ? formatMoney(row.sa) : '—',
      con && row.prima == null ? '—' : formatMoney(row.prima)]);
    // Profesional Abuelos no lleva Seguridad en Vida ni Últimos Gastos (Nautilus 3.1.11.14).
    if (!optional && input.product !== 'pab') {
      const cap = input.product === 'cap';
      for (const [days,label] of [[265,cap?'Anticipo por Enfermedad en Fase Terminal*':'Seguridad en Vida*'],[60,cap?'Anticipo Inmediato al Fallecimiento*':'Cláusula de Últimos Gastos*']])
        values.push([label,input.product==='dot'?'Amparada':formatMoney(Math.round(Math.min(.3*Number(input.sa),days*123.22*30))),'Sin Costo']);
    }
    // Mantener columnas, importes y orden del original. El pequeño respiro
    // antes y después del encabezado facilita leer las coberturas sin tocar
    // las posiciones relativas de sus números ni la proyección posterior.
    y-=2;
    table([optional?'Coberturas Opcionales':'Coberturas Contratadas','Suma Asegurada','Aportación'], values,
      {widths:[320.427692,88.74,100.384616],size:T.body,leading:11.224286,firstLeft:true});
    y-=2;
  }
  function table(headers, rows, {widths=headers.map(() => WIDTH/headers.length),size=T.body,leading=11.224285714,firstLeft=false,rowBaseline=null,bandLines=3}={}) {
    const starts = widths.map((_,i) => LEFT+widths.slice(0,i).reduce((a,b) => a+b,0));
    const head = headers.map((v,i) => wrap(v,widths[i]-8,size,italic));
    const headLines = Math.max(...head.map(lines => lines.length));
    // El original ancla el encabezado a la primera fila en vez de dejar que
    // herede el flujo de la página: así la tabla no se desplaza cuando cambia
    // el contenido de arriba (es el origen del desfase de 6 pt medido).
    const anchored = rowBaseline!==null;
    // Un título con más líneas que la banda original baja la tabla esas líneas en
    // vez de encimarse con la nota y la primera fila.
    const extraHead = anchored ? Math.max(0,headLines-bandLines)*HEAD_LEAD : 0;
    if (anchored) rowBaseline -= extraHead;
    const hh = anchored ? headLines*HEAD_LEAD+6 : headLines*(size+1)+5;
    ensure(hh+leading+3);
    head.forEach((cells,c) => cells.forEach((line,i) => {
      const baseline = anchored ? rowBaseline+HEAD_CENTER+extraHead/2+((headLines-1)/2-i)*HEAD_LEAD
                                : y-size-i*(size+1);
      draw(line,starts[c]+4,baseline,{size,font:italic,color:blue,align:firstLeft&&c===0?'left':'center',width:widths[c]-8});
    }));
    y -= hh;
    if (anchored) {
      page.drawLine({start:{x:LEFT,y:rowBaseline+HEAD_RULE},end:{x:RIGHT,y:rowBaseline+HEAD_RULE},thickness:.6,color:border});
      y = rowBaseline+size+1;
    } else {
      page.drawLine({start:{x:LEFT,y},end:{x:RIGHT,y},thickness:.6,color:border});
    }
    for (let index=0; index<rows.length; index++) {
      const lines = rows[index].map((value,c) => wrap(value??'—',widths[c]-8,size,regular));
      // El paso de fila lo fija el interlineado (11.224285714 en el original);
      // sólo una celda con más de una línea ensancha la fila.
      const wrapped = Math.max(...lines.map(ls=>ls.length));
      const rh = Math.max(leading,(wrapped-1)*(size+1)+leading);
      ensure(rh);
      if (index%2===1) page.drawRectangle({x:LEFT,y:y-rh,width:WIDTH,height:rh,color:light});
      lines.forEach((ls,c) => ls.forEach((line,i) => draw(line,starts[c]+4,y-size-1-i*(size+1),
        {size,align:firstLeft&&c===0?'left':'center',width:widths[c]-8})));
      y -= rh;
    }
    y -= 5;
  }
  function quoteData(section) {
    if (con) ensure(175);
    sectionHeader(section.name,20);
    let x=LEFT+12;
    for (const block of section.blocks) {
      if (block.kind==='title') continue;
      if (block.kind==='subhead') {
        if (x!==LEFT+12) y-=16;
        draw(block.text, LEFT+12, y-9, {size:T.title,color:orange,font:bold});
        y-=22; x=LEFT+12;
      } else {
        const label = block.kind==='pair' ? block.label : block.text.split(':')[0]+':';
        const value = block.kind==='pair' ? block.value : block.text.slice(block.text.indexOf(':')+1).trim();
        const lw=textWidth(italic,label,T.title)+4, vw=Math.max(44,textWidth(bold,value,T.title)+12);
        if (x+lw+vw>RIGHT) {x=LEFT+12; y-=16;}
        draw(label,x,y,{size:T.title,font:italic});
        page.drawRectangle({x:x+lw,y:y-2,width:vw,height:12,color:light});
        draw(value,x+lw,y,{size:T.title,font:bold,color:blue,align:'center',width:vw});
        x+=lw+vw+15;
      }
    }
    y-=24;
  }
  function ticket(section) {
    // El papel es blanco sobre página blanca: sólo lo dibuja para tapar lo
    // que fluya por debajo; el borde lo aporta la sombra de la derecha.
    page.drawRectangle({x:TK.paperX, y:TK.floor, width:TK.paperW, height:TK.top-TK.floor, color:white});
    const shade = rgb(.8,.8,.8);
    const step = (TK.top - TK.shadeTop) / SHADE.length;
    for (const [x0, x1, alpha] of SHADOW) {
      page.drawRectangle({x:x0, y:TK.floor, width:x1-x0, height:TK.shadeTop-TK.floor, color:shade, opacity:alpha});
      SHADE.forEach((k, i) => page.drawRectangle({x:x0, y:TK.top-(i+1)*step,
        width:x1-x0, height:step, color:shade, opacity:alpha*k}));
    }
    image('closeticket.png', TK.ribbonX, TK.ribbonY, TK.ribbonW, TK.ribbonH);
    image('ticket-info-original.png', TK.iconX, TK.iconY, TK.iconW, TK.iconH);
    draw(section.blocks[0]?.text||'', TK.titleX, TK.titleY, {size:T.callout, font:bold, color:orange});
    const bullets = section.blocks.slice(1).filter(b => !/^Fuente:/.test(b.text));
    const source = section.blocks.slice(1).find(b => /^Fuente:/.test(b.text));
    let baseline = TK.line1;
    bullets.forEach((block, index) => {
      if (index) baseline -= TK.gap;
      image('bulletflecha.png', TK.arrowX, baseline - TK.arrowDy, TK.arrowW, TK.arrowH);
      const lines = wrap(block.text, TK.textW, T.info, regular);
      lines.forEach((line, i) => {
        const at = baseline - i * TK.lead;
        // La última línea de cada párrafo queda a la izquierda, sin justificar.
        if (i < lines.length - 1) justified(line, TK.textX, at, TK.textW, T.info);
        else draw(line, TK.textX, at, {size:T.info});
      });
      baseline -= (lines.length - 1) * TK.lead;
    });
    if (source) draw(source.text, TK.srcRight - 60, TK.srcY, {size:T.foot, align:'right', width:60});
  }
  const projectionSection=sections.find(s=>s.id===44);
  newPage(true);
  // Consolida's three native paragraphs and long AMAFORE citation do not fit
  // the cap/tra ticket. Flow them at full width instead of clipping the text.
  const ticketSection=con ? null : sections.find(s=>s.id===41);
  // El ticket se pinta al terminar la primera hoja para que quede «por
  // encima» de todo lo que fluya a su lado (pedido del usuario). Mientras
  // tanto, la columna de introducción sólo se estrecha mientras el texto
  // queda junto al ticket: su fondo es el borde inferior de la cinta.
  const firstPage=page;
  const ticketFloor=TK.ribbonY;
  const introWidth=ticketSection?WIDTH-138:WIDTH;
  let coverageFootnote='';
  for (const section of sections.filter(s=>s.id!==44&&(con||s.id!==41))) {
    if (section.id===20) {quoteData(section); continue;}
    if ([53,16,18].includes(section.id)) {
      if(section.id===53) {
        // Sin nombre capturado el saludo queda sólo en «Apreciable».
        if(!String(client||'').trim()) {draw(SIN_NOMBRE,LEFT,y-T.body,{size:T.body});y-=14.55;continue;}
        const label='Apreciable: ', size=T.body;
        draw(label,LEFT,y-size,{size});
        const x=LEFT+textWidth(regular,label,size);
        const names=wrap(client,introWidth-(x-LEFT),T.title,italic);
        names.forEach((line,i)=>draw(line,x,y-size-i*10.4,{size:T.title,font:italic,color:orange}));
        y-=14.55+(names.length-1)*10.4;
      } else for (const block of section.blocks) paragraph(block.text,{width:introWidth,size:T.body,leading:9.977143,gap:4.157143});
      if(section.id===18) {
        const banner=images.get(productArt);
        if(banner) {const h=32,w=h*banner.width/banner.height; image(productArt,LEFT+(introWidth-w)/2,y-h,w,h);y-=h+8;}
      }
      continue;
    }
    if(section.id===19) y-=3; // Respiro entre el logotipo del producto y la explicación.
    // Consolida fluye en varias hojas: la tabla de coberturas y el arte de beneficios no se
    // separan de su título.
    if(con&&section.id===33) ensure(95+(result.rows.length+2)*11.224286);
    if(con&&section.id===46) {const art=images.get(benefitArt);if(art) ensure(30+WIDTH*art.height/art.width);}
    for (const block of section.blocks) {
      if(block.kind==='title') sectionHeader(block.text,section.id);
      else if(block.kind==='dynamic') {if(block.name==='coverages')coverageTable();else if(block.name==='optional')coverageTable(true);}
      else if(block.kind==='table') table(block.headers,block.rows.map(r=>r.cells));
      else if(block.kind==='pair') paragraph(`${block.label} ${block.value}`);
       else if(section.id===33&&block.text?.startsWith('* ')) coverageFootnote=block.text;
      else if(section.id===33&&block.kind==='note') paragraph(block.text,{size:T.title,font:italic,color:blue,align:'center',gap:10});
       else if(!con&&section.id===33&&block.text?.startsWith('Además, si realizas tu pago')) {
        paragraph(block.text,{x:LEFT+40,width:WIDTH-170,size:T.body,leading:10,gap:8});
        image('mesgratisFF.png',RIGHT-160,y+2,108.415385,33.257142);
        draw('¡UN MES GRATIS!',RIGHT-145,y+16,{size:T.body,font:bold});
      }
      else if(section.id===33&&/^¡Un mes gratis!$/i.test(block.text||'')) continue;
       else if(!con&&section.id===19) {
        // En el original la descripción y sus viñetas envuelven en la columna
        // angosta junto al ticket: la primera barra termina en
        // LEFT+introWidth y sólo las viñetas que ya pasan del ticket vuelven
        // al ancho completo de la hoja.
        const w=ticketSection&&y>ticketFloor?introWidth:WIDTH;
        if(block.kind==='bullet') {
          // Una viñeta más larga que la barra (Profesional) envuelve y la barra crece;
          // las de una línea se dibujan exactamente igual que antes.
          const lines=wrap(block.text,w-45,T.body,regular),extra=(lines.length-1)*9.977143;
          ensure(20+extra);
          image('benefit-gradient-original.png',LEFT,y-17.25-extra,w,17.25+extra);
          image('bulletflecha.png',LEFT+20,y-13,8,10);
          lines.forEach((line,i)=>draw(line,LEFT+35,y-11-i*9.977143,{size:T.body}));y-=22+extra;
        } else paragraph(block.text,{width:w,size:T.body,leading:9.977143});
      } else paragraph(block.kind==='bullet'?'• '+block.text:block.text,{size:T.body,leading:9.977143});
    }
    if(section.id===46&&benefitArt){const name=benefitArt,art=images.get(name);if(art){const h=WIDTH*art.height/art.width;ensure(h);image(name,LEFT,y-h,WIDTH,h);y-=h+5;}}
    y-=4;
  }
  if(coverageFootnote)draw(coverageFootnote,LEFT,102,{size:T.foot});
  if(ticketSection){const restore=page;page=firstPage;ticket(ticketSection);page=restore;}
  if(projectionSection) {
    if(!projection?.rows?.length) throw new Error('Genera la proyección de esta cotización antes de emitir el documento.');
    const selected=printableColumns(projection,layout);
    const normalized=normalizeLayout(projection.columns,layout);
    const notes=projectionSection.blocks.filter(b=>b.kind==='bullet');
    const headerNote=projectionSection.blocks.find(b=>b.kind==='note')?.text||'';
    const rate=projectionSection.blocks.find(b=>b.kind==='line'&&b.text.startsWith('Tasa'))?.text||'';
    // Nautilus dibuja la nota de aportaciones como segunda línea alineada a la
    // derecha; Capitaliza conserva su flujo actual hasta su homologación.
    const rateFootnote=input.product!=='cap'?projectionSection.blocks.find(b=>b.kind==='line'&&b.text.startsWith('*Sólo aplica'))?.text||'':'';
    const glossary=projectionSection.blocks.find(b=>b.kind==='line'&&b.text.includes('• '))?.text||'';
    for(let offset=0;offset<projection.rows.length;offset+=PROJECTION_ROWS_PER_PAGE) {
      newPage(); sectionHeader(projectionSection.name,44);
      paragraph(headerNote,{font:italic,color:blue,size:T.title,align:'center',leading:10.4,gap:12});
      if(normalized.order.length-normalized.hidden.length>PRINT_COLUMN_LIMIT)paragraph(PRINT_COLUMN_NOTICE,{size:T.foot,gap:4});
      const canonicalWidths={'Año':31.32,'Edad':35.335384,'Prima Anual':50.593847,'Protección Contratada':81.110769,
        'Prima Anual Acumulada':87.133846,'% Recuperación sobre Prima Total':123.673846,'Valor en Efectivo Proyectado':100.786154,'% Recuperación sobre Prima Básica':123.673846};
      const weights=selected.map(c=>canonicalWidths[c.label]||80);
      const total=weights.reduce((a,b)=>a+b,0);
      table(selected.map(c=>c.label),projection.rows.slice(offset,offset+PROJECTION_ROWS_PER_PAGE)
        .map(row=>selected.map(c=>formatProjectionCell(c.label,row[c.id]??'—'))),
        {widths:weights.map(w=>WIDTH*w/total),size:T.body,leading:11.224285714,...(input.product==='cap'?{rowBaseline:609.648572,bandLines:2}:{rowBaseline:614.648572})});
      // Rates, observations and glossary repeat on every original projection sheet.
       y=con?280:255; floor=con?104:88;
      let scale=1;
      const annotationHeight=()=> (rate?wrap(rate,WIDTH,T.note*scale,italic).length*(rateFootnote?7.9:9)*scale+(rateFootnote?1:7):0)+
        (rateFootnote?wrap(rateFootnote,WIDTH,T.note*scale,italic).length*7.9*scale+1:0)+15+4+
        notes.reduce((h,n)=>h+wrap(n.text,OBS_W,T.note*scale).length*7.9*scale+1,0)+
        (glossary?wrap(glossary.replace(/^• /gm,''),WIDTH,T.foot*scale).length*6.65*scale:0);
      while(annotationHeight()>y-floor&&scale>.65)scale-=.025;
      if(annotationHeight()>y-floor)throw new Error('Las observaciones y el glosario exceden el espacio del formato original. Selecciona menos columnas.');
      if(rate)paragraph(rate,{size:T.note*scale,font:italic,color:blue,align:'right',leading:(rateFootnote?7.9:9)*scale,gap:rateFootnote?1:7});
      if(rateFootnote)paragraph(rateFootnote,{size:T.note*scale,font:italic,color:blue,align:'right',leading:7.9*scale,gap:1});
      // Recuadro de Observaciones medido en cotizador-tra-Nautilus2.pdf: anillo
      // gris #a6a6a6 de 1.247 pt con radio 20.077 (interior 18.83), la etiqueta
      // queda fuera arriba a 2.49 pt de su línea base y el glosario fuera
      // abajo. Se rellena el interior en blanco antes de escribir para que el
      // texto quede encima, como en el original.
      if(notes.length) {
        const ring=1.247, radius=20.077;
        const boxTop=y-8-2.49*scale;
        const lines=notes.reduce((h,n)=>h+wrap(n.text,OBS_W,T.note*scale).length,0);
        const boxBottom=(y-15)-1.647*scale-(lines-1)*7.9*scale-15.264*scale;
        const h=boxTop-boxBottom;
        const rounded=(w,hh,r)=>`M ${r} 0 H ${w-r} A ${r} ${r} 0 0 1 ${w} ${r} V ${hh-r} A ${r} ${r} 0 0 1 ${w-r} ${hh} H ${r} A ${r} ${r} 0 0 1 0 ${hh-r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
        if(page.drawSvgPath) {
          page.drawSvgPath(rounded(WIDTH,h,radius),{x:LEFT,y:boxTop,color:gray});
          page.drawSvgPath(rounded(WIDTH-2*ring,h-2*ring,radius-ring),{x:LEFT+ring,y:boxTop-ring,color:white});
        } else page.drawRectangle({x:LEFT,y:boxBottom,width:WIDTH,height:h,color:white,borderColor:gray,borderWidth:ring});
      }
      draw('Observaciones',LEFT,y-8,{size:T.title,font:bold,color:orange});y-=15;
      for(const note of notes)bulletParagraph(note.text,{size:T.note*scale,leading:7.9*scale,gap:1});
      y-=4;
      if(glossary)paragraph(glossary.replace(/^• /gm,''),{size:T.foot*scale,leading:6.65*scale,gap:0});
      floor=110;
    }
  }
  const pages=pdf.getPages();
  pages.forEach((sheet,i)=>{
    page=sheet;
    page.drawLine({start:{x:LEFT-12,y:90},end:{x:RIGHT,y:90},thickness:.45,color:orange,opacity:.62});
    draw('Las cantidades se encuentran expresadas de acuerdo a la moneda de cotización',53.030769,78.792857,{size:T.info});
    const xs=[53.030769,293.953846,426.461538], ws=[200.769231,80.307692,140.538462];
    ['Atentamente tu Asesor Profesional de Seguros:','Teléfono:','Correo Electrónico:'].forEach((label,c)=>draw(label,xs[c],70.478572,{size:T.note,font:italic}));
    [profile?.full_name||'',phoneText(profile?.phone),profile?.email||''].map(value=>String(value)).forEach((value,c)=>{
      let size=T.body;
      while(size>4.5&&textWidth(regular,value,size)>ws[c])size-=.25;
      draw(value,xs[c],60.085715,{size});
      page.drawRectangle({x:xs[c],y:55.928572,width:ws[c],height:1.247143,color:ink});
    });
    image('viviresincreible.png',53.030769,39.3,85.126154,9.977143);
    image('gnplogo.png',518.413846,34.727143,48.586154,19.122857);
    // El identificador de versión de Nautilus («vr 3.1.11.11 - 40924») pertenece
    // a ese ejecutable y el portal no puede atribuírselo (no fingir emisión de
    // Nautilus). En su lugar, el pie dice con qué versión está homologado el cálculo.
    draw(NAUTILUS_HOMOLOGADO,53.030769,28.491429,{size:T.foot});
    draw(`Página ${i+1}/${pages.length}`,RIGHT-120,28.491429,{size:T.foot,align:'right',width:120});
  });
  return pdf.save();
}
