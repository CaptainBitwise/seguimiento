import {escapeHtml as e} from '../cotizaciones/model.js';
import {productName,columnSignature,normalizeLayout,defaultLayout,printableColumns,PRINT_COLUMN_LIMIT,PRINT_COLUMN_NOTICE,moveLayoutColumn,validateCombinations,storeCombination,validateDocument} from './projection-model.js';
import {sectionOptions,defaultSectionState,forcedSections,normalizeSections} from './format-model.js';
import {TRASCIENDE_SCENARIOS,CONSOLIDA_SCENARIOS,CAPITALIZA_INFLATIONS,ESQUEMAS_PAGO,CAPITALIZA_FUNDS,DEFAULT_DISTRIBUTION,initialScenario,normalizeScenario,scenarioValues,distributionTotal,formatRate,formatPonderada} from './scenario-catalog.js';
import {buildProjectionPdf} from './projection-pdf.js';
import {generateNative,verifyNative,aniosProyeccion,plazoPago,validarFilasProyeccion} from './projection-engine.js';
import {formatProjectionCell} from './number-format.js';
import {buildCommercialModel} from './commercial-model.js';
import {buildCommercialHtml} from './commercial-html.js';
import {openPresentation} from './presentation.js';
import {buildCommercialPdf} from './commercial-pdf.js';
import {loadCommercialLogos} from './commercial-assets.js';
import {pendingConsolidaLabels} from './consolida-reserves.js';
import {savingsConflict, DEFAULT_SAVINGS} from './capitaliza-ahorro.js';

export function mountProjections(container,{profile,owner,getQuote,getClient,getConsolidaScenario,onConsolidaScenarioChange,authorize,onSaved,offlineMode=()=>false}) {
  if(!owner || typeof getQuote!=='function' || typeof authorize!=='function')throw new Error('La generación de formatos requiere sesión y validación de vigencia.');
  const events=new AbortController();let destroyed=false,revision=0,url=null,busy=false,draggedId=null,touchDrag=null;
  let mobileTab='order', expandedGroup=0, showAllRows=false;
  let delivery='tradicional';
  let clientShown=currentClientName();
  function currentClientName(){return String(getClient?.()||'').trim();}
  let snapshot=getQuote(),signature=JSON.stringify(snapshot?.input),product=snapshot?.input?.product;
  let table={columns:[],rows:[],product,source:'',notes:''},layout=normalizeLayout([]),combinations=[],sectionState=defaultSectionState(product),scenario=initialScenario(product);
  const key=()=>`aa_cotizador_combinations_v1:${owner}:${product}:${columnSignature(table.columns)}`;
  const currentClient=currentClientName;
  function message(text,error=false){const box=container.querySelector('[data-cp-message]');if(box){box.textContent=text;box.className=error?'cz-errors':'muted';box.setAttribute('role',error?'alert':'status');}}
  function revoke(){if(url){URL.revokeObjectURL(url);url=null;}const box=container.querySelector('[data-cp-preview]');if(box)box.innerHTML='';}
  function invalidate(){revision++;revoke();}
  // Las combinaciones de Capitaliza guardadas con las 9 columnas anteriores siguen
  // sirviendo: esos identificadores no cambiaron y las columnas nuevas quedan ocultas.
  const OLD_CAP_COLUMNS=9;
  function readCombinations(){
    try{
      let raw=localStorage.getItem(key());
      if(raw===null&&product==='cap'){
        const old=table.columns.slice(0,OLD_CAP_COLUMNS),extra=table.columns.slice(OLD_CAP_COLUMNS).map(c=>c.id);
        const list=validateCombinations(JSON.parse(localStorage.getItem(`aa_cotizador_combinations_v1:${owner}:${product}:${columnSignature(old)}`)||'[]'),old);
        raw=JSON.stringify(list.map(p=>({...p,signature:columnSignature(table.columns),hidden:[...p.hidden,...extra]})));
      }
      combinations=validateCombinations(JSON.parse(raw||'[]'),table.columns);
    }catch{combinations=[];}
  }
  function saveCombinations(){try{localStorage.setItem(key(),JSON.stringify(combinations));}catch{throw new Error('El navegador no permite guardar combinaciones. La selección actual sigue disponible.');}}
  // Consolida toma la inflación del escenario capturado en el paso 3 del
  // asistente y su panel de escenario queda oculto aquí para no duplicar el
  // control. rate10 sólo lo usa Capitaliza.
  function rates(){
    if(product==='con'){
      const infl=Number(getQuote()?.input?.inflacion);
      return {inflation:Number.isFinite(infl)?infl:0,rate10:undefined};
    }
    const v=scenarioValues(product,scenario);
    return {inflation:v.inflation,rate10:v.rate10,extras:{rate5:v.rate5,savings:v.savings}};
  }
  // Columnas sin cifra verificada: la UI las marca «Pendiente de validación»
  // y el motor les emite «—». Nunca se inventa un importe.
  function pendingLabels(){
    return product==='con'?pendingConsolidaLabels(table):new Set();
  }
  function refreshPdfAvailability(){
    const button=container.querySelector('[data-cp="pdf"]');
    if(!button||product!=='con')return;
    let reason='';
    try{
      if(offlineMode())throw new Error('La descarga de documentos requiere conexión y autorización vigente.');
      if([...container.querySelectorAll('[data-cp-con-saving]')].some(el=>!el.checkValidity()))
        throw new Error('Corrige el importe del ahorro adicional antes de descargar.');
      const format=container.querySelector('[name="cp-format"]')?.value;
      validateDocument({snapshot:getQuote(),client:currentClient(),projection:table,format,
        sections:normalizeSections(product,sectionState,format)});
    }catch(err){reason=err.message;}
    button.disabled=busy||Boolean(reason);
    const note=container.querySelector('[data-cp-pdf-note]');
    if(note)note.textContent=reason||'Formato de Consolida listo para descargar.';
  }
  // Columnas agrupadas por su nombre de grupo, en orden de aparición: el
  // organizador muestra cada grupo con selección global y sus columnas con
  // orden individual (mismo criterio que el organizador de Nautilus).
  function agrupar(p){
    const grupos=[];
    for(const id of p.order){
      const c=table.columns.find(x=>x.id===id);
      const nombre=(p.groups[id]||'').trim()||'Proyecciones';
      let box=grupos.find(g=>g.nombre===nombre);
      if(!box){box={nombre,columnas:[]};grupos.push(box);}
      box.columnas.push(c);
    }
    return grupos;
  }
  function restaurarColumnasNautilus(){
    layout=defaultLayout(table.columns,{tra:'trasciende',trm:'trasciende',con:'consolida',cap:'capitaliza',dot:'dotal',pro:'profesional',pab:'profesional'}[product]||'all',product);
    // Con ahorro adicional capturado, la vista inicial es la que lo muestra.
    if(product==='cap'&&savings())applyPreset('adicional');
  }
  // Capitaliza · ahorro adicional: vive en el escenario y se guarda con el formato.
  function savings(){return product==='cap'?normalizeScenario('cap',scenario).savings:undefined;}
  function checkSavings(years){
    const year=savingsConflict(savings(),years);
    if(year)throw new Error(`El retiro del año ${year} supera las aportaciones adicionales acumuladas. Reduce el retiro o agrega aportaciones antes.`);
  }
  function setSavings(change){
    const s=normalizeScenario('cap',scenario);
    scenario=normalizeScenario('cap',{...s,savings:{...DEFAULT_SAVINGS,...s.savings,...change}});
  }
  // Quita los años fuera del horizonte vigente para que no queden importes ocultos.
  function trimSavings(years){
    const s=savings();if(!s)return;
    const dentro=m=>Object.fromEntries(Object.entries(m).filter(([y])=>Number(y)<=years));
    setSavings({aportaciones:dentro(s.aportaciones),retiros:dentro(s.retiros)});
  }
  const SAVING_CELLS={'Aportaciones adicionales':'aportaciones','Retiros parciales':'retiros'};
  function cellHtml(c,row,i){
    if(product==='con'&&c.label==='Ahorro Adicional')return `<input class="cz-saving-cell" type="number" min="0" step="0.01" inputmode="decimal" data-cp-con-saving="${i+1}" data-cp-saving-cell aria-label="Ahorro adicional, año ${i+1}" value="${e(getQuote()?.input?.ahorrosAdicionales?.[i+1]??'')}" placeholder="0">`;
    const kind=product==='cap'?SAVING_CELLS[c.label]:null;
    if(kind)return `<input class="cz-saving-cell" type="number" min="0" max="999999999" step="1" inputmode="numeric" data-cp-cap-saving="${i+1}" data-kind="${kind}" aria-label="${e(c.label)}, año ${i+1}" value="${e(savings()?.[kind]?.[i+1]??'')}" placeholder="0">`;
    return e(formatProjectionCell(c.label,row[c.id]));
  }
  // El horizonte pertenece a la cotización, no al número libre de filas.
  function syncHorizon(){
    const current=getQuote();
    const q=current?.result?.ok?current.input:null;
    const total=q?aniosProyeccion(q.product,q.plan,q.edad,q.plazo):null;
    const output=container.querySelector('[data-cp-horizon]');
    if(output){
      const pago=q?plazoPago(q.product,q.plan,q.edad,q.plazo):null;
      const end=Number(q?.edad)+Number(total);
      output.textContent=total===null?'Completa una cotización válida para conocer su horizonte.':
        `${total} anualidades, de la edad ${q.edad} a ${end-1}; termina al cumplir ${end} años. `+
        (pago===null?'':`Plazo de pago: ${pago} ${pago===1?'año':'años'}.`);
    }
  }
  // Solo las columnas disponibles y calculadas por el motor se ofrecen para
  // selección; el catálogo de Nautilus puede contener otras sin cifras verificadas.
  function applyPreset(kind){
    if(!table.columns.length)throw new Error('Genera una proyección para elegir columnas.');
    const presets={
      cap:{
        resumen:['Año','Aportación Anual','Aportación Anual Acumulada','Suma Asegurada','Saldo Total/Tasa Histórica de 10 años','Protec. Tot./ Tasa Histórica de 10 años'],
        proteccion:['Año','Suma Asegurada','Protec. Tot./ Tasa Histórica de 10 años','Aportación Anual','Aportación Anual Acumulada'],
        ahorro:['Año','Aportación Anual','Aportación Anual Acumulada','Prem. de Leal. del Obj. de Ahorro/ Tasa Histórica de 10 años','Saldo Total/Tasa Histórica de 10 años','Saldo Disp. Obj. de Ahorro/ Tasa Histórica de 10 años','Monto deducible al Art. 151'],
        adicional:['Año','Aportación Anual','Aportaciones adicionales','Retiros parciales','Aportación Total Acumulada','Proyección de Aportaciones Adicionales/ Tasa Histórica de 10 años','Saldo Total/Tasa Histórica de 10 años','Protec. Tot./ Tasa Histórica de 10 años']
      },
      tra:{
        resumen:['Año','Edad','Prima Anual','Protección Contratada','Prima Anual Acumulada','Valor en Efectivo Proyectado','% Recuperación sobre Prima Básica'],
        proteccion:['Año','Edad','Protección Contratada','Prima Anual','Prima Anual Acumulada','Prima Básica Acumulada'],
        ahorro:['Año','Edad','Valor en Efectivo Proyectado','% Recuperación sobre Prima Básica','Prima Básica Acumulada']
      },
      dot:{
        resumen:['Año','Edad','Prima Anual','Prima Anual Acumulada','Protección Contratada','Valor en Efectivo Proyectado','% Recuperación sobre Prima Total'],
        proteccion:['Año','Edad','Protección Contratada','Protección Total','Prima Anual','Prima Anual Acumulada'],
        ahorro:['Año','Edad','Valor en Efectivo','Valor en Efectivo Proyectado','% Recuperación sobre Prima Total','Prima Básica Acumulada','% Recuperación sobre Prima Básica']
      },
      pro:{
        resumen:['Año','Edad','Prima Anual','Prima Anual Acumulada','Ahorro Garantizado','Valor en Efectivo Proyectado','% Recuperación sobre Prima Total'],
        proteccion:['Año','Edad','Protección Contratada','Protección Total','Prima Anual','Prima Anual Acumulada'],
        ahorro:['Año','Edad','Ahorro Garantizado','Valor en Efectivo','Valor en Efectivo Proyectado','% Recuperación sobre Prima Total','% Recuperación sobre Prima Básica']
      },
      pab:{
        resumen:['Año','Edad','Prima Anual','Prima Anual Acumulada','Ahorro Garantizado','Valor en Efectivo Proyectado','% Recuperación sobre Prima Total'],
        proteccion:['Año','Edad','Prima Anual','Prima Anual Acumulada','Prima Básica Acumulada','Ahorro Garantizado'],
        ahorro:['Año','Edad','Ahorro Garantizado','Valor en Efectivo','Valor en Efectivo Proyectado','% Recuperación sobre Prima Total','% Recuperación sobre Prima Básica']
      },
      con:{
        resumen:['Año','Edad','Prima Anual','Prima Total  Acumulada','Protección Total Garantizada','Protección Total Proyectada','Recuperación Garantizada'],
        proteccion:['Año','Edad','Protección Total Garantizada','Protección Total Proyectada','Recuperación Garantizada','Prima Anual','Prima Total  Acumulada'],
        ahorro:['Año','Edad','Ahorro Adicional','Recuperación Proyectada','Ahorro Adicional Proyectado','Prima Anual','Prima Total  Acumulada']
      }
    };
    presets.trm=presets.tra;
    const names=kind==='todas'?table.columns.map(c=>c.label):presets[product]?.[kind];
    if(!names)throw new Error('Combinación no disponible para este producto.');
    const p=normalizeLayout(table.columns,layout);
    const chosen=[table.columns[0].id,...names.map(name=>table.columns.find(c=>c.label===name)?.id).filter(Boolean)];
    const unique=[...new Set(chosen)];
    p.order=[...unique,...p.order.filter(id=>!unique.includes(id))];
    p.hidden=p.order.filter(id=>!unique.includes(id));
    layout=p;
  }
  function renderTable(){
    const target=container.querySelector('[data-cp-columns]');if(!target)return;
    const previousPicker=target.querySelector('[data-cp-picker]');
    const oldRail=target.querySelector('.cz-sort-rail');
    const railScrollTop=oldRail?.scrollTop||0,railScrollLeft=oldRail?.scrollLeft||0;
    const oldPreview=target.querySelector('.cz-scroll');
    const previewScrollTop=oldPreview?.scrollTop||0,previewScrollLeft=oldPreview?.scrollLeft||0;
    const isMobile=window.matchMedia?.('(max-width: 760px)').matches??false;
    const pickerOpen=previousPicker?previousPicker.open:isMobile;
    const p=normalizeLayout(table.columns,layout);
    const pendientes=pendingLabels();
    const badge=label=>pendientes.has(label)?' <span class="cz-tag cz-pending" title="Sin cifra verificada todavía">Pendiente de validación</span>':'';
    const visible=p.order.filter(id=>!p.hidden.includes(id)).map(id=>table.columns.find(c=>c.id===id));
    const printed=printableColumns(table,p);
    const printInfo=visible.length>PRINT_COLUMN_LIMIT?`${PRINT_COLUMN_NOTICE} No se imprimirán: ${visible.slice(PRINT_COLUMN_LIMIT).map(c=>c.label).join('; ')}.`:'El PDF respeta el orden de las columnas seleccionadas.';
    if(!table.columns.length){
      target.innerHTML='<p class="muted">Genera una proyección para elegir las columnas del PDF.</p>';
    }else{
      const primero=table.columns[0].id;
      const grupos=agrupar(p);
      const chips=visible.map((c,i)=>`<div class="cz-sort-chip${i>=PRINT_COLUMN_LIMIT?' cz-sort-overflow':''}${c.id===primero?' cz-sort-fixed':''}" role="listitem" draggable="${c.id!==primero}" data-cp-drag="${e(c.id)}" data-cp-sort="${e(c.id)}" title="${c.id===primero?'La columna Año permanece al principio':'Arrastra para reordenar'}"><span class="cz-grip" aria-label="Mantén pulsado para arrastrar ${e(c.label)}" title="Arrastrar columna" aria-hidden="true">⠿</span><span class="cz-chip-label">${e(c.label)}${badge(c.label)}</span><span class="cz-chip-rank" aria-label="${i<PRINT_COLUMN_LIMIT?`Columna ${i+1} del PDF`:'Fuera del PDF'}">${i<PRINT_COLUMN_LIMIT?`${i+1}`:'+'}</span><span class="cz-chip-order-actions"><button type="button" data-cp="order-up" data-id="${e(c.id)}" aria-label="Subir ${e(c.label)}" ${i<=1?'disabled':''}>↑</button><button type="button" data-cp="order-down" data-id="${e(c.id)}" aria-label="Bajar ${e(c.label)}" ${i===visible.length-1||c.id===primero?'disabled':''}>↓</button></span>${c.id===primero?'':`<button type="button" class="cz-chip-hide" data-cp="hide" data-id="${e(c.id)}" aria-label="Ocultar ${e(c.label)}" title="Ocultar columna">×</button>`}</div>`).join('');
      const groupNames=[...new Set(grupos.map(g=>g.nombre))];
      const groupsHtml=grupos.map((g,gi)=>{
        const opciones=g.columnas.filter(c=>c.id!==primero);
        const marcadas=opciones.filter(c=>!p.hidden.includes(c.id)).length;
        const checked=g.columnas.filter(c=>!p.hidden.includes(c.id)).length;
        const all=opciones.length>0&&marcadas===opciones.length;
        const fields=g.columnas.map(c=>{
          const i=p.order.indexOf(c.id);
          const select=groupNames.map(name=>`<option value="${e(name)}" ${name===g.nombre?'selected':''}>${e(name)}</option>`).join('');
          return `<div class="cz-projection-column" draggable="${c.id!==primero}" data-cp-drag="${e(c.id)}" title="Arrastra para ordenar o mover a otro grupo"><span class="cz-grip" aria-hidden="true">⠿</span><label><input type="checkbox" data-cp-column="${e(c.id)}" ${p.hidden.includes(c.id)?'':'checked'} ${c.id===primero?'disabled':''}> <span>${e(c.label)}${badge(c.label)}</span></label><div class="actions"><button type="button" class="button secondary small" data-cp="up" data-id="${e(c.id)}" ${i<=1?'disabled':''} aria-label="Mover ${e(c.label)} a la izquierda">←</button><button type="button" class="button secondary small" data-cp="down" data-id="${e(c.id)}" ${i===p.order.length-1||c.id===primero?'disabled':''} aria-label="Mover ${e(c.label)} a la derecha">→</button></div>${c.id===primero?'':`<details class="cz-column-item-more"><summary aria-label="Más opciones para ${e(c.label)}" title="Cambiar de grupo">⋯</summary><label>Asignar a grupo<select data-cp-movegroup="${e(c.id)}" aria-label="Grupo para ${e(c.label)}">${select}</select></label></details>`}</div>`;
        }).join('');
        return `<details class="cz-column-group" data-cp-group-details="${gi}" ${(!isMobile||expandedGroup===gi)?'open':''}><summary><span class="cz-group-legend">${e(g.nombre)}</span><span class="cz-group-count">${checked}/${g.columnas.length} activas</span></summary><div class="cz-group-content"><label class="cz-group-all"><input type="checkbox" data-cp-groupall="${gi}" ${all?'checked':''}> Seleccionar todas (${marcadas}/${opciones.length})</label><details class="cz-group-settings"><summary>Nombre del grupo</summary><label class="cz-field">Grupo<input data-cp-groupname="${gi}" maxlength="60" value="${e(g.nombre)}" list="cp-groups"></label></details>${fields}</div></details>`;
      }).join('');
      const previewRows=isMobile&&!showAllRows?table.rows.slice(0,12):table.rows;
      target.innerHTML=`<div class="cz-columns-top"><div><span class="cz-kicker">FORMATO FLEXIBLE</span><h3>Organizador de columnas</h3><p>Ordena y elige qué se verá en el PDF.</p></div><button type="button" class="button secondary" data-cp="nautilus">Restaurar plantilla</button></div>
        <div class="cz-selection-summary" role="status"><strong>${table.rows.length} anualidades</strong><span>${visible.length} seleccionadas</span><span>${printed.length}/${PRINT_COLUMN_LIMIT} en PDF</span></div>
        ${visible.some(c=>pendientes.has(c.label))?'<p class="muted">Las columnas marcadas «Pendiente de validación» aún no tienen cifra verificada y se muestran sin importe.</p>':''}
        <div class="cz-mobile-tabs" role="tablist" aria-label="Editor móvil de columnas"><button type="button" role="tab" aria-selected="${mobileTab==='order'}" data-cp="mobile-tab" data-tab="order">Orden</button><button type="button" role="tab" aria-selected="${mobileTab==='add'}" data-cp="mobile-tab" data-tab="add">Columnas</button><button type="button" role="tab" aria-selected="${mobileTab==='preview'}" data-cp="mobile-tab" data-tab="preview">Vista previa</button></div>
        <section class="cz-mobile-panel" data-cp-mobile-panel="order" ${mobileTab!=='order'?'data-cp-inactive="true"':''}>
          <div class="cz-sort-header"><strong>Orden del PDF</strong><span class="cz-desktop-help">Arrastra las tarjetas horizontalmente · máximo ${PRINT_COLUMN_LIMIT} impresas</span><span class="cz-mobile-help">Arrastra desde los puntos o utiliza ↑ ↓. Las primeras ${PRINT_COLUMN_LIMIT} columnas se imprimen.</span></div>
          <div class="cz-sort-rail" role="list" aria-label="Orden de columnas seleccionadas">${chips}</div>
          ${visible.length>PRINT_COLUMN_LIMIT?`<p class="cz-limit-warning">Las columnas con + no aparecen en el PDF. Muévelas entre las primeras ${PRINT_COLUMN_LIMIT} o desactiva otras.</p>`:''}
        </section>
        <section class="cz-mobile-panel" data-cp-mobile-panel="add" ${mobileTab!=='add'?'data-cp-inactive="true"':''}>
          <div class="cz-preset-bar" role="group" aria-label="Combinaciones rápidas"><span>Vista rápida:</span><button type="button" data-cp="preset" data-kind="resumen">Resumen</button><button type="button" data-cp="preset" data-kind="proteccion">Protección</button><button type="button" data-cp="preset" data-kind="ahorro">Ahorro</button>${product==='cap'?'<button type="button" data-cp="preset" data-kind="adicional">Ahorro adicional</button>':''}<button type="button" data-cp="preset" data-kind="todas">Todas</button></div>
          <details class="cz-columns-picker" data-cp-picker ${pickerOpen?'open':''}><summary>Agregar, quitar y organizar por grupos (${visible.length} seleccionadas)</summary><div class="cz-projection-columns">${groupsHtml}</div></details>
        </section>
        <section class="cz-mobile-panel" data-cp-mobile-panel="preview" ${mobileTab!=='preview'?'data-cp-inactive="true"':''}>
          <p class="${visible.length>PRINT_COLUMN_LIMIT?'cz-limit-warning':'muted'}">${e(printInfo)}</p>
          ${product==='con'&&visible.some(c=>c.label==='Ahorro Adicional')?'<p class="muted">Edita el Ahorro Adicional en el año que quieras aportar. Pulsa Enter o sal del campo para recalcular la proyección. Un campo vacío equivale a $0.</p>':''}
          ${product==='cap'&&visible.some(c=>SAVING_CELLS[c.label])?'<p class="muted">Edita aportaciones y retiros en el año que quieras. Pulsa Enter o sal del campo para recalcular. Los retiros no pueden superar lo aportado hasta ese año.</p>':''}
          <div class="cz-scroll" tabindex="0" role="region" aria-label="Vista previa de la proyección; desliza horizontalmente para ver columnas"><table><thead><tr>${visible.map(c=>`<th scope="col">${e(c.label)}</th>`).join('')}</tr></thead><tbody>${previewRows.map((row,i)=>`<tr>${visible.map(c=>`<td data-label="${e(c.label)}">${cellHtml(c,row,i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          ${isMobile&&table.rows.length>12?`<button type="button" class="cz-show-rows" data-cp="toggle-rows">${showAllRows?'Mostrar primeras 12 anualidades':`Ver todas las ${table.rows.length} anualidades`}</button>`:''}
        </section>`;
    }
    const newRail=target.querySelector('.cz-sort-rail');
    if(newRail){newRail.scrollTop=railScrollTop;newRail.scrollLeft=railScrollLeft;}
    const newPreview=target.querySelector('.cz-scroll');
    if(newPreview){newPreview.scrollTop=previewScrollTop;newPreview.scrollLeft=previewScrollLeft;}
    refreshPdfAvailability();
    const select=container.querySelector('[name="cp-combination"]');if(select)select.innerHTML='<option value="">Selecciona una combinación</option>'+combinations.map((p,i)=>`<option value="${i}">${e(p.name)}</option>`).join('');
  }
  function setMobileTab(name){
    if(!['order','add','preview'].includes(name))return;
    mobileTab=name;
    container.querySelectorAll('[data-cp-mobile-panel]').forEach(el=>{if(el.dataset.cpMobilePanel===name)el.removeAttribute('data-cp-inactive');else el.setAttribute('data-cp-inactive','true');});
    container.querySelectorAll('[data-cp="mobile-tab"]').forEach(el=>el.setAttribute('aria-selected',String(el.dataset.tab===name)));
  }
  // Escenario financiero: las tasas que el formato de Nautilus imprime en |INFLACION|,
  // |TasaInteres| y |TASA5/10PONDERADA|. Conserva las primas cotizadas.
  function scenarioPanel(){
    // Mismo panel que Trasciende, pero con escenarios y esquema propios de Consolida.
    if(product==='con'){
      const s=getConsolidaScenario?.()||{};
      const personal=s.escenarioModo==='personalizado';
      const current=CONSOLIDA_SCENARIOS.find(x=>String(x.id)===String(s.escenario))||CONSOLIDA_SCENARIOS[0];
      const regulares=String(s.pago)==='1';
      const limitados={'3':5,'4':10,'5':15,'6':20};
      const esquemas=ESQUEMAS_PAGO.map(x=>`<option value="${x.id}" ${String(x.id)===String(s.esquemaPago)?'selected':''}>${e(x.name)}</option>`).join('');
      const ahorros=Array.from({length:7},(_,i)=>`<label class="cz-field">Año ${i+1}<input name="cp-con-saving-${i+1}" data-cp-con-saving="${i+1}" type="number" min="0" step="1000" inputmode="decimal" value="${e(s.ahorrosAdicionales?.[i+1]??'')}" placeholder="0"></label>`).join('');
      return `<details data-cp-scenario class="cz-scenario-popover"><summary><span aria-hidden="true">⚙</span><span class="cz-scenario-long">Escenario financiero</span><span class="cz-scenario-short">Escenario</span></summary><div class="stack">
        <div class="cz-mobile-sheet-title"><strong>Escenario financiero · Consolida</strong><button type="button" data-cp="close-scenario" aria-label="Cerrar escenario">×</button></div>
        <p class="muted">Configura las hipótesis de tu proyección sin cambiar las primas de la cotización.</p>
        <fieldset class="cz-radios"><legend>Tipo de escenario</legend><label><input type="radio" name="cp-con-mode" value="predefinido" ${personal?'':'checked'}> Predefinido</label><label><input type="radio" name="cp-con-mode" value="personalizado" ${personal?'checked':''}> Personalizado</label></fieldset>
        <div class="cz-grid"><label class="cz-field">Escenario financiero<select name="cp-con-id" ${personal?'disabled':''}>${CONSOLIDA_SCENARIOS.map(x=>`<option value="${x.id}" ${String(x.id)===String(s.escenario)?'selected':''}>${e(x.name)} (${e(formatRate(x.nominal))}%)</option>`).join('')}</select></label>
          <label class="cz-field">Esquema de pago${regulares?`<select name="cp-con-esquema">${esquemas}</select>`:`<input value="Pagos limitados · ${limitados[String(s.pago)]||'—'} pagos" readonly tabindex="-1">`}</label></div>
        <div class="cz-grid"><label class="cz-field">Tasa de inflación (%)<input type="number" name="cp-con-infl" min="0" max="100" step="0.01" inputmode="decimal" value="${e(s.inflacion||'0.00')}" ${personal?'':'readonly'}></label><label class="cz-field">Tasa real (%)<input type="number" name="cp-con-real" min="0" max="100" step="0.01" inputmode="decimal" value="${e(s.tasaReal||'1.00')}" ${personal?'':'readonly'}></label></div>
        <p class="muted" data-cp-con-hint>${personal?'Ajusta los porcentajes para este escenario.':`Escenario «${e(current.name)}»: inflación ${e(formatRate(s.inflacion))}% y tasa real ${e(formatRate(s.tasaReal))}%.`}</p>
        <details class="cz-consolida-savings"><summary>Estrategia · Ahorro adicional por anualidad</summary><div class="cz-consolida-savings-grid">${ahorros}</div></details>
      </div></details>`;
    }
    const s=normalizeScenario(product,scenario);
    const esquemas=ESQUEMAS_PAGO.map(x=>`<option value="${x.id}" ${x.id===s.esquemaId?'selected':''}>${e(x.name)}</option>`).join('');
    if(product==='cap'){
      const v=scenarioValues('cap',s);
      const funds=CAPITALIZA_FUNDS.map(f=>`<label class="cz-fund"><span>${e(f.name)}</span><input type="number" min="0" max="100" step="0.01" data-cp-fund="${f.id}" value="${Number(s.distribution[f.id]||0)}" aria-label="Porcentaje en ${e(f.name)}"><span class="cz-fund-unit">%</span></label>`).join('');
      const rate=(id,name,label)=>`<label class="cz-field"><span data-cp-rate-label="${id}">${label}</span><input type="number" name="${name}" min="0" max="100" step="0.01" value="${e(s.customRates?formatRate(id==='5'?s.rate5:s.rate10):formatPonderada(id==='5'?v.rate5:v.rate10))}" ${s.customRates?'':'readonly'}></label>`;
      return `<details data-cp-scenario class="cz-scenario-popover"><summary><span aria-hidden="true">⚙</span><span class="cz-scenario-long">Escenario financiero</span><span class="cz-scenario-short">Escenario</span></summary><div class="stack"><div class="cz-mobile-sheet-title"><strong>Escenario financiero</strong><button type="button" data-cp="close-scenario" aria-label="Cerrar escenario">×</button></div><p class="muted">Las primas cotizadas no cambian; la proyección se actualiza con las tasas.</p><div class="cz-grid"><label class="cz-field">Tasa de inflación anual<select name="cp-inflation-id">${CAPITALIZA_INFLATIONS.map(x=>`<option value="${x.id}" ${x.id===s.inflationId?'selected':''}>${e(x.label)}</option>`).join('')}</select></label><label class="cz-field">Esquema de pago<select name="cp-esquema">${esquemas}</select></label></div><div class="cz-grid"><label class="cz-field">Tasa histórica de 5 años<input name="cp-rate5-view" readonly tabindex="-1" value="${e(formatPonderada(v.rate5))}%"></label><label class="cz-field">Tasa histórica de 10 años<input name="cp-rate10-view" readonly tabindex="-1" value="${e(formatPonderada(v.rate10))}%"></label></div><details data-cp-strategy><summary>Editar estrategia</summary><div class="stack"><label class="cz-check"><input type="checkbox" name="cp-custom-rates" ${s.customRates?'checked':''}> Utilizar tasas personalizadas</label><div class="cz-grid">${rate('5','cp-rate5',s.customRates?'Tasa nominal a 5 años':'Tasa ponderada de la distribución · 5 años')}${rate('10','cp-rate10',s.customRates?'Tasa nominal a 10 años':'Tasa ponderada de la distribución · 10 años')}</div><p class="muted">Reparto entre los fondos. Suma actual: <strong data-cp-fund-total>${e(formatPonderada(distributionTotal(s.distribution)))}%</strong>. Debe sumar 100%.</p><div class="cz-funds">${funds}</div><div class="actions"><button type="button" class="button secondary small" data-cp="fund-default">Reparto por defecto · 100% Vida Activa 2040</button></div></div></details>${savingsPanel(s)}</div></details>`;
    }
    const v=scenarioValues('tra',s);
    const base=TRASCIENDE_SCENARIOS.find(x=>x.id===s.scenarioId)||TRASCIENDE_SCENARIOS[0];
    const personal=s.type==='personalizado';
    const rates=[['cp-inflation','Tasa de inflación',v.inflation],['cp-real','Tasa real',v.real],['cp-nominal','Tasa de interés nominal',v.nominal]];
    return `<details data-cp-scenario class="cz-scenario-popover"><summary><span aria-hidden="true">⚙</span><span class="cz-scenario-long">Escenario financiero</span><span class="cz-scenario-short">Escenario</span></summary><div class="stack"><div class="cz-mobile-sheet-title"><strong>Escenario financiero</strong><button type="button" data-cp="close-scenario" aria-label="Cerrar escenario">×</button></div><p class="muted">Las primas cotizadas no cambian; la proyección se actualiza con el escenario.</p><fieldset class="cz-radios"><legend>Tipo de escenario</legend><label><input type="radio" name="cp-scenario-type" value="predefinido" ${personal?'':'checked'}> Predefinido</label><label><input type="radio" name="cp-scenario-type" value="personalizado" ${personal?'checked':''}> Personalizado</label></fieldset><div class="cz-grid"><label class="cz-field">Escenario financiero<select name="cp-scenario-id" ${personal?'disabled':''}>${TRASCIENDE_SCENARIOS.map(x=>`<option value="${x.id}" ${x.id===s.scenarioId?'selected':''}>${e(x.name)}</option>`).join('')}</select></label><label class="cz-field">Esquema de pago${product==='pro'||product==='pab'?'<input value="Regular" readonly tabindex="-1">':`<select name="cp-esquema">${esquemas}</select>`}</label></div><div class="cz-grid">${rates.map(([name,label,value])=>`<label class="cz-field">${label}<input type="number" name="${name}" min="0" max="100" step="0.01" value="${e(formatRate(value))}" ${personal?'':'readonly'}></label>`).join('')}</div><p class="muted" data-cp-scenario-hint>${personal?'Captura las tasas que quieres mostrar en el formato.':`Escenario «${e(base.name)}»: inflación ${e(formatRate(v.inflation))}% y tasa nominal ${e(formatRate(v.nominal))}%.`}</p></div></details>`;
  }

  // Ahorro adicional de Capitaliza, con la misma idea que el de Consolida. Como el
  // horizonte llega a 100 años, se captura por rango; cada año se afina en la tabla.
  function savingsPanel(s){
    const a=s.savings||DEFAULT_SAVINGS,q=getQuote(),years=q?.result?.ok?aniosProyeccion('cap',q.input.plan,q.input.edad,q.input.plazo):null;
    const propias=a.tasasPropias,v=scenarioValues('cap',s);
    const tasa=n=>`<label class="cz-field">Tasa nominal · ${n} años (%)<input type="number" name="cp-sav-rate${n}" min="0" max="100" step="0.01" value="${e(formatRate(propias?a[`rate${n}`]:v[`rate${n}`]))}" ${propias?'':'readonly'}></label>`;
    return `<details class="cz-consolida-savings" data-cp-savings><summary>Estrategia · Ahorro adicional</summary><div class="stack">
      <p class="muted" data-cp-sav-summary>${e(savingsSummary(a))}</p>
      <div class="cz-grid"><label class="cz-field">Movimiento<select name="cp-sav-kind"><option value="aportaciones">Aportación adicional</option><option value="retiros">Retiro parcial</option></select></label><label class="cz-field">Importe anual (MXN)<input name="cp-sav-amount" type="number" min="0" max="999999999" step="1" inputmode="numeric" placeholder="Ej. 12000"></label>
      <label class="cz-field">Del año<input name="cp-sav-from" type="number" min="1" max="${years||100}" step="1" inputmode="numeric" value="1"></label><label class="cz-field">Al año<input name="cp-sav-to" type="number" min="1" max="${years||100}" step="1" inputmode="numeric" value="${q?.result?.ok?plazoPago('cap',q.input.plan,q.input.edad)||1:1}"></label></div>
      <div class="actions"><button type="button" class="button small" data-cp="savings-apply">Aplicar a esos años</button><button type="button" class="button secondary small" data-cp="savings-clear">Quitar todo</button></div>
      <label class="cz-check"><input type="checkbox" name="cp-sav-custom" ${propias?'checked':''}> Utilizar tasas personalizadas</label>
      <div class="cz-grid">${tasa(5)}${tasa(10)}</div>
      <p class="muted">Son independientes de las tasas del objetivo de ahorro. Si desmarcas la casilla, se usan las del objetivo. La aportación adicional no cambia las primas cotizadas.</p></div></details>`;
  }
  function savingsSummary(a){
    const total=m=>Object.values(m||{}).reduce((x,y)=>x+y,0),n=m=>Object.keys(m||{}).length;
    if(!n(a?.aportaciones)&&!n(a?.retiros))return 'Sin aportaciones adicionales ni retiros.';
    const part=(m,label)=>n(m)?`${label}: ${formatProjectionCell('importe',total(m))} en ${n(m)} ${n(m)===1?'año':'años'}`:'';
    return [part(a.aportaciones,'Aportaciones'),part(a.retiros,'Retiros')].filter(Boolean).join(' · ');
  }

  // La tabla deja de ser vigente si cambia el escenario o el horizonte manual.
  function clearProjection(){
    if(!table.columns.length)return;
    table={columns:[],rows:[],product,source:'',notes:''};
    layout=normalizeLayout([]);combinations=[];renderTable();
  }
  // Al modificar las hipótesis del escenario se regeneran las anualidades
  // sin volver a cotizar precios ni perder columnas, orden o grupos elegidos.
  function regenerateScenarioProjection(){
    if(!table.columns.length)return false;
    const quote=getQuote();
    if(!quote?.result?.ok)throw new Error('Actualiza la cotización antes de modificar el escenario.');
    const prev=normalizeLayout(table.columns,layout);
    const labels=new Map(table.columns.map(c=>[c.id,c.label]));
    const values=rates();
    const years=aniosProyeccion(product,quote.input.plan,quote.input.edad,quote.input.plazo);
    checkSavings(years);
    const next=generateNative(quote,values.inflation,years,values.rate10,values.extras);
    const idByLabel=new Map(next.columns.map(c=>[c.label,c.id]));
    const remap=id=>idByLabel.get(labels.get(id));
    const groups=Object.fromEntries(prev.order.map(id=>[remap(id),prev.groups[id]]).filter(([id])=>id));
    layout=normalizeLayout(next.columns,{
      order:prev.order.map(remap).filter(Boolean),
      hidden:prev.hidden.map(remap).filter(Boolean),
      groups
    });
    table={...next,product,source:'Generada por el portal desde la cotización y el escenario vigentes.',notes:''};
    renderTable();
    return true;
  }
  function scenarioChanged(target){
    // La inflación de Consolida vive en el snapshot para el motor de proyección;
    // sincroniza su firma sin descartar el orden elegido al regresar de un paso.
    if(product==='con')signature=JSON.stringify(getQuote()?.input);
    invalidate();refreshScenario(target);
    try{
      if(regenerateScenarioProjection())message('Escenario actualizado. La proyección se recalculó conservando las columnas y el orden; las primas cotizadas no cambiaron.');
      else message('Escenario actualizado. Genera la proyección cuando tengas lista la cotización.');
    }catch(err){clearProjection();message(err.message||'Actualiza y genera nuevamente la proyección.',true);}
  }

  // Repinta sólo los campos derivados, sin reconstruir el panel: así un campo de texto
  // no pierde el foco mientras se escribe (origin se salta a sí mismo).
  function refreshScenario(origin){
    if(product==='con'){
      const s=getConsolidaScenario?.()||{};
      const personal=s.escenarioModo==='personalizado';
      const put=(name,value)=>{const el=container.querySelector(`[name="${name}"]`);if(el&&el!==origin)el.value=value;};
      const select=container.querySelector('[name="cp-con-id"]');if(select)select.disabled=personal;
      put('cp-con-id',String(s.escenario||'1'));
      put('cp-con-infl',String(s.inflacion||'0.00'));
      put('cp-con-real',String(s.tasaReal||'1.00'));
      put('cp-con-esquema',String(s.esquemaPago||'4'));
      container.querySelectorAll('[data-cp-con-saving]').forEach(el=>{
        if(el!==origin){el.value=String(s.ahorrosAdicionales?.[el.dataset.cpConSaving]??'');el.setCustomValidity('');}
      });
      for(const name of ['cp-con-infl','cp-con-real']){const el=container.querySelector(`[name="${name}"]`);if(el)el.readOnly=!personal;}
      const hint=container.querySelector('[data-cp-con-hint]');
      if(hint){const base=CONSOLIDA_SCENARIOS.find(x=>String(x.id)===String(s.escenario))||CONSOLIDA_SCENARIOS[0];hint.textContent=personal?'Ajusta los porcentajes para este escenario.':`Escenario «${base.name}»: inflación ${formatRate(s.inflacion)}% y tasa real ${formatRate(s.tasaReal)}%.`;}
      return;
    }
    const s=normalizeScenario(product,scenario);
    const v=scenarioValues(product,s);
    const put=(sel,value)=>{const el=container.querySelector(sel);if(el&&el!==origin)el.value=value;};
    if(product==='cap'){
      put('[name="cp-rate5-view"]',`${formatPonderada(v.rate5)}%`);
      put('[name="cp-rate10-view"]',`${formatPonderada(v.rate10)}%`);
      for(const [id,name] of [['5','cp-rate5'],['10','cp-rate10']]){
        put(`[name="${name}"]`,s.customRates?formatRate(id==='5'?s.rate5:s.rate10):formatPonderada(id==='5'?v.rate5:v.rate10));
        const el=container.querySelector(`[name="${name}"]`);if(el)el.readOnly=!s.customRates;
        const label=container.querySelector(`[data-cp-rate-label="${id}"]`);
        if(label)label.textContent=s.customRates?`Tasa nominal a ${id} años`:`Tasa ponderada de la distribución · ${id} años`;
      }
      const a=s.savings||DEFAULT_SAVINGS,propias=a.tasasPropias;
      for(const n of [5,10]){
        put(`[name="cp-sav-rate${n}"]`,formatRate(propias?a[`rate${n}`]:v[`rate${n}`]));
        const el=container.querySelector(`[name="cp-sav-rate${n}"]`);if(el)el.readOnly=!propias;
      }
      const own=container.querySelector('[name="cp-sav-custom"]');if(own&&own!==origin)own.checked=propias;
      const sum=container.querySelector('[data-cp-sav-summary]');if(sum)sum.textContent=savingsSummary(a);
      const total=container.querySelector('[data-cp-fund-total]');
      if(total)total.textContent=`${formatPonderada(distributionTotal(s.distribution))}%`;
      return;
    }
    const personal=s.type==='personalizado';
    const combo=container.querySelector('[name="cp-scenario-id"]');
    if(combo)combo.disabled=personal;
    put('[name="cp-inflation"]',formatRate(v.inflation));
    put('[name="cp-real"]',formatRate(v.real));
    put('[name="cp-nominal"]',formatRate(v.nominal));
    for(const name of ['cp-inflation','cp-real','cp-nominal']){const el=container.querySelector(`[name="${name}"]`);if(el)el.readOnly=!personal;}
    const base=TRASCIENDE_SCENARIOS.find(x=>x.id===s.scenarioId)||TRASCIENDE_SCENARIOS[0];
    const hint=container.querySelector('[data-cp-scenario-hint]');
    if(hint)hint.textContent=personal?'Captura las tasas que quieres mostrar en el formato.':`Escenario «${base.name}»: inflación ${formatRate(v.inflation)}% y tasa nominal ${formatRate(v.nominal)}%.`;
  }

  // Escribe un campo del panel en el escenario. Devuelve false si el objetivo no es
  // parte del escenario para que el resto de manejadores siga con lo suyo.
  function applyScenarioField(t){
    if(product==='con'){
      if(typeof onConsolidaScenarioChange!=='function')return false;
      const keys={'cp-con-mode':'escenarioModo','cp-con-id':'escenario','cp-con-infl':'inflacion','cp-con-real':'tasaReal','cp-con-esquema':'esquemaPago'};
      const field=keys[t.name];
      if(!field)return false;
      if(['inflacion','tasaReal'].includes(field) && (String(t.value).trim()==='' || !Number.isFinite(Number(t.value)) || Number(t.value)<0 || Number(t.value)>100))return false;
      onConsolidaScenarioChange(field,t.value);
      return true;
    }
    const s=normalizeScenario(product,scenario);
    const num=(value,prev)=>String(value??'').trim()===''?prev:Number(value);
    if(t.name==='cp-sav-custom'){
      setSavings({tasasPropias:t.checked});return true;
    }
    if(t.name==='cp-sav-rate5'||t.name==='cp-sav-rate10'){
      const key=t.name==='cp-sav-rate5'?'rate5':'rate10';
      setSavings({[key]:num(t.value,(s.savings||DEFAULT_SAVINGS)[key])});return true;
    }
    if(t.name==='cp-scenario-type')s.type=t.value==='personalizado'?'personalizado':'predefinido';
    else if(t.name==='cp-scenario-id')s.scenarioId=Number(t.value);
    else if(t.name==='cp-inflation-id')s.inflationId=Number(t.value);
    else if(t.name==='cp-esquema')s.esquemaId=Number(t.value);
    else if(t.name==='cp-custom-rates')s.customRates=t.checked;
    else if(t.name==='cp-inflation')s.inflation=num(t.value,s.inflation);
    else if(t.name==='cp-real')s.real=num(t.value,s.real);
    else if(t.name==='cp-nominal')s.nominal=num(t.value,s.nominal);
    else if(t.name==='cp-rate5')s.rate5=num(t.value,s.rate5);
    else if(t.name==='cp-rate10')s.rate10=num(t.value,s.rate10);
    else if(t.dataset.cpFund!==undefined)s.distribution={...s.distribution,[Number(t.dataset.cpFund)]:Math.max(0,Number(t.value)||0)};
    else return false;
    scenario=normalizeScenario(product,s);
    return true;
  }

  // La propuesta comercial no necesita proyecciones ni columnas.
  // Nunca aplica descuentos actuariales ni modifica el PDF Nautilus.
  function refreshCommercialControls(){
    const classic=container.querySelector('[data-cp-traditional]');
    const sales=container.querySelector('[data-cp-commercial]');
    if(classic)classic.hidden=delivery!=='tradicional';
    if(sales)sales.hidden=delivery!=='comercial';
    if(delivery!=='comercial'||!sales)return;
    const q=getQuote(),select=sales.querySelector('[name="cp-commercial-payment"]');
    if(!select||!q?.result?.ok)return;
    const rows=buildCommercialModel({snapshot:q,client:currentClient(),profile});
    const old=select.value;
    select.innerHTML=rows.payments.map(p=>`<option value="${p.id}">${e(p.descripcion)} · ${p.pagos} pago${p.pagos===1?'':'s'} de ${new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(p.prima)}</option>`).join('');
    select.value=rows.payments.some(p=>String(p.id)===old)?old:String(rows.selectedPaymentId);
    const banner=sales.querySelector('[data-cp-promo-info]');
    if(banner){banner.hidden=!rows.event;if(rows.event)banner.textContent=`${rows.event.title}. ${rows.event.disclaimer}`;}
  }
  // Profesional abre con «Primas y proyección»: es lo que el agente entrega.
  // Trasciende Menores sólo lleva el formato tradicional: la propuesta comercial es de adultos.
  function soloTradicional(){return product==='con'||product==='pro'||product==='pab'||product==='trm';}
  function draw(){
    const esProfesional=product==='pro'||product==='pab';
    revoke();
    // Consolida y Profesional sólo entregan el formato tradicional: la propuesta comercial no aplica.
    if(product==='con')delivery='tradicional';
    if(soloTradicional())delivery='tradicional';
    container.innerHTML=`<section class="card stack cz-projections">
      <div class="cz-projection-heading"><div><h2>3. Proyecciones y formatos</h2><p class="muted">Personaliza las columnas de tu documento a partir de la cotización vigente.</p></div><div class="cz-scenario-anchor">${scenarioPanel()}</div></div>
      <div data-cp-message role="status" aria-live="polite"></div>
      ${soloTradicional()
        ? ''
        : `<div class="cz-delivery-selector" role="group" aria-label="Formato de entrega">
        <label class="cz-delivery-card"><input type="radio" name="cp-delivery" value="tradicional" ${delivery==='tradicional'?'checked':''}><span><strong>Formato tradicional · Nautilus</strong><small>Estudio técnico con sus secciones y proyecciones originales.</small></span></label>
        <label class="cz-delivery-card"><input type="radio" name="cp-delivery" value="comercial" ${delivery==='comercial'?'checked':''}><span><strong>Propuesta Aguilar · Dinámica</strong><small>Presentación visual para tu cliente: su protección, su proyección en gráficas y las formas de pago.</small></span></label>
      </div>`}
      <div data-cp-traditional ${delivery==='tradicional'?'':'hidden'}>
      <div class="cz-projection-toolbar"><div class="cz-horizon"><img src="assets/nautilus/proyeccion.png" alt="" width="30" height="30"><div><strong>Horizonte automático del plan</strong><p data-cp-horizon>Calculando vigencia…</p></div></div><button type="button" class="button" data-cp="generate">Generar proyección</button></div>
      <div data-cp-columns></div>
      <details><summary>Mis combinaciones de columnas</summary><div class="stack"><datalist id="cp-groups">${(product==='con'?['Básicas','Protección','Aportaciones y Retiros']:['Básicas','Costos y Valores del Seguro','Aportaciones y Retiros','Proyecciones']).map(g=>`<option value="${e(g)}">`).join('')}</datalist><div class="cz-grid"><label class="cz-field">Nombre de combinación<input name="cp-name" maxlength="60" placeholder="Ej. Ahorro y protección"></label><button type="button" class="button secondary" data-cp="save">Guardar combinación</button><label class="cz-field">Mis combinaciones<select name="cp-combination"></select></label><div class="actions"><button type="button" class="button secondary" data-cp="load">Aplicar</button><button type="button" class="button secondary" data-cp="delete">Eliminar</button></div></div><p class="muted">Solo se guarda la selección y el orden de las columnas en este navegador, no los datos del cliente.</p></div></details>
      <label class="cz-field">Formato<select name="cp-format"><option value="ficha">Ficha de primas · seguro y ahorro</option><option value="proyeccion" ${esProfesional?'selected':''}>Primas y proyección · columnas seleccionadas</option></select></label>
      <div class="cz-sections" data-cp-sections role="group" aria-label="Secciones del formato"><p class="muted">Secciones del formato</p>${sectionOptions(product).map(o=>`<label class="cz-section${o.locked?' cz-section-locked':''}"><input type="checkbox" data-cp-section="${o.id}" ${o.locked||sectionState[o.id]?'checked':''} ${o.locked?'disabled':''}> ${e(o.name)}</label>`).join('')}</div>
      <button type="button" class="button" data-cp="pdf" ${offlineMode()?'disabled':''}>Generar PDF tradicional</button>
      ${product==='con'?'<p class="muted" data-cp-pdf-note></p>':''}
      </div>
      <div class="cz-commercial-controls" data-cp-commercial ${delivery==='comercial'?'':'hidden'}>
        <div class="cz-commercial-note"><strong>Tu propuesta, clara y personalizada</strong><p>Se adapta al perfil del solicitante: rosa para mujer, blanco con azul para hombre. La gráfica usa el escenario de proyección que tengas seleccionado.</p></div>
        <label class="cz-field">Modalidad destacada en la propuesta<select name="cp-commercial-payment" aria-label="Modalidad de pago de la propuesta comercial"></select></label>
        <div class="cz-commercial-event" data-cp-promo-info hidden></div>
        <div class="cz-commercial-buttons"><button type="button" class="button" data-cp="commercial-html" ${offlineMode()?'disabled':''}>Crear presentación interactiva</button><button type="button" class="button secondary" data-cp="commercial-pdf" ${offlineMode()?'disabled':''}>Generar PDF para enviar</button></div>
        <p class="muted">La promoción comercial no altera las primas cotizadas. El beneficio requiere confirmación para su emisión.</p>
      </div>
      <div data-cp-preview></div>
    </section>`;
    syncHorizon();renderTable();refreshCommercialControls();
  }
  async function action(button){
    const op=button.dataset.cp;
    try{
      if(offlineMode() && ['pdf','commercial-html','commercial-pdf'].includes(op))throw new Error('Los documentos requieren conexión y validación con el servidor. Las cotizaciones y proyecciones sí están disponibles.');
      if(op==='mobile-tab'){setMobileTab(button.dataset.tab);
      }else if(op==='toggle-rows'){showAllRows=!showAllRows;renderTable();
      }else if(op==='close-scenario'){const panel=container.querySelector('[data-cp-scenario]');if(panel){panel.open=false;panel.querySelector('summary')?.focus();}
      }else if(op==='generate'){
        const quote=getQuote();
        if(!quote?.input||!quote?.result?.ok)throw new Error('Completa una cotización válida antes de generar la proyección.');
        const filas=validarFilasProyeccion(product,quote.input.plan,quote.input.edad,quote.input.plazo,
          aniosProyeccion(product,quote.input.plan,quote.input.edad,quote.input.plazo));
        const values=rates();
        invalidate();
        checkSavings(filas);
        const generada=generateNative(quote,values.inflation,filas,values.rate10,values.extras);
        table={...generada,product,source:'Generada por el portal desde la cotización y el escenario vigentes.',notes:''};
        // Cada producto nace con su plantilla; las demás columnas quedan en el organizador.
        restaurarColumnasNautilus();
        readCombinations();mobileTab='order';showAllRows=false;renderTable();
        message(`Proyección generada hasta el límite del plan: ${table.rows.length} anualidades. Ajusta el orden y las columnas del PDF.`);
      }else if(op==='nautilus'){
        if(!table.columns.length)throw new Error('Genera una proyección para restaurar sus columnas.');
        invalidate();restaurarColumnasNautilus();renderTable();message(`Columnas y orden restaurados con la plantilla de ${productName(product)}.`);
      }else if(op==='preset'){
        invalidate();applyPreset(button.dataset.kind);renderTable();message('Vista aplicada. Puedes personalizar las columnas y su orden.');
      }else if(op==='hide'){
        invalidate();layout=normalizeLayout(table.columns,layout);
        if(button.dataset.id!==table.columns[0]?.id)layout.hidden=[...new Set([...layout.hidden,button.dataset.id])];
        renderTable();
      }else if(op==='order-up'||op==='order-down'){
        const p=normalizeLayout(table.columns,layout);
        const active=p.order.filter(id=>!p.hidden.includes(id));
        const from=active.indexOf(button.dataset.id),to=from+(op==='order-up'?-1:1);
        if(from>0&&to>0&&to<active.length)moveColumn(button.dataset.id,active[to],false,op==='order-down');
      }else if(op==='up'||op==='down'){
        invalidate();layout=normalizeLayout(table.columns,layout);
        const i=layout.order.indexOf(button.dataset.id),j=i+(op==='up'?-1:1);
        // «Año» siempre permanece en la primera posición.
        if(i>0&&j>0&&j<layout.order.length)[layout.order[i],layout.order[j]]=[layout.order[j],layout.order[i]];
        renderTable();
      }else if(op==='save'){
        if(!table.columns.length)throw new Error('Importa una tabla antes de guardar una combinación.');
        combinations=storeCombination(combinations,container.querySelector('[name="cp-name"]').value,table.columns,layout);saveCombinations();renderTable();message('Combinación guardada en este navegador.');
      }else if(op==='load'||op==='delete'){
        const value=container.querySelector('[name="cp-combination"]').value;if(value==='')throw new Error('Selecciona una combinación guardada.');const i=Number(value);if(!combinations[i])throw new Error('Combinación no disponible.');
        if(op==='load'){invalidate();layout=normalizeLayout(table.columns,combinations[i]);}else{combinations.splice(i,1);saveCombinations();}renderTable();
      }else if(op==='fund-default'){
        scenario=normalizeScenario(product,{...scenario,distribution:{...DEFAULT_DISTRIBUTION}});
        for(const fund of CAPITALIZA_FUNDS){const el=container.querySelector(`[data-cp-fund="${fund.id}"]`);if(el)el.value=Number(scenario.distribution[fund.id]||0);}
        scenarioChanged(null);
        message('Reparto por defecto: 100% en Vida Activa 2040. La proyección está actualizada.');
      }else if(op==='savings-apply'){
        const read=name=>{const el=container.querySelector(`[name="${name}"]`);return el.value.trim()===''?NaN:Number(el.value);};
        const kind=container.querySelector('[name="cp-sav-kind"]').value,monto=read('cp-sav-amount'),desde=read('cp-sav-from'),hasta=read('cp-sav-to');
        const q=getQuote();if(!q?.result?.ok)throw new Error('Completa una cotización válida antes de configurar el ahorro adicional.');
        const years=aniosProyeccion('cap',q.input.plan,q.input.edad,q.input.plazo);
        if(!Number.isSafeInteger(monto)||monto<0||monto>999999999)throw new Error('Captura un importe anual válido, en pesos enteros.');
        if(!Number.isSafeInteger(desde)||!Number.isSafeInteger(hasta)||desde<1||hasta<desde||hasta>years)throw new Error(`Captura un rango de años entre 1 y ${years}.`);
        const before=scenario,had=Boolean(savings()),map={...savings()?.[kind]};
        for(let y=desde;y<=hasta;y++)map[y]=monto;
        setSavings({[kind]:map});
        try{checkSavings(years);}catch(err){scenario=before;throw err;}
        scenarioChanged(null);
        if(table.columns.length&&!had){applyPreset('adicional');renderTable();}
        message(table.columns.length?'Ahorro adicional actualizado. La proyección ya lo incluye.':'Ahorro adicional guardado. Genera la proyección para verlo.');
      }else if(op==='savings-clear'){
        setSavings({aportaciones:{},retiros:{}});scenarioChanged(null);message('Se quitaron las aportaciones adicionales y los retiros.');
      }else if(op==='commercial-html'||op==='commercial-pdf'){
        if(busy)return;
        const current=getQuote();
        const client=currentClient();
        const paymentFormId=Number(container.querySelector('[name="cp-commercial-payment"]')?.value||1);
        const projectionRates=rates();
        const model=buildCommercialModel({snapshot:current,client,profile,paymentFormId,rates:projectionRates});
        if(product==='cap'&&model.timeline)checkSavings(model.timeline.points.length);
        const stamp=revision;busy=true;button.disabled=true;message('Preparando propuesta comercial con las primas cotizadas…');
        await authorize();if(destroyed||stamp!==revision)return;
        const logos=await loadCommercialLogos(model.theme);if(destroyed||stamp!==revision)return;
        const isPdf=op==='commercial-pdf';
        const bytes=isPdf?await buildCommercialPdf(model,logos):buildCommercialHtml(model,logos);
        await authorize();if(destroyed||stamp!==revision)return;
        revoke();url=URL.createObjectURL(new Blob([bytes],{type:isPdf?'application/pdf':'text/html;charset=utf-8'}));
        const suffix=isPdf?'pdf':'html';const name=`propuesta-aguilar-${model.product}-${model.client}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80);
        container.querySelector('[data-cp-preview]').innerHTML=`<p>Propuesta comercial lista para revisar.</p>${isPdf?'':'<button type="button" class="button orange" data-cp-present>Presentar al cliente</button> '}<a class="button secondary" href="${url}" download="${e(name)}.${suffix}">Descargar ${suffix.toUpperCase()}</a>${isPdf?` <a class="button secondary" href="${url}" target="_blank" rel="noopener">Abrir PDF</a><iframe title="Vista previa de la propuesta Aguilar" src="${url}"></iframe>`:''}`;
        if(!isPdf){
          const present=()=>openPresentation(bytes,model);
          container.querySelector('[data-cp-present]').addEventListener('click',present);
          present();
        }
        if(isPdf&&typeof onSaved==='function'){
          try{await onSaved({snapshot:structuredClone(current),client,product:productName(current.input.product),format:'comercial',paymentFormId,rates:projectionRates,issuedAt:new Date().toISOString()});}
          catch(err){message(`PDF listo, pero no se guardó en el historial: ${err?.message||'intenta nuevamente.'}`,true);return;}
        }
        message(model.timeline?`Propuesta ${isPdf?'PDF':'interactiva'} lista, con la proyección del escenario capturado.`:`Propuesta lista, sin gráfica de proyección. ${model.timelineError}`);
      }else if(op==='pdf'){
        if(busy)return;
        if(offlineMode())throw new Error('La descarga de documentos requiere conexión y autorización vigente.');
        if(product==='con'&&[...container.querySelectorAll('[data-cp-con-saving]')].some(el=>!el.checkValidity()))
          throw new Error('Corrige el importe del ahorro adicional antes de descargar.');
        const format=container.querySelector('[name="cp-format"]').value;
        const captured=getConsolidaScenario?.()||{};
        const scenarioReady=product==='con'?{
          type:captured.escenarioModo,scenarioId:Number(captured.escenario),
          esquemaId:Number(getQuote()?.input?.plan)===1?Number(captured.esquemaPago):2,
          inflation:Number(captured.inflacion),real:Number(captured.tasaReal),
          nominal:Number(getQuote()?.input?.tasaNominal??((1+Number(captured.tasaReal)/100)*(1+Number(captured.inflacion)/100)-1)*100),
        }:normalizeScenario(product,scenario);
        if(product==='cap'&&!scenarioReady.customRates&&Math.abs(distributionTotal(scenarioReady.distribution)-100)>0.005)
          throw new Error(`El reparto de la estrategia suma ${formatPonderada(distributionTotal(scenarioReady.distribution))}%. Debe sumar 100%.`);
        const doc={snapshot:structuredClone(getQuote()),client:currentClient(),profile,projection:structuredClone(table),layout:structuredClone(layout),format,sections:normalizeSections(product,sectionState,format),scenario:scenarioReady};
        // La cotización pudo cambiar después de importar: el PDF nunca lleva una
        // proyección que no corresponde a los datos con los que se genera.
        const values=rates();
        if(product==='cap')checkSavings(table.rows.length);
        verifyNative(doc.projection,doc.snapshot,values.inflation,values.rate10,values.extras);
        validateDocument(doc);const stamp=revision;busy=true;button.disabled=true;message('Validando vigencia y preparando el PDF…');
        const access=await authorize();if(destroyed||stamp!==revision)return;
        if(access?.catalog_version)doc.catalogVersion=access.catalog_version;
        const bytes=await buildProjectionPdf(doc);if(destroyed||stamp!==revision)return;
        await authorize();if(destroyed||stamp!==revision)return;
        revoke();url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
        container.querySelector('[data-cp-preview]').innerHTML=`<p>Documento listo para revisar.</p><a class="button" href="${url}" download="cotizador-${product}.pdf">Descargar PDF</a> <a class="button secondary" href="${url}" target="_blank" rel="noopener">Abrir PDF</a><iframe title="Vista previa del formato" src="${url}"></iframe>`;
        let status='PDF generado. Revisa los importes y las columnas antes de entregarlo.';
        if(typeof onSaved==='function'){
          try{await onSaved({...doc,product:productName(doc.snapshot.input.product)});}
          catch(err){status=`PDF listo, pero no quedó en la lista de formatos guardados: ${err?.message||'intenta de nuevo.'}`;}
        }
        message(status);
      }
    }catch(err){if(!destroyed)message(err.message||'No fue posible generar el formato.',true);}finally{busy=false;if(!destroyed){button.disabled=false;refreshPdfAvailability();}}
  }
  container.addEventListener('click',event=>{const button=event.target.closest('[data-cp]');if(button){event.preventDefault();void action(button);}},{signal:events.signal});
  function moveColumn(from,to,groupTarget=false,after=false){
    if(!from||!to||from===to||from===table.columns[0]?.id)return;
    const p=moveLayoutColumn(table.columns,layout,from,to,{groupTarget,after});
    invalidate();layout=p;renderTable();
    message('Orden de columnas actualizado. La primera columna permanece fija.');
  }
  container.addEventListener('dragstart',event=>{
    const el=event.target.closest('[data-cp-drag]');
    if(!el||el.draggable!==true||el.dataset.cpDrag===table.columns[0]?.id)return;
    draggedId=el.dataset.cpDrag;el.classList.add('cz-dragging');
    if(event.dataTransfer){event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',draggedId);}
  },{signal:events.signal});
  container.addEventListener('dragover',event=>{
    const target=event.target.closest('[data-cp-drag]');
    if(target && draggedId && target.dataset.cpDrag!==draggedId){event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='move';}
  },{signal:events.signal});
  container.addEventListener('drop',event=>{
    const target=event.target.closest('[data-cp-drag]');
    if(!target||!draggedId)return;
    event.preventDefault();
    const from=draggedId;draggedId=null;
    const box=target.getBoundingClientRect(),isHorizontal=Boolean(target.closest('.cz-sort-rail'));
    const after=isHorizontal?event.clientX>box.left+box.width/2:event.clientY>box.top+box.height/2;
    moveColumn(from,target.dataset.cpDrag,Boolean(target.closest('.cz-column-group')),after);
  },{signal:events.signal});
  container.addEventListener('dragend',()=>{draggedId=null;container.querySelectorAll('.cz-dragging').forEach(el=>el.classList.remove('cz-dragging'));},{signal:events.signal});
  // Soporte táctil: el asa de las tarjetas permite ordenar en móviles.
  container.addEventListener('pointerdown',event=>{
    if(event.pointerType==='mouse'||!event.target.closest('.cz-sort-chip .cz-grip'))return;
    const chip=event.target.closest('.cz-sort-chip[data-cp-drag]');
    if(!chip||chip.dataset.cpDrag===table.columns[0]?.id)return;
    touchDrag={id:chip.dataset.cpDrag,pointerId:event.pointerId,element:chip,targetId:null};
    chip.classList.add('cz-dragging');chip.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  },{signal:events.signal});
  container.addEventListener('pointermove',event=>{
    if(!touchDrag||touchDrag.pointerId!==event.pointerId)return;
    const item=document.elementFromPoint(event.clientX,event.clientY)?.closest('.cz-sort-chip[data-cp-drag]');
    container.querySelectorAll('.cz-drop-target').forEach(el=>el.classList.remove('cz-drop-target'));
    if(item&&item.dataset.cpDrag!==touchDrag.id){item.classList.add('cz-drop-target');touchDrag.targetId=item.dataset.cpDrag;}
    else touchDrag.targetId=null;
    const rail=touchDrag.element.closest('.cz-sort-rail');
    if(rail){const b=rail.getBoundingClientRect(),margin=42;
      if(window.matchMedia?.('(max-width: 760px)').matches){if(event.clientY<b.top+margin)rail.scrollTop-=15;else if(event.clientY>b.bottom-margin)rail.scrollTop+=15;}
      else {if(event.clientX<b.left+margin)rail.scrollLeft-=15;else if(event.clientX>b.right-margin)rail.scrollLeft+=15;}
    }
    event.preventDefault();
  },{signal:events.signal,passive:false});
  container.addEventListener('pointerup',event=>{
    if(!touchDrag||touchDrag.pointerId!==event.pointerId)return;
    const {id,element}=touchDrag;touchDrag=null;
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.cz-sort-chip[data-cp-drag]');
    container.querySelectorAll('.cz-drop-target').forEach(el=>el.classList.remove('cz-drop-target'));
    element.classList.remove('cz-dragging');
    if(target){
      const box=target.getBoundingClientRect(),isHorizontal=Boolean(target.closest('.cz-sort-rail'));
      const after=isHorizontal?event.clientX>box.left+box.width/2:event.clientY>box.top+box.height/2;
      moveColumn(id,target.dataset.cpDrag,Boolean(target.closest('.cz-column-group')),after);
    }
  },{signal:events.signal});
  container.addEventListener('pointercancel',()=>{touchDrag?.element?.classList.remove('cz-dragging');container.querySelectorAll('.cz-drop-target').forEach(el=>el.classList.remove('cz-drop-target'));touchDrag=null;},{signal:events.signal});
  container.addEventListener('click',event=>{
    const panel=container.querySelector('[data-cp-scenario]');
    if(panel?.open&&(event.target===panel||!panel.contains(event.target)))panel.open=false;
  },{signal:events.signal});
  container.addEventListener('toggle',event=>{
    const panel=event.target.matches?.('[data-cp-group-details]')?event.target:null;
    if(!panel||!panel.open||!window.matchMedia?.('(max-width: 760px)').matches)return;
    expandedGroup=Number(panel.dataset.cpGroupDetails);
    container.querySelectorAll('[data-cp-group-details]').forEach(other=>{if(other!==panel)other.open=false;});
  },{capture:true,signal:events.signal});
  container.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&(event.target.dataset.cpConSaving!==undefined||event.target.dataset.cpCapSaving!==undefined)){
      event.preventDefault();event.target.blur();return;
    }
    if(event.key==='Escape'){
      const panel=container.querySelector('[data-cp-scenario]');
      if(panel?.open){panel.open=false;panel.querySelector('summary')?.focus();}
    }
  },{signal:events.signal});
  container.addEventListener('input',event=>{
    const t=event.target;
    if(product==='con' && t.dataset.cpConSaving!==undefined){
      if(t.validity.badInput||!Number.isFinite(Number(t.value))||Number(t.value)<0){
        t.setCustomValidity('Captura un ahorro adicional válido, mayor o igual a cero.');
        invalidate();refreshPdfAvailability();return;
      }
      t.setCustomValidity('');
      onConsolidaScenarioChange?.(`ahorroAdicional_${t.dataset.cpConSaving}`,t.value);
      invalidate();refreshPdfAvailability();return;
    }
    if(t.dataset.cpCapSaving!==undefined){
      // Se recalcula al salir del campo; mientras tanto el PDF anterior ya no vale.
      t.setCustomValidity('');invalidate();return;
    }
    if(applyScenarioField(t)){scenarioChanged(t);return;}
    if(t.dataset.cpGroupname!==undefined){
      invalidate();
      const g=agrupar(normalizeLayout(table.columns,layout))[Number(t.dataset.cpGroupname)];
      const nombre=t.value.trim().slice(0,60);
      if(g)for(const c of g.columnas)layout.groups[c.id]=nombre;
    }
    else if(t.dataset.cpSection!==undefined){
      const id=Number(t.dataset.cpSection);invalidate();
      if(!t.checked&&forcedSections(container.querySelector('[name="cp-format"]').value).includes(id)){
        sectionState[id]=true;t.checked=true;
        message('La sección «Proyección» es obligatoria en el formato de proyección.',true);
      }else sectionState[id]=t.checked;
    }
    else if(t.name==='cp-format'){invalidate();refreshPdfAvailability();}
    refreshPdfAvailability();
  },{signal:events.signal});
  container.addEventListener('change',async event=>{
    const t=event.target;
    try{
      if(product==='con' && t.dataset.cpConSaving!==undefined){
        if(!t.checkValidity()){t.reportValidity();return;}
        onConsolidaScenarioChange?.(`ahorroAdicional_${t.dataset.cpConSaving}`,t.value);
        scenarioChanged(t);return;
      }
      if(t.dataset.cpCapSaving!==undefined){
        if(!t.checkValidity()){t.reportValidity();return;}
        const kind=t.dataset.kind,before=scenario;
        setSavings({[kind]:{...savings()?.[kind],[t.dataset.cpCapSaving]:Number(t.value)||0}});
        try{checkSavings(table.rows.length);}
        catch(err){scenario=before;renderTable();throw err;}
        scenarioChanged(t);return;
      }
      if(applyScenarioField(t)){scenarioChanged(t);return;}
      if(t.dataset.cpMovegroup!==undefined){
        const id=t.dataset.cpMovegroup;
        if(!table.columns.some(c=>c.id===id)||id===table.columns[0]?.id)return;
        invalidate();layout=normalizeLayout(table.columns,layout);
        layout.groups[id]=t.value;
        const targetGroup=agrupar(layout).findIndex(g=>g.nombre===t.value);
        if(targetGroup>=0)expandedGroup=targetGroup;
        renderTable();message('Columna asignada al grupo seleccionado.');
      }else if(t.dataset.cpGroupall!==undefined){
        invalidate();
        const p=normalizeLayout(table.columns,layout);
        const g=agrupar(p)[Number(t.dataset.cpGroupall)];
        layout=p;
        if(g)for(const c of g.columnas){
          if(c.id===table.columns[0].id)continue;   // la primera columna siempre visible
          layout.hidden=t.checked?layout.hidden.filter(x=>x!==c.id):[...new Set([...layout.hidden,c.id])];
        }
        renderTable();
      }else if(t.dataset.cpColumn!==undefined){invalidate();const id=t.dataset.cpColumn;layout=normalizeLayout(table.columns,layout);layout.hidden=t.checked?layout.hidden.filter(x=>x!==id):[...new Set([...layout.hidden,id])];renderTable();}
      else if(t.name==='cp-delivery'){
        delivery=t.value==='comercial'?'comercial':'tradicional';invalidate();refreshCommercialControls();
        message(delivery==='comercial'?'Propuesta Aguilar: no se requieren proyecciones.':'Formato tradicional.');
      }else if(t.name==='cp-commercial-payment'){invalidate();}
      else if(t.name==='cp-format'){
        invalidate();
        let forced=false;
        for(const id of forcedSections(t.value)){
          if(!sectionState[id]){sectionState[id]=true;forced=true;}
          const box=container.querySelector(`[data-cp-section="${id}"]`);
          if(box)box.checked=true;
        }
        if(forced)message('El formato de proyección incluye la sección «Proyección».');
      }
      refreshPdfAvailability();
    }catch(err){if(!destroyed)message(err.message||'No fue posible actualizar la proyección.',true);}
  },{signal:events.signal});
  draw();
  return {
    update(){
      if(destroyed)return;
      const current=getQuote(),next=JSON.stringify(current?.input);
      // Un documento ya generado con otro nombre deja de ser vigente.
      if(currentClient()!==clientShown){clientShown=currentClient();invalidate();}
      if(next===signature)return;
      signature=next;invalidate();
      if(product==='cap'&&current?.input?.product==='cap'&&current.result?.ok)trimSavings(aniosProyeccion('cap',current.input.plan,current.input.edad,current.input.plazo));
      // Evita imprimir una proyección anterior como si perteneciera a la nueva cotización.
      table={columns:[],rows:[],product:current?.input?.product,source:'',notes:''};
      layout=normalizeLayout([]);combinations=[];
      if(current?.input?.product!==product){
        product=current?.input?.product;
        sectionState=defaultSectionState(product);scenario=initialScenario(product);draw();
      }else{
        if(product!=='tra'){
          const anchor=container.querySelector('.cz-scenario-anchor');
          if(anchor)anchor.innerHTML=scenarioPanel();
        }
        syncHorizon();renderTable();refreshCommercialControls();
        message(delivery==='comercial'?'La propuesta usará los nuevos importes cotizados.':'Cambió la cotización. Genera nuevamente la proyección con las primas, edades y plazos actualizados.');
      }
    },
    hasWork(){return !destroyed&&table.columns.length>0;},
    destroy(){destroyed=true;revision++;events.abort();revoke();table={columns:[],rows:[]};combinations=[];container.innerHTML='';}
  };
}
