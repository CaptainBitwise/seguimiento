import {escape as e} from '../domain.js';
import {CONSOLIDA_SCENARIOS, initialScenario, formatRate} from './scenario-catalog.js';
import {quote, formatMoney, MIN_SUM_INSURED} from './engine.js';
import {toggleCoverage} from './coverage-rules.js';
import {applicantPaneHtml, coverageTableHtml, totalsHtml, payDetailsHtml, reviewHtml, fieldErr} from './quote-ui.js';

export const CONSOLIDA_COBERTURAS = Object.freeze([
  {id:'fallecimiento', name:'Fallecimiento / Supervivencia'},
  {id:'bit', name:'BIT'},
  {id:'ise', name:'Invalidez Sin Espera (ISE)'},
  {id:'ima', name:'Indemnización por Muerte Accidental (IMA)'},
  {id:'diba', name:'DIBA'},
  {id:'pam', name:'PAM'},
  {id:'bitPam', name:'BIT PAM'},
  {id:'isePam', name:'ISE PAM'},
  {id:'mujer', name:'Cobertura Mujer'},
  {id:'dobleMujer', name:'Doble Cobertura Mujer'},
]);

// Plazos de pago que Nautilus cotiza para Consolida: RestriccionEdad y KTPT3BT sólo
// traen los planes 1, 3, 4, 5 y 6 (todos con plazo 22 = Edad 65; no hay SAPEQ ni VPL 1).
export const CONSOLIDA_PLANES = Object.freeze([
  Object.freeze({id:'1', name:'Regulares'}),
  Object.freeze({id:'3', name:'VPL 5'}),
  Object.freeze({id:'4', name:'VPL 10'}),
  Object.freeze({id:'5', name:'VPL 15'}),
  Object.freeze({id:'6', name:'VPL 20'}),
]);

// El combo de escenarios de Nautilus imprime "Bajo(1%)" con la tasa nominal
// redondeada a 2 decimales; aquí se conserva el espacio antes del paréntesis.
const ESCENARIOS = CONSOLIDA_SCENARIOS.map(x => [String(x.id), `${x.name} (${x.nominal}%)`]);
const PLANES = CONSOLIDA_PLANES.map(x => [x.id, x.name]);
const IMG_PRODUCTO = 'assets/nautilus/consolida/producto14.png';

export function newConsolidaDraft(){
  const inicial=initialScenario('con');
  return {
    // `apellidos` ya no se captura (Consolida pide un solo nombre, como
    // Trasciende y Capitaliza) pero se conserva por los borradores guardados.
    nombre:'', apellidos:'', edad:'', genero:'', habito:'no_fumador',
    plazo:'edad65', moneda:'nacional', pago:'1', cobertura:'I',
    opcion:'ahorro_objetivo', sa:'',
    art93:'100', art151:'0', art185:'0',
    escenarioModo:'predefinido', escenario:String(inicial.scenarioId),
    inflacion:formatRate(inicial.inflation), tasaReal:formatRate(inicial.real), esquemaPago:'4',
    ahorrosAdicionales:{1:'',2:'',3:'',4:'',5:'',6:'',7:''},
    // Las tres que Nautilus marca al abrir (ProductoCobertura.Seleccionada).
    coberturas:['fallecimiento','bit','ise'],
  };
}

// En Predefinido, Nautilus rellena inflación y tasa real con las tasas del escenario
// elegido (obtenerTasasEscenarioFinancieroSeleccionado) y no deja editarlas; en
// Personalizado las captura el usuario.
export function applyConsolidaScenario(s){
  if(s.escenarioModo!=='predefinido')return s;
  const esc=CONSOLIDA_SCENARIOS.find(x=>String(x.id)===String(s.escenario));
  if(!esc)return s;
  return {...s,inflacion:esc.inflation.toFixed(2),tasaReal:esc.real.toFixed(2)};
}

const opts=(all,selected)=>all.map(([v,label])=>`<option value="${e(v)}" ${String(selected)===String(v)?'selected':''}>${e(label)}</option>`).join('');
const field=(key,caption,control,hint='')=>`<label class="cz-field">${caption}${control}${hint}${fieldErr(key)}</label>`;
const select=(name,values,selected)=>`<select name="${name}">${opts(values,selected)}</select>`;
const desc=(value,items)=>items.find(([id])=>id===value)?.[1]||'—';
const fmt=(value)=>value!==''&&Number.isFinite(Number(value))?formatMoney(Number(value)):'—';
const COBERTURA_TIPO=[['I','I'],['II','II']];
// Nautilus sólo muestra el combo de esquema para el plan 1 (Regulares): con VPL
// lo oculta y fuerza "Pagos limitados" con el número de años del plan (inf_019:132,341).
const PAGOS_LIMITADOS={'3':5,'4':10,'5':15,'6':20};
export function esquemaConsolidaForzado(pago){return PAGOS_LIMITADOS[String(pago)]??null;}

// Id de cobertura de Nautilus para cada casilla del panel de coberturas.
const COB_ID = Object.freeze({fallecimiento:1, bit:8, ise:2, ima:7, diba:3, pam:9, bitPam:10, isePam:13, mujer:4, dobleMujer:17});


/** Cotiza el borrador de Consolida contra el catálogo real (null si falta datos). */
export function consolidaQuote(s){
  const edad = Number(s.edad);
  const sa = Number(s.sa);
  const plan = Number(s.pago);
  if(!Number.isSafeInteger(edad) || !Number.isSafeInteger(sa) || sa<=0) return null;
  const seleccion = normalizeConsolidaCoverages(s.coberturas).map(id=>COB_ID[id]).filter(Boolean);
  if(!seleccion.includes(1)) seleccion.unshift(1);   // Fallecimiento es obligatoria
  return quote({
    product:'con', edad, genero:Number(s.genero), habito:s.habito,
    plan, plazo:22, sa, tc: s.cobertura==='II' ? 2 : 1, seleccion,
  });
}

/** IMA y DIBA no son acumulables; tampoco Cobertura Mujer y Doble Cobertura Mujer. */
export function normalizeConsolidaCoverages(ids=[]){
  const selected = new Set(Array.isArray(ids)?ids:[]);
  selected.add('fallecimiento');
  if(selected.has('ima') && selected.has('diba'))selected.delete('diba');
  if(selected.has('mujer') && selected.has('dobleMujer'))selected.delete('dobleMujer');
  return CONSOLIDA_COBERTURAS.filter(item=>selected.has(item.id)).map(item=>item.id);
}

export function toggleConsolidaCoverage(s,id,checked){
  const actual = normalizeConsolidaCoverages(s.coberturas);
  if(id==='fallecimiento')return {...s,coberturas:actual};
  // Mismas dependencias de Nautilus que los demás productos (coverage-rules.js).
  const ids = new Set(toggleCoverage(actual.map(x=>COB_ID[x]),COB_ID[id],checked,s.edad));
  return {...s,coberturas:normalizeConsolidaCoverages(Object.keys(COB_ID).filter(x=>ids.has(COB_ID[x])))};
}

export function consolidaProductCard(checked=false,enabled=true){
  return `<label class="cz-ds-choice${enabled?'':' is-disabled'}" ${enabled?'':'aria-disabled="true" title="Consolida temporalmente no disponible"'}>
    <input type="radio" name="product" value="con" ${checked?'checked':''} ${enabled?'':'disabled'}>
    <span class="cz-ds-choice-mark cz-ds-choice-product-logo" aria-hidden="true"><img src="${IMG_PRODUCTO}" alt="" loading="eager"></span>
    <span class="cz-ds-choice-body"><strong>Consolida</strong><small>Retiro y protección</small>${enabled?'':'<small>Temporalmente no disponible</small>'}</span>
  </label>`;
}

// Mismos pasos, campos y orden que Trasciende y Capitaliza (quote-ui.js). Lo
// único propio de Consolida es la cobertura I/II y la distribución fiscal.
export function consolidaFormHtml(s,productChoices){
  const min=MIN_SUM_INSURED.con;
  const porcentaje=(key,label)=>field(key,label,`<input name="${key}" type="number" inputmode="numeric" min="0" max="100" step="1" value="${e(s[key])}" placeholder="0">`);
  return `<form id="cz-form" class="card stack" novalidate>
    <fieldset class="cz-ds-pane" data-cz-step="1" tabindex="-1">
      <legend class="cz-ds-legend">¿Qué vamos a cotizar?</legend>
      <div class="cz-ds-choices">${productChoices}</div>
      <p class="muted">Riesgo Estándar · MXN. Cada hábito cotiza con sus propias tarifas de Nautilus.</p>
    </fieldset>
    ${applicantPaneHtml(s)}
    <fieldset class="cz-ds-pane" data-cz-step="3" tabindex="-1" hidden>
      <legend class="cz-ds-legend">Protección y parámetros</legend>
      <div class="cz-grid">
        ${field('pago','Plazo de pago',select('pago',PLANES,s.pago))}
        <label class="cz-field">Plazo de protección<input value="Edad 65" readonly></label>
        ${field('cobertura','Tipo de cobertura',select('cobertura',COBERTURA_TIPO,s.cobertura))}
        <label class="cz-field">Opción de cotización<input value="Objetivo de ahorro" readonly></label>
        <label class="cz-field">Moneda<input value="Nacional (MXN)" readonly></label>
        <label class="cz-field">Periodicidad<input value="Anual" readonly></label>
        ${field('sa','Protección (suma asegurada)',`<input name="sa" type="number" inputmode="numeric" min="${min}" step="1000" value="${e(s.sa)}" placeholder="Ej. ${min}" aria-describedby="cz-sa-min">`,`<small id="cz-sa-min" class="cz-sa-hint">Mínimo para Consolida: ${formatMoney(min)} MXN</small>`)}
      </div>
      <h3 class="cz-params-title">Distribución de la prima de retiro (%)</h3>
      <div class="cz-grid cz-grid-3">
        ${porcentaje('art93','Art. 93 · No deducible')}${porcentaje('art151','Art. 151')}${porcentaje('art185','Art. 185')}
      </div>
    </fieldset>
  </form>`;
}

// Todos los importes provienen de la prima anual real y los recargos del
// catálogo Consolida, nunca de las tarifas de otros productos.
export function consolidaPaymentFormsHtml(s,result=null){
  return payDetailsHtml('con',result,s.pago);
}

export function consolidaCoverageHtml(s,result=null){
  const selected=normalizeConsolidaCoverages(s.coberturas);
  const porId=new Map((result?.coverages||[]).map(c=>[c.id,c]));
  const rows=CONSOLIDA_COBERTURAS.map(c=>{
    const cotizada=porId.get(COB_ID[c.id]);
    const available=cotizada?cotizada.disponible:true;
    const otra={ima:'diba',diba:'ima',mujer:'dobleMujer',dobleMujer:'mujer'}[c.id];
    return {
      attrs:`data-cz-con-cob="${c.id}"`, name:c.name,
      mandatory:c.id==='fallecimiento', available, included:selected.includes(c.id),
      note:!available?cotizada.motivo:otra&&selected.includes(otra)?`Al seleccionarla se sustituye ${{ima:'IMA',diba:'DIBA',mujer:'Cobertura Mujer',dobleMujer:'Doble Cobertura Mujer'}[otra]}.`:'',
      sa:cotizada?.sa??null, prima:cotizada?.prima??null,
    };
  });
  return coverageTableHtml(rows,'IMA y DIBA son alternativas, igual que Cobertura Mujer y Doble Cobertura Mujer. ISE requiere BIT; BIT PAM e ISE PAM requieren PAM.')
    +totalsHtml('con',result,s.pago);
}

export function consolidaReviewHtml(s,result=null){
  return reviewHtml({product:'con',result,plan:s.pago,
    coverages:normalizeConsolidaCoverages(s.coberturas).map(id=>CONSOLIDA_COBERTURAS.find(c=>c.id===id)?.name||id),
    rows:[
      ['Producto','Consolida · Retiro y protección'],
      ['Nombre',String(s.nombre||'').trim()||'Apreciable'],
      ['Sexo del solicitante',s.genero==='1'?'Hombre':s.genero==='2'?'Mujer':'—'],
      ['Edad',s.edad?`${s.edad} años`:'—'],
      ['Hábito',s.habito==='fumador'?'Fumador':'No fumador'],
      ['Plazo de pago',desc(s.pago,PLANES)],
      ['Protección','Edad 65'],
      ['Tipo de cobertura',s.cobertura],
      ['Opción de cotización','Objetivo de ahorro'],
      ['Suma asegurada',fmt(s.sa)],
      ['Art. 93 / 151 / 185',`${s.art93}% / ${s.art151}% / ${s.art185}%`],
    ]});
}

export function readConsolidaDraft(formElement,s){
  if(!formElement) return s;
  const data=new FormData(formElement);
  const next={...s, ahorrosAdicionales:{...(s.ahorrosAdicionales||{})}};
  for(const key of Object.keys(next)){
    if(key==='coberturas' || key==='ahorrosAdicionales') continue;
    if(data.has(key)) next[key]=String(data.get(key)||'');
  }
  for(let year=1; year<=7; year+=1){
    const name=`ahorroAdicional_${year}`;
    if(data.has(name))next.ahorrosAdicionales[year]=String(data.get(name)||'');
  }
  next.opcion='ahorro_objetivo';
  return next;
}
