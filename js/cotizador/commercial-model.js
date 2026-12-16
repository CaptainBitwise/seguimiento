// Propuesta comercial Aguilar: proyección y modelo tradicional NO se modifican.
// No se recalculan primas; los importes vienen de engine.quote / paymentForms y la
// proyección de generateNative (el mismo motor del formato tradicional).
import {STANDARD_PRODUCTS as PRODUCTS} from './products.js';
import {paymentForms} from './payment-forms.js';
import {aniosProyeccion, generateNative, plazoPago, validarFilasProyeccion} from './projection-engine.js';

export const COMMERCIAL_EVENT = Object.freeze({
  id: 'cobertura-mujer-2026',
  // Exclusivo de Propuesta Aguilar; fechas internas, nunca se imprimen.
  from: '2026-11-15', through: '2026-11-30',
  coverageId: 4, excludedCoverageId: 17,
});

export function dayInMexico(date = new Date()) {
  const valid = date instanceof Date ? date : new Date(date);
  if (!Number.isFinite(valid.getTime())) throw new Error('Fecha de emisión inválida.');
  const f = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'});
  const vals = Object.fromEntries(f.formatToParts(valid).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  return `${vals.year}-${vals.month}-${vals.day}`;
}

const text = v => String(v??'').trim();

// Columnas de la proyección que se grafican; aquí no se calcula ninguna cifra.
const SERIES = {
  tra:{protection:'Protección Contratada', paid:'Prima Anual Acumulada', cash:'Valor en Efectivo Proyectado'},
  dot:{protection:'Protección Total', paid:'Prima Anual Acumulada', cash:'Valor en Efectivo Proyectado'},
  cap:{protection:'Protec. Tot./ Tasa Histórica de 10 años', paid:'Aportación Total Acumulada', cash:'Saldo Tot. Disp. / Tasa Histórica de 10 años',
    protection5:'Protec. Tot./ Tasa Histórica de 5 años', cash5:'Saldo Tot. Disp. / Tasa Histórica de 5 años'},
};

/** rates = {inflation, rate10, extras} del escenario capturado. Sin escenario no hay gráfica. */
export function buildTimeline(snapshot, rates) {
  const input=snapshot?.input, product=input?.product, series=SERIES[product];
  if(!rates||!series) return null;
  const years=validarFilasProyeccion(product,input.plan,input.edad,input.plazo,
    aniosProyeccion(product,input.plan,input.edad,input.plazo));
  const table=generateNative(snapshot,rates.inflation,years,rates.rate10,rates.extras||{});
  const id=Object.fromEntries(table.columns.map(c=>[c.label,c.id]));
  const amount=(row,label)=>{const raw=row[id[label]];const n=Number(raw);return raw===undefined||raw===''||!Number.isFinite(n)?null:Math.round(n);};
  const fromAge=Number(input.edad);
  const points=table.rows.map((row,i)=>({year:i+1,age:fromAge+i,
    ...Object.fromEntries(Object.entries(series).map(([key,label])=>[key,amount(row,label)]))}));
  if(!points.length||points.some(p=>p.protection===null)) return null;
  const last=points.length-1, paying=Math.min(plazoPago(product,input.plan,input.edad,input.plazo)||points.length,points.length);
  const marks=new Map();
  const mark=(index,label)=>{if(index>=0&&index<=last&&!marks.has(index))marks.set(index,label);};
  mark(paying-1,'Terminas de pagar'); mark(9,'En 10 años'); mark(65-fromAge,'A los 65'); mark(19,'En 20 años'); mark(last,'Fin de la proyección');
  const milestones=[...marks].slice(0,4).sort((a,b)=>a[0]-b[0]).map(([index,label])=>({...points[index],label}));
  const pct=v=>`${Number(Number(v).toFixed(2))}%`;
  const assumption=product==='cap'
    ? `Inflación supuesta ${pct(rates.inflation)} anual y rendimiento histórico de 10 años de ${pct(rates.rate10)}.`
    : `Inflación supuesta ${pct(rates.inflation)} anual.`;
  return {fromAge,toAge:points[last].age,payingYears:paying,points,milestones,
    hasCash:points.every(p=>p.cash!==null),
    // Si ambos escenarios dan las mismas cifras no hay nada que alternar.
    hasRate5:product==='cap'&&points.every(p=>p.cash5!==null&&p.protection5!==null)&&points.some(p=>p.cash5!==p.cash||p.protection5!==p.protection),
    rate10:product==='cap'?pct(rates.rate10):null, rate5:product==='cap'&&rates.extras?.rate5!==undefined?pct(rates.extras.rate5):null,
    assumption,
    note:`${assumption} Cifras ilustrativas en pesos: no están garantizadas y pueden cambiar. La póliza emitida es la que obliga.`};
}
export function buildCommercialModel({snapshot,client,profile={},paymentFormId=1,issuedAt=new Date(),rates=null}={}) {
  const {input,result} = snapshot??{};
  if(!result?.ok || !['cap','tra','dot'].includes(input?.product)) throw new Error('Completa una cotización válida para generar una propuesta comercial.');
  const catalog=PRODUCTS[input.product];
  const plan=catalog.planes.find(x=>String(x.id)===String(input.plan))?.label || '—';
  const plazo=catalog.plazos.find(x=>String(x.id)===String(input.plazo))?.label || '—';
  const payments=paymentForms(input.product,result.totalAnual,input.plan).map(x=>({...x}));
  if(!payments.length) throw new Error('No hay modalidades de pago verificadas para la cotización.');
  const selected=payments.find(x=>x.id===Number(paymentFormId))||payments[0];
  const coverages=result.rows.map(c=>({id:c.id,nombre:c.nombre,sa:c.sa,prima:c.prima}));
  const date=dayInMexico(issuedAt);
  const mujer=Number(input.genero)===2;
  // El aviso comunica la campaña, NO descuenta ni modifica tarifas. Sólo se
  // muestra para mujeres cuando el producto permite Cobertura Mujer (ID 4).
  const hasWomanOption=result.coverages.some(c=>c.id===COMMERCIAL_EVENT.coverageId&&c.disponible);
  const womanSelected=result.rows.some(c=>c.id===COMMERCIAL_EVENT.coverageId);
  const doubleSelected=result.rows.some(c=>c.id===COMMERCIAL_EVENT.excludedCoverageId);
  const promo=mujer&&hasWomanOption&&(!doubleSelected||womanSelected)&&date>=COMMERCIAL_EVENT.from&&date<=COMMERCIAL_EVENT.through;
  // La gráfica es un complemento: si la proyección no está disponible, la propuesta sale sin ella.
  let timeline=null,timelineError='';
  try{timeline=buildTimeline(snapshot,rates);}catch(err){timelineError=err.message;}
  return {
    timeline,timelineError,
    product:input.product,productName:catalog.nombre,
    client:text(client)||'Apreciable',sex:mujer?'mujer':'hombre',theme:mujer?'rose':'blue',
    age:Number(input.edad),habit:input.habito==='fumador'?'Fumador':'No fumador',
    sa:Number(input.sa),plan,plazo,insurance:Number(result.primaSeguro),
    savings:Number(result.primaAhorro||0),annual:Number(result.totalAnual),
    payments,selectedPaymentId:selected.id,coverages,
    event:promo?{
      id:COMMERCIAL_EVENT.id,
      heading:'¡Un beneficio especial para ti!',
      title:'Cobertura Mujer sin costo',
      disclaimer:'Exclusivo de Cobertura Mujer; no incluye Doble Cobertura Mujer. Su aplicación debe confirmarse antes de emitir la póliza. Los importes mostrados conservan las primas cotizadas sin descuentos no verificados.'
    }:null,
    agent:{name:text(profile.full_name),phone:text(profile.phone),email:text(profile.email)},
    issuedAt: date,
  };
}
