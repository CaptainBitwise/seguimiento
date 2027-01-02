import {GUIA_DESC,PASOS_FIRMA,AVISO_FIRMA_DIGITAL} from './h107/config.js';
export const TYPES=['Seguimiento OT','Consulta','Movimientos'];
export const REFERENCE_KINDS=['ot','poliza','cignne','sv0'];
export const REFERENCE_LABELS={ot:'OT',poliza:'POLIZA',cignne:'CIGNNE',sv0:'SV0',preliminar:'Referencia preliminar'};
export const BRANCHES=['Vida','GMM','Autos','Daños','Otros'];
export const STATES=['recibida','en_revision','en_proceso','esperando_informacion','resuelta','cerrada','cancelada'];
export const LABELS={recibida:'Recibida',en_revision:'En revisión',en_proceso:'En proceso',esperando_informacion:'Esperando información',resuelta:'Resuelta',cerrada:'Cerrada',cancelada:'Cancelada',pendiente_aprobacion:'Pendiente de aprobación',activo:'Activo',suspendido:'Suspendido',rechazado:'Rechazado',GMM:'Gastos Médicos Mayores',asegurado:'A petición del asegurado',clave_puente:'Traspaso de clave puente',renuncia:'Renuncia o fallecimiento',residencia:'Cambio de residencia',preliminar:'Referencia preliminar',ot:'OT formal',poliza:'Póliza',agent:'Visible al agente',admin:'Nota interna privada'};
export const label=v=>REFERENCE_LABELS[v]||LABELS[v]||v||'-';
// UX-04: texto neutral y verificable de "qué sigue" por estado.
// No promete tiempos ni aprobaciones; solo describe el siguiente paso real.
export const STATUS_NEXT={
 recibida:'Tu solicitud fue registrada. El equipo la revisará y te responderá en esta misma solicitud.',
 en_revision:'El equipo está revisando tu solicitud. Aquí aparecerá cualquier comentario o pregunta.',
 en_proceso:'Tu trámite está en proceso. Puedes consultar avances y responder desde la conversación.',
 esperando_informacion:'El equipo necesita información adicional; abre tu solicitud y revisa la conversación.',
 resuelta:'Tu solicitud fue resuelta. Si necesitas algo más, crea una nueva solicitud o responde aquí.',
 cerrada:'Esta solicitud está cerrada. Si el tema continúa, crea una nueva solicitud.',
 cancelada:'Esta solicitud fue cancelada. Si necesitas continuar, crea una nueva solicitud.'
};
export const statusNext=v=>STATUS_NEXT[v]||'';
export const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const date=v=>v?new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short'}).format(new Date(v)):'—';
export const options=(values,selected='',empty='')=>(empty?`<option value="">${escape(empty)}</option>`:'')+values.map(v=>`<option value="${escape(v)}" ${v===selected?'selected':''}>${escape(label(v))}</option>`).join('');
export const badge=v=>`<span class="badge ${escape(v)}">${escape(label(v))}</span>`;
export const field=(name,title,value='',extra='')=>`<label class="field">${escape(title)}<input name="${escape(name)}" value="${escape(value)}" ${extra}></label>`;
export function gmmGuide(withAction=false){return `<aside class="guide"><p class="eyebrow">AYUDA GMM</p><h3>¿Tu trámite GMM aún no tiene OT?</h3><p>Si está demorado o aparece TARIFICADA, revisa la tarea conforme al procedimiento interno autorizado.</p><ol><li>En el portal GNP, entra a <strong>Gestión de negocios</strong>.</li><li>Abre <strong>Movimientos → Tareas pendientes</strong>.</li><li>Pega tu referencia <strong>CIGNNE</strong> en el criterio de búsqueda.</li><li>Selecciona <strong>Abrir tarea</strong>.</li><li>Revisa el estado e incorpora una nota conforme al procedimiento autorizado.</li><li>Para dudas, contacta a tu coordinador.</li></ol><a class="button secondary" href="tel:+522294502492">Llamar a mi coordinador · 229 450 2492</a>${withAction?'<button class="button subtle" data-action="gmm-support">Ya revisé mi tarea y necesito apoyo</button>':''}<small>La consulta y las notas en GNP se realizan manualmente.</small></aside>`;}
// Ayuda general: acceso a la App de agentes GNP y ruta para subir un H107 descargado.
export function gnpAppGuide(){return `<aside class="guide" style="margin-top:24px"><p class="eyebrow">AYUDA GENERAL</p><h3>Acceso a GNP y firma del H107</h3><a class="button secondary" href="https://app.gnp.com.mx/" target="_blank" rel="noopener">Abrir aplicación GNP →</a><p>${escape(GUIA_DESC)}</p><ol>${PASOS_FIRMA.map(step=>`<li>${escape(step)}</li>`).join('')}</ol><small>${escape(AVISO_FIRMA_DIGITAL)} Este portal no envía ni firma documentos en GNP.</small></aside>`;}
export const TIPOS=['1','2','3'];
export const TIPO_LABELS={'1':'Tipo 1 — A petición del Asegurado','2':'Tipo 2 — Traspaso de Clave Puente','3':'Tipo 3 — Traspaso Total de Cartera'};
export const MOTIVOS_POR_TIPO={'1':['asegurado'],'2':['clave_puente'],'3':['renuncia','residencia']};
export const tipoLabel=v=>TIPO_LABELS[v]||v||'—';
const MOTIVO_TIPO={asegurado:'1',clave_puente:'2',renuncia:'3',residencia:'3'};
const hoy=()=>new Date().toLocaleDateString('en-CA');
// Legacy rows (policy/insured/movement, no policies[]) and canonical rows share one shape.
export function normalizeTransfer(d={},fallbackBranch=''){
 const motivo=String(d.motivo||d.movement||'').trim();
 const tipo=String(d.tipo||'').trim()||MOTIVO_TIPO[motivo]||'';
 const raw=Array.isArray(d.policies)&&d.policies.length?d.policies:(String(d.policy||'').trim()?[{policy:d.policy,branch:d.branch,insured:d.insured}]:[]);
 const policies=raw.filter(p=>p&&String(p.policy||'').trim()).map(p=>({policy:String(p.policy).trim(),branch:String(p.branch||fallbackBranch||'').trim(),insured:String(p.insured??'').trim()}));
 const out={date:String(d.date||'').trim()||hoy(),tipo,motivo,especificar:String(d.especificar??d.reason??''),ubicacion:String(d.ubicacion||'').trim()||[d.city,d.state].map(x=>String(x||'').trim()).filter(Boolean).join(', ')||'Tuxtla Gutiérrez, Chiapas',policies};
 out.receiving_name=String(d.receiving_name||'').trim();
 out.receiving_cua=String(d.receiving_cua||'').trim();
 out.firma_agente=String(d.firma_agente||d.firma||'').trim();
 out.firma_cliente=String(d.firma_cliente||'').trim();
 out.firma_cliente_asegurado=String(d.firma_cliente_asegurado||policies[0]?.insured||'').trim();
 out.firma_posiciones=d.firma_posiciones||{};
 return out;
}
// One table row; row index keeps every FormData key unique across the 1..8 rows.
export function policyRow(i,d={}){
 const n=i+1;
 return `<div class="policy-row" data-policy-row="${i}"><label class="policy-cell"><span class="policy-cell-label" aria-hidden="true">Número de póliza</span><input class="policy-input" name="policy${i}" data-field="policy" value="${escape(d.policy||'')}" required inputmode="numeric" pattern="[0-9]{9,10}" title="El número de póliza lleva 9 o 10 dígitos." maxlength="10" placeholder="9 o 10 dígitos" aria-label="Número de póliza ${n}"></label><label class="policy-cell"><span class="policy-cell-label" aria-hidden="true">Ramo</span><select class="policy-input" name="branch${i}" data-field="branch" aria-label="Ramo de la póliza ${n}">${options(BRANCHES,d.branch||'Vida')}</select></label><label class="policy-cell"><span class="policy-cell-label" aria-hidden="true">Nombre del asegurado</span><input class="policy-input" name="insured${i}" data-field="insured" value="${escape(d.insured||'')}" required minlength="3" maxlength="120" placeholder="Nombre completo" aria-label="Nombre del asegurado ${n}"></label><button type="button" class="button subtle small" data-action="remove-policy" ${i?'':'disabled'} aria-label="Quitar póliza ${n}">Quitar</button></div>`;
}
// Renumbers the rows so names stay unique and toggles the remove/add buttons.
function syncPolicyRows(box){
 const rows=[...box.querySelectorAll('[data-policy-row]')];
 rows.forEach((r,i)=>{r.dataset.policyRow=i;[['policy','policy'],['branch','branch'],['insured','insured']].forEach(([f,k])=>{const el=r.querySelector(`[data-field="${f}"]`);if(el)el.name=k+i;});const b=r.querySelector('[data-action="remove-policy"]');if(b)b.disabled=!i;});
 const add=box.parentElement&&box.parentElement.querySelector('[data-action="add-policy"]');if(add)add.disabled=rows.length>=8;
}
export function refreshPolicyRows(scope){const box=scope&&scope.querySelector('#policyRows');if(box)syncPolicyRows(box);}
export function addPolicyRow(box){
 if(!box)return false;
 const rows=box.querySelectorAll('[data-policy-row]').length;
 if(rows>=8)return false;
 box.insertAdjacentHTML('beforeend',policyRow(rows));
 syncPolicyRows(box);
 return true;
}
export function removePolicyRow(box,row){
 if(!box||!row||!box.contains(row))return false;
 if(box.querySelectorAll('[data-policy-row]').length<=1)return false;
 row.remove();syncPolicyRows(box);
 return true;
}
// Rebuilds the Motivo select for the chosen Tipo, keeping the selection when it still fits.
export function syncMotivos(form){
 if(!form)return;
 const tipo=form.querySelector('[name="tipo"]'),sel=form.querySelector('[name="motivo"]');
 if(!tipo||!sel)return;
 const allow=MOTIVOS_POR_TIPO[tipo.value]||MOTIVOS_POR_TIPO['1'],keep=sel.value;
 // El motivo sólo se pide en el Tipo 3; en Tipo 1 y 2 lo fija el tipo y el campo se oculta.
 const box=sel.closest('[data-motivo-field]');
 if(box)box.hidden=tipo.value!=='3';
 const placeholder=tipo.value==='3'?'Selecciona el motivo':'';
 sel.innerHTML=options(allow,tipo.value==='3'?(allow.includes(keep)?keep:''):allow[0],placeholder);
}
// Slider values are relative to the signature's official PDF box (-1=left/bottom, 0=center, 1=right/top).
const signatureBlock=(who,title,signature,coords={})=>`<details class="signature-fold" ${signature?'open':''}><summary>${title}</summary><div class="signature-block" data-signature="${who}"><div class="signature-head"><small>Opcional: dibuja o carga PNG/JPG. Si no firmas aquí, deja el espacio vacío para firma física.</small></div><canvas class="sign-canvas" data-sign-canvas="${who}" aria-label="Firma ${title}"></canvas><input type="hidden" data-signature-value name="firma_${who}" value="${escape(signature||'')}"><div class="actions"><label class="button secondary small">Cargar imagen<input type="file" accept="image/png,image/jpeg" data-sign-file hidden></label><button type="button" class="button subtle small" data-action="clear-signature">Limpiar firma</button></div><p class="error" data-sign-error hidden role="alert"></p><details class="signature-controls"><summary>Ajustar posición de esta firma en el PDF</summary><div class="form-grid">${[['x','Horizontal',0,-1,1,.1],['y','Vertical',0,-1,1,.1],['scale','Tamaño',1,.3,1.5,.05]].map(([axis,label,def,min,max,step])=>`<label class="field">${label}<input type="range" data-position="${axis}" data-who="${who}" min="${min}" max="${max}" step="${step}" value="${coords[axis]??def}"><small>${axis==='x'?'Izquierda / derecha':axis==='y'?'Abajo / arriba':'Escala de la firma'} · <output>${coords[axis]??def}</output></small></label>`).join('')}</div><small>Tras ajustar, pulsa «Actualizar PDF» para revisar la posición exacta.</small></details></div></details>`;
export function transferFields(d={},profile=null,fallbackBranch=''){
 const t=normalizeTransfer(d,fallbackBranch),list=t.policies.length?t.policies:[{}],motivos=MOTIVOS_POR_TIPO[t.tipo]||MOTIVOS_POR_TIPO['1'],p=profile||{};
 return `<h2 class="form-step"><span class="step-num" aria-hidden="true">1</span>Datos del traspaso</h2><div class="form-grid">${field('date','Fecha del documento',t.date,'type="date" required')}<label class="field">Tipo de movimiento<select name="tipo">${TIPOS.map(v=>`<option value="${v}" ${v===t.tipo?'selected':''}>${escape(TIPO_LABELS[v])}</option>`).join('')}</select></label><label class="field" data-motivo-field ${t.tipo==='3'?'':'hidden'}>Motivo<select name="motivo">${options(motivos,t.motivo,t.tipo==='3'?'Selecciona el motivo':'')}</select><small>El formato oficial tiene dos casillas para el Tipo 3: renuncia o cambio de residencia.</small></label>${field('ubicacion','Ubicación',t.ubicacion,'maxlength="120"')}</div>
 <div class="form-grid">${field('receiving_name','Nombre del agente receptor (editable)',t.receiving_name||p.full_name||'','required minlength="3" maxlength="120"')}${field('receiving_cua','CUA del agente receptor (editable)',t.receiving_cua||p.cua||'','required minlength="2" maxlength="30"')}</div>
 <dl class="facts"><div><dt>Folio (fijo)</dt><dd>F-</dd></div><div><dt>D.A. receptora (fija)</dt><dd>445</dd></div></dl><p class="muted">Los datos del agente se rellenan desde tu perfil, pero las modificaciones se guardan solo en este traspaso.</p>
 <h2 class="form-step"><span class="step-num" aria-hidden="true">2</span>Pólizas</h2><div class="policy-table"><div class="policy-head"><span>Número de póliza</span><span>Ramo</span><span>Nombre del asegurado</span><span></span></div><div id="policyRows">${list.map((x,i)=>policyRow(i,x)).join('')}</div><button type="button" class="button secondary small" data-action="add-policy" ${list.length>=8?'disabled':''}>＋ Agregar póliza</button><small>De 1 a 8 pólizas. Se conserva el número exactamente como lo escribas.</small></div>
 <h2 class="form-step"><span class="step-num" aria-hidden="true">3</span>Firmas (opcionales)</h2><label class="field">¿A qué asegurado pertenece la firma del cliente?<select name="firma_cliente_asegurado" data-insured-select data-selected="${escape(t.firma_cliente_asegurado||'')}"></select><small>Una firma no debe copiarse a pólizas de distintos asegurados.</small></label>
 ${signatureBlock('cliente','Firma del asegurado / cliente',t.firma_cliente,t.firma_posiciones?.cliente)}
 ${signatureBlock('agente','Firma del agente receptor',t.firma_agente,t.firma_posiciones?.agente)}
 <p class="callout">Ambas firmas son independientes y opcionales. La firma del cliente se aplica solo a sus pólizas; si hay varios asegurados, los demás espacios quedan sin firma. Las autorizaciones de la D.A. 445 siguen en blanco para firma física del coordinador.</p><p class="muted">El formato suministrado es de 2021. Confirma con GNP su vigencia antes de presentarlo.</p>`;
}
export function refreshInsuredOptions(form){
 const select=form?.querySelector('[data-insured-select]');if(!select)return;
 const names=[...new Set([...form.querySelectorAll('[data-field="insured"]')].map(el=>el.value.trim()).filter(Boolean))];
 const selected=select.value||select.dataset.selected||names[0]||'';
 select.innerHTML=names.map(n=>`<option value="${escape(n)}" ${n===selected?'selected':''}>${escape(n)}</option>`).join('');
 if(!names.includes(selected)&&names.length)select.value=names[0];
 select.dataset.selected=select.value;
}
export function transferData(form){
 const d=Object.fromEntries(new FormData(form));
 const tipo=String(d.tipo||'').trim();
 if(!TIPOS.includes(tipo))throw new Error('Selecciona el tipo de movimiento.');
 const allow=MOTIVOS_POR_TIPO[tipo];
 // El campo «Motivo» sólo se muestra en el Tipo 3; en Tipo 1 y 2 lo fija el tipo.
 const motivo=tipo==='3'?String(d.motivo||'').trim():allow[0];
 if(!allow.includes(motivo))throw new Error(tipo==='3'?'Selecciona el motivo del Tipo 3: renuncia o cambio de residencia.':'El motivo no corresponde al tipo de movimiento seleccionado.');
 const fecha=String(d.date||'').trim();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))throw new Error('Captura una fecha válida.');
 const especificar=String(d.especificar||'').trim();
 if(especificar.length>160)throw new Error('El motivo excede los 160 caracteres.');
 const ubicacion=String(d.ubicacion||'').trim()||'Tuxtla Gutiérrez, Chiapas';
 if(ubicacion.length>120)throw new Error('La ubicación excede los 120 caracteres.');
 const rows=[...form.querySelectorAll('[data-policy-row]')];
 if(!rows.length||rows.length>8)throw new Error('El formato admite de 1 a 8 pólizas por solicitud.');
 const seen=new Set();
 const policies=rows.map((row,i)=>{
  const policy=String((row.querySelector('[data-field="policy"]')||{}).value||'').trim();
  if(!/^[0-9]{9,10}$/.test(policy))throw new Error(`La póliza ${i+1} debe tener 9 o 10 dígitos.`);
  if(seen.has(policy))throw new Error(`La póliza ${policy} está repetida en la solicitud.`);seen.add(policy);
  const branch=String((row.querySelector('[data-field="branch"]')||{}).value||'').trim();
  if(!BRANCHES.includes(branch))throw new Error(`El ramo de la póliza ${policy} no es válido.`);
  const insured=String((row.querySelector('[data-field="insured"]')||{}).value||'').trim();
  if(insured.length<3||insured.length>120)throw new Error(`Captura el nombre del asegurado de la póliza ${policy}.`);
  return {policy,branch,insured};
 });
 const receiving_name=String(d.receiving_name||'').trim(),receiving_cua=String(d.receiving_cua||'').trim();
 if(receiving_name.length<3||receiving_name.length>120)throw new Error('Captura el nombre del agente receptor.');
 if(receiving_cua.length<2||receiving_cua.length>30)throw new Error('Captura la CUA del agente receptor.');
 const out={date:fecha,tipo,motivo,especificar,ubicacion,policies,receiving_name,receiving_cua};
 for(const who of ['cliente','agente']){
  const firma=String(d['firma_'+who]||'');
  if(firma){if(!firma.startsWith('data:image/png;base64,')||firma.length>40022)throw new Error('La firma '+who+' no es válida o excede el límite.');out['firma_'+who]=firma;}
 }
 if(out.firma_cliente){
  out.firma_cliente_asegurado=String(d.firma_cliente_asegurado||policies[0].insured);
  if(!policies.some(p=>p.insured===out.firma_cliente_asegurado))throw new Error('Selecciona el asegurado al que pertenece la firma.');
 }
 const coords={};for(const who of ['cliente','agente']){
  const block=form.querySelector(`[data-signature="${who}"]`);
  if(block){const values={};for(const el of block.querySelectorAll('[data-position]'))values[el.dataset.position]=Number(el.value);coords[who]=values;}
 }
 out.firma_posiciones=coords;
 return out;
}
export function suggestion(value){return /^CIGNEE/i.test(value.trim())?value.trim().replace(/^CIGNEE/i,'CIGNNE'):null;}

export const requestHint=type=>({
 'Seguimiento OT':'Comparte tu referencia y el ?ltimo avance conocido. Puedes registrar el tr?mite aunque todav?a no exista una OT.',
 'Consulta':'Describe tu duda y el resultado que necesitas; agrega una referencia si ya existe.',
 'Movimientos':'Describe el movimiento solicitado, los datos que cambian y la fecha deseada de aplicaci?n.',
 'Cancelaciones':'Indica la p?liza o referencia, el motivo y la fecha solicitada de cancelaci?n. Tu equipo revisar? los requisitos.',
 'Reembolsos':'Indica referencia, fecha del gasto y monto, si los conoces. Coordina los comprobantes por un canal autorizado.'
}[type]||'Describe el tr?mite y los datos relevantes para tu equipo.');
