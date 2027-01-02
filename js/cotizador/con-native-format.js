// Product 14 / need 6 / Flexible format 1. Transcribed from the retained native
// HTML, not from product 7 or a sales brochure. Hashes identify the source bytes.
import {PRODUCTS_CON} from './data-consolida.js';
import {CONSOLIDA_SCENARIOS, formatRate} from './scenario-catalog.js';
import {formatMoney} from './engine.js';

export const CON_FORMAT_SOURCES = {
  'f1_s53_c506.html':'e671333ce6f7fca976e79b9ae9227369296807c4c4c379292e3bb6cdf7b39e09',
  'f1_s16_c641.html':'49ed9b093166002e57c20647024e52f8fd1b2bbf5f4865cd937028fa94fe0bf8',
  'f1_s18_c642.html':'f0740ab1e85f184ec5f28192065df6a9968039efb1699ebe323dc6c428fa4868',
  'f1_s19_c509.html':'f0a9ba628ff528b1431c7fa36d4ad89ae986a0ab67ac9204b570a9721ed97249',
  'f1_s20_c510.html':'d9618740cfe0ff7354ddaf956370a8509c63c89bd2f90189809a2fb2c9301601',
  'f1_s33_c203.html':'e14a676e95de01145f1e920c656ed9f5a09ca50bfa503ac3633e28e31df09f85',
  'f1_s41_c508.html':'ae5dee1baa922e1323b04d8ab45938d30ca431a9d41f78b142742fe7810178db',
  'f1_s43_c513.html':'0a63f32d197735f1c1febe36aed931b164e5c27c939c36021ba1e5692e61cdab',
  'f1_s44_c512.html':'ea1c4da5148a304e5c8f914f9d3a949bbf79f773c9b5b729581cc8bbb0a9da75',
  'f1_s47_c514.html':'48d6facb0de3b987245f82a7df1f7b0788db6511b098bb9f0d69626577e39398',
  'f1_s29_c516.html':'1d7a9f54c7b643548aec0a3c5b5ee62ad512387d03e2e7d6b0124cb3a161704c',
  'f1_s55_c772.html':'eed0a5908467804318e7999c0b41d58e3fed906fcf7221aee222bbbe6fbba867',
  'f1_s54_c754.html':'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  'f1_s46_c515.html':'634e1f8b44d56a21d1a56bde7329626917cb339b227f69b373df71e528fd74d2',
};
// The retained resource has a CSS filename but contains native jsFormatos/QML.
// It confirms shared placeholder wording for Consolida, not just for Trasciende.
export const CON_NATIVE_HELPER_SOURCE = {
  file:'4325326_qcompress_formatoFlexibleMac.css',
  sha256:'840d9f17368ab92a5cb87e1761790cb71a1984fc4137878255662b71089f5bfd',
  protectionLines:[6182,6192],projectionHeaderLines:[6258,6271],
};
export const CON_NATIVE_RATE_SOURCE = {
  file:'inf_031_0x413811_inflateSync.txt',
  sha256:'b16f7067830a7a16dd115e31a17a433c7b9db7b561ba05790fe234d9d9865710',
  predefinedLines:[1128,1137],customLines:[1138,1146],
};

const line = text => ({kind:'line', text});
const head = text => ({kind:'head', text});
const pair = (label,value) => ({kind:'pair',label,value});
const bullet = text => ({kind:'bullet',text});

export const CON_NATIVE_BLOCKS = {
  53:[line('Apreciable: |NOMBRE|')],
  16:[
    line('Ahora es el mejor momento para determinar el rumbo de tu vida, las posibilidades económicas que tendrás a tu retiro y planear cómo quieres vivir.'),
    line('La única manera de garantizar tu libertad en la edad de retiro es ahorrando y entre más pronto comiences, ¡mejor!'),
  ],
  18:[line('En GNP agradecemos tu preferencia y te felicitamos porque hoy, estás dando el primer paso para garantizar el mejor retiro, con el apoyo de:')],
  19:[
    line('Un aliado que te permite construir un ahorro garantizado para tu retiro y maximizar tu patrimonio mediante una estrategia fiscal, ofreciéndote:'),
    bullet('La certeza de que a los 65 años de edad recibirás el ahorro que planeaste para tu retiro'),
    bullet('Ofrece importantes beneficios fiscales:'),
    bullet('Tendrás la posibilidad de deducir de impuestos tus aportaciones durante el periodo de ahorro.¹'),
    bullet('El ahorro se recibe sin retención de impuestos.²'),
    bullet('Maximizar tu ahorro a través de aportaciones adicionales o reinvirtiendo tu devolución de impuestos.'),
    bullet('¡Costos preferenciales! Reconociendo tu edad, género y estado de salud.'),
    line('¹ Tope de Ley de acuerdo al art 151 Fracc V y/o art 185 de la LISR'),
    line('² Aplica tope de Ley de la LISR Art 93 Fracc IV, Fracc XXI y del Reglamento de LISR Art 173. En el caso de dólares el monto se entregará en Moneda Nacional al Tipo de Cambio vigente a la fecha de pago.'),
  ],
  20:[
    head('Datos de cotización'),{kind:'subhead',text:'Especificaciones del plan'},
    pair('Protección:','|PROTECCION|'),pair('Moneda:','|MONEDA|'),
    pair('Plazo:','|PLAZOSELECCIONADO|'),pair('Plazo de pago:','|PLAZO_REAL_SIN_PREFIJO|'),
    pair('Inflación:','|INFLACION|%'),pair('Cobertura:','|COBERTURA|'),
    pair('|LABELEDADDESCUENTO|:','|EDADEQUIVALENTE|'),
    {kind:'subhead',text:'Solicitante 1'},pair('Edad:','|EDADSOL| años'),
    pair('Hábito:','|HABITOSOL|'),pair('Sexo:','|SEXOSOL|'),pair('Riesgo:','|RIESGOSOL|'),
  ],
  33:[
    line('Con |PRODUCTO|, realizando una aportación de |PRIMA| |MONEDAPROTECCION| |PERIODICIDAD|, durante |PLAZO_REAL_SIN_PREFIJO| obtienes...'),
    head('Protección contratada'),{kind:'dynamic',name:'coverages'},
    {kind:'note',text:'|ACLARACIONESPROTECCIONCONTRATADA|'},
    line('* La indemnización mostrada en el estudio para estas coberturas, considera para su cálculo el salario mínimo vigente en la Ciudad de México y/o un supuesto de tipo de cambio.'),
  ],
  41:[
    head('¡Te doy un dato!'),
    line('El 62% de los mexicanos no ahorra para su retiro.'),
    line('El 80% de los adultos mayores no cuentan con ingresos fijos.'),
    line('De los adultos en edad de retiro, el 41% debe continuar trabajando para tener un sustento.'),
    line('Fuente: AMAFORE, Encuestas, ¿Cómo se preparan los mexicanos para su futuro? 2014 / Situación que enfrentan las personas en edad de retiro, 2013.'),
  ],
  43:[
    head('Complementa tu Protección'),line('Además podrás complementar tu protección con:'),
    line('|ProteccionOpcionalComentarios|'),{kind:'dynamic',name:'optional'},
  ],
  44:[
    head('Proyección'),{kind:'note',text:'|LEYENDAENCABEZADOPROYECCION|'},
    {...line('Tasa de Interés* |TasaInteres|% / Tasa de Inflación |INFLACION|%'),when:'|CON_RATE_AVAILABLE|'},
    {...line('*Sólo aplica para aportaciones adicionales'),when:'|CON_RATE_AVAILABLE|'},
    bullet('Las cantidades del presente estudio están expresadas de forma anual, en |MONEDAPROTECCION|.'),
    bullet('Este estudio es una simulación basada en expectativas de interés de los instrumentos financieros que estamos autorizados a emplear. De tal manera que las tasas utilizadas pueden variar (Art. 34 frac. III y IV, cap. II No. V L.G.I.S.M.S.).'),
    bullet('En caso de retiro o vencimiento del plan, aplicará la retención de impuestos correspondiente conforme a la Ley del Impuesto Sobre la Renta (LISR) vigente.'),
    bullet('La presente cotización tiene una vigencia de 15 días naturales a partir de la fecha de expedición, salvo en caso de que los documentos que la acompañan y conforman la oferta del seguro, mencionen explícitamente una fecha de vigencia.'),
    bullet('En ningún caso se entenderá que esta cotización es una póliza de seguro por lo que puede haber variaciones por redondeo.'),
    bullet('GNP requerirá al solicitante las pruebas necesarias para la valoración del riesgo, conforme a sus políticas vigentes de suscripción al momento de la solicitud. Las cuales varían de acuerdo a la edad y suma asegurada solicitada.'),
    line('|DescripcionProyeccion|'),
  ],
  47:[
    head('Preguntas frecuentes'),
    line('¿Por qué adquirir un Seguro de Vida con GNP?'),
    line('Grupo Nacional Provincial (GNP) es una aseguradora mexicana con más de 120 años de experiencia y solidez en el mercado nacional, cuya misión es satisfacer las necesidades de protección, previsión financiera y servicios de salud de la sociedad mexicana.'),
    line('¿Qué beneficios obtengo al ahorrar a través de un seguro?'),
    line('Entre los principales se encuentran:'),
    bullet('Valores garantizados por contrato'),bullet('Flexibilidad para programar los pagos'),
    bullet('Entrega de beneficios SIN retención de impuestos, cumpliendo los requisitos que la LISR establece'),
    bullet('El respaldo financiero a tus seres queridos en caso de que llegaras a faltar'),
    line('¿Cómo reciben la Suma Asegurada los beneficiarios?'),
    line('Puede ser en una sola exhibición o a través de un Fideicomiso, GNP cuenta con distintas opciones en Fideicomisos para cumplir tus instrucciones de forma segura y confiable, ¡sin costo de apertura!'),
    line('Todos los valores se entregan en Moneda Nacional y se actualizan con base en la inflación y en dólares de acuerdo al Tipo de Cambio vigente a la fecha de pago.'),
    line('¿Qué pasa si no puedo continuar con el pago del plan?'),line('Tenemos alternativas para ti:'),
    bullet('Podrás mantener la protección contratada, ajustando el plazo de tu póliza, o bien'),
    bullet('Actualizar tu protección a través de un nuevo plan que se ajuste a tus necesidades y respetando tu antigüedad con GNP'),
  ],
  29:[head('Comentarios adicionales'),line('|COMENTARIOSADICIONALES|')],
  55:[
    {...head('Distribución de la Prima de Retiro'),when:'|DPP_AVAILABLE|'},
    {...pair('Prima de retiro:','|DPP_PRIMA_RETIRO|'),when:'|DPP_AVAILABLE|'},
    {kind:'table',when:'|DPP_AVAILABLE|',headers:['','Porcentaje','Monto'],rows:[
      {cells:['Art 93 (No deducible)','|DPP_ART93_PORCENTAJE|','|DPP_ART93_MONTO|']},
      {cells:['Art 151 fracc. V LISR','|DPP_ART151_PORCENTAJE|','|DPP_ART151_MONTO|']},
      {cells:['Art 185 LISR','|DPP_ART185_PORCENTAJE|','|DPP_ART185_MONTO|']},
    ]},
  ],
  // Native section 54 is empty. 46 is its title plus beneficioasegurado14.png, drawn by the PDF.
  // Neither may borrow another product's content.
  54:[],46:[head('Beneficios de estar asegurado')],
};

// Optional, already-calculated native distribution; the renderer never computes
// fiscal amounts from percentages or repurposes a deductible projection column.
// Schema: {primaRetiro:number, art93:{porcentaje,monto}, art151:{...}, art185:{...}}.
function distributionValues(value) {
  if (!value) return {'|DPP_AVAILABLE|':'none'};
  const parts = ['art93','art151','art185'].map(key => value[key]);
  const valid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!valid(value.primaRetiro) || parts.some(p => !p || !valid(p.porcentaje) || p.porcentaje>100 || !valid(p.monto)))
    throw new Error('La distribución de la prima de retiro está incompleta.');
  if (Math.abs(parts.reduce((n,p)=>n+p.porcentaje,0)-100)>.005 ||
      Math.abs(parts.reduce((n,p)=>n+p.monto,0)-value.primaRetiro)>1)
    throw new Error('La distribución de la prima de retiro no coincide con su total.');
  const values = {'|DPP_AVAILABLE|':'inline','|DPP_PRIMA_RETIRO|':formatMoney(value.primaRetiro)};
  parts.forEach((p,i) => {
    const key = ['ART93','ART151','ART185'][i];
    values[`|DPP_${key}_PORCENTAJE|`] = `${formatRate(p.porcentaje)}%`;
    values[`|DPP_${key}_MONTO|`] = formatMoney(p.monto);
  });
  return values;
}

export function consolidaPlaceholders(document, base) {
  const input = document.snapshot.input;
  const plan = PRODUCTS_CON.planes.find(p => p.id === Number(input.plan));
  const term = plan?.id === 1 ? 65-Number(input.edad) : ({3:5,4:10,5:15,6:20})[plan?.id];
  const captured = n => n !== '' && n != null && Number.isFinite(Number(n));
  const inflation = captured(input.inflacion) ? Number(input.inflacion) : null;
  const real = captured(input.tasaReal) ? Number(input.tasaReal) : null;
  const native = CONSOLIDA_SCENARIOS.find(s => s.inflation===inflation && s.real===real);
  const custom = document.scenario;
  // The snapshot carries the native JSON TasaNominal: catalog value for
  // predefined scenarios, full combined rate only for personalized scenarios.
  // Never recombine inflation/real here or round the engine's nominal rate.
  const nominal = captured(input.tasaNominal) ? Number(input.tasaNominal) :
    (captured(custom?.inflation) && captured(custom?.real) && captured(custom?.nominal) &&
    Number(custom.inflation)===inflation && Number(custom.real)===real ? Number(custom.nominal) :
      custom?.type==='personalizado' ? null : native?.nominal ?? null);
  return {...base,
    '|PRODUCTO|':PRODUCTS_CON.nombre,'|PLAZOSELECCIONADO|':PRODUCTS_CON.plazos.find(p=>p.id===Number(input.plazo))?.label || '',
    '|PLAZO_REAL_SIN_PREFIJO|':term ? `${term} ${term===1?'año':'años'}` : '',
    '|COBERTURA|':Number(input.tc)===2?'II':'I',
    '|INFLACION|':inflation===null?'':formatRate(inflation),
    '|CON_RATE_AVAILABLE|':nominal===null?'none':'inline',
    '|TasaInteres|':nominal===null?'':formatRate(nominal),
    '|COMENTARIOSADICIONALES|':String(document.comments || '').trim(),
    ...distributionValues(document.consolidaFormat),
  };
}
