import {db} from './api.js';
import {config} from './config.js';
const ENDPOINT=`${config.supabaseUrl}/functions/v1/caja-api`;
export const CAJA_MAX_BYTES=5_000_000,CAJA_MAX_FILES=5;
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const statusNames={borrador:'Borrador',pendiente_revision:'Pendiente de revisión',autorizada:'Autorizada',enviada_gnp:'Enviada a GNP',rechazada:'Rechazada'};
async function headers(extra={}){const {data:{session}}=await db.auth.getSession();if(!session)throw new Error('Inicia sesión para continuar.');return {apikey:config.publicKey,Authorization:`Bearer ${session.access_token}`,...extra};}
export async function cajaApi(action,payload={}){
 const response=await fetch(ENDPOINT,{method:'POST',cache:'no-store',headers:await headers({'Content-Type':'application/json'}),body:JSON.stringify({action,payload})});
 const body=await response.json().catch(()=>({}));if(!response.ok||body.ok===false)throw new Error(body.message||'No se pudo procesar la solicitud de Caja.');return body.data??body;
}
export async function cajaUpload(id,file){
 const response=await fetch(`${ENDPOINT}?action=upload&id=${encodeURIComponent(id)}`,{method:'POST',cache:'no-store',headers:await headers({'Content-Type':file.type,'x-file-name':encodeURIComponent(file.name)}),body:file});
 const body=await response.json().catch(()=>({}));if(!response.ok||body.ok===false)throw new Error(body.message||`No se pudo adjuntar ${file.name}.`);return body.data;
}
const input=(name,title,value='',attr='required maxlength="120"',type='text')=>`<label class="field">${title}<input type="${type}" name="${name}" value="${esc(value)}" ${attr}></label>`;
const select=(name,title,choices,required=true)=>`<label class="field">${title}<select name="${name}" ${required?'required':''}><option value="">Seleccionar…</option>${choices.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select></label>`;
// Google Form oficial de GNP (Caja Villahermosa). El envío lo hace SIEMPRE el
// coordinador: aquí solo generamos la URL pre-llenada para evitar transcripción
// manual. Mapeo entry.<id> <-> campo verificado contra el formulario real.
const GNP_FORM='https://docs.google.com/forms/d/e/1FAIpQLSciMe9zQXxrpATLm5llzuFoi13LcHgDExufpSXJZy7fC167og/viewform';
const GNP_AVISO='Reconozco que GNP ha puesto a mi disposición el Aviso de Privacidad Integral de Agentes y haber sido informado de su Aviso de Privacidad Integral dirigido a clientes.';
const GNP_FIELD={
 contact_email:'entry.163935595',agent_name:'entry.967897879',phone:'entry.1000022',agency:'entry.775677630',cua:'entry.123218129',
 reference:'entry.967112212',currency:'entry.133473609',contractor:'entry.314937741',previous_folio:'entry.1346696626',
 procedure:'entry.744568254',branch:'entry.320488227',business_line:'entry.534483041',concept:'entry.1000027',
 amount:'entry.1125362026',comments:'entry.1116002647'};
export function gnpPrefillUrl(d){
 const p=new URLSearchParams();
 const add=(k,v)=>{if(v!=null&&String(v).trim()!=='')p.append(GNP_FIELD[k],String(v));};
 for(const k of Object.keys(GNP_FIELD))add(k,d[k]);
 // El medio de pago en GNP es de selección única; usamos el primero marcado.
 if(Array.isArray(d.payment_methods)&&d.payment_methods[0])p.append('entry.1086671097',d.payment_methods[0]);
 if(d.privacy_accepted)p.append('entry.173838669',GNP_AVISO);
 return `${GNP_FORM}?${p.toString()}`;
}
// Datos que ya se conocen: se muestran para verificarlos y viajan como campos ocultos.
const KNOWN=profile=>[['agent_name','Agente',profile.full_name],['cua','CUA',profile.cua],['agency','Dirección de agencia','445'],['contact_email','Confirmación del coordinador','edgar.rodriguez@aguilar-asociados.com']];
export function cajaView(profile){
 return `<div class="page-heading"><div><p class="eyebrow">SERVICIOS DE CAJA · GNP</p><h1>Solicitudes de Caja</h1><p>Captura tu trámite aquí. El coordinador revisa y realiza el envío a GNP por el canal autorizado.</p></div></div>
 <section class="card stack caja-card"><h2>Nueva solicitud</h2>
 <form id="cajaForm" class="stack">
 <div class="quick-routes"><span class="muted">Rutas rápidas:</span><button type="button" class="button secondary small" data-caja-action="quick-aplicaciones">Aplicaciones</button><button type="button" class="button secondary small" data-caja-action="quick-sart">Referencia SART</button><button type="button" class="button secondary small" data-caja-action="quick-facturas">Facturas</button></div>
 <h3><span class="step-num" aria-hidden="true">1</span>Datos generales</h3><dl class="facts caja-known">${KNOWN(profile).map(([,title,value])=>`<div><dt>${title}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${KNOWN(profile).map(([name,,value])=>`<input type="hidden" name="${name}" value="${esc(value)}">`).join('')}
 <div class="form-grid">${input('phone','Número de teléfono',profile.phone,'required maxlength="30" autocomplete="tel"','tel')}${input('reference','No. póliza / cobranza / contrato / OT','','required maxlength="80"')}${select('currency','Moneda',['Pesos','Dólares'])}${input('contractor','Nombre del contratante','','required maxlength="150"')}${input('previous_folio','Folio anterior (opcional)','','maxlength="80"')}</div>
 <h3><span class="step-num" aria-hidden="true">2</span>Trámite, ramo y línea</h3><div class="form-grid">${select('procedure','Trámite',['Aclaraciones','Aplicaciones','Devoluciones','Referencia SART','Autorización de pago con Tarjeta','Recibos/Facturas'])}${select('branch','Ramo',['Autos','GMM','Vida','Daños'])}${select('business_line','Línea de negocio (opcional)',['Individual','Grupo'],false)}</div>
 <h3><span class="step-num" aria-hidden="true">3</span>Concepto y medio de pago</h3><div class="form-grid">${select('concept','Concepto',['Pago de Prima','Aportaciones','Abono o pago a préstamo','Rehabilitación','Complemento','Otro'])}${input('amount','Importe (mismo tipo de moneda de la póliza)','','required inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" title="Escribe solo números, sin comas ni signo de pesos. Ejemplo: 1500.50" maxlength="20"')}</div>
 <fieldset class="caja-payment"><legend>Medio de pago (elige uno o varios)</legend>${['Efectivo','Cheque','Transferencia','Tarjeta','N/A'].map(v=>`<label class="check"><input type="checkbox" name="payment_methods" value="${esc(v)}"> ${esc(v)}</label>`).join('')}</fieldset>
 <h3><span class="step-num" aria-hidden="true">4</span>Comentarios y documentos</h3>
 <label class="field">Comentarios adicionales (opcional)<textarea name="comments" maxlength="1800" rows="3" placeholder="Describe el trámite. No captures números completos de tarjetas, CVV ni contraseñas."></textarea></label>
 <label class="field">Documentos adjuntos (opcional)<input id="cajaAttachments" name="attachments" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xlsx,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"><small>Máximo 5 archivos, hasta 5 MB por archivo. Admite PDF, JPG, PNG o XLSX.</small></label>
 <p class="file-counter" id="cajaFileCounter" role="status" aria-live="polite">0 de 5 archivos seleccionados.</p>
 <ul class="file-list" id="cajaFileList"></ul>
 <label class="check"><input type="checkbox" name="privacy_accepted" required> Reconozco que fui informado del aviso de privacidad aplicable a mi trámite ante GNP.</label>
 <label class="field" id="cajaCopyFallback" hidden>Copia este mensaje<textarea readonly rows="8"></textarea></label>
 <div class="form-error" role="alert"></div><div class="actions"><button class="button" type="submit">Enviar al coordinador para revisión</button><button type="button" class="button secondary" data-caja-action="copy-whatsapp">Copiar información para WhatsApp</button></div>
 </form></section>
 <section class="card caja-card" style="margin-top:20px"><div class="section-head"><h2>Mis solicitudes de Caja</h2><button type="button" class="button secondary small" data-caja-action="refresh">Actualizar</button></div><div id="cajaList" aria-live="polite"><p>Cargando solicitudes…</p></div><div id="cajaDetail"></div></section>`;
}
// UX-05: contador y detalle visual de adjuntos (0–5). SOLO lectura/presentación:
// no valida, no limita ni altera FormData; la validación real sigue en validateCajaFiles.
const fmtBytes=n=>n<1000?`${n} B`:n<1e6?`${(n/1e3).toFixed(1)} KB`:`${(n/1e6).toFixed(2)} MB`;
export function updateCajaFileCounter(form){
 const input=form?.elements?.attachments;if(!input)return;
 const counter=document.getElementById('cajaFileCounter'),list=document.getElementById('cajaFileList');
 if(!counter||!list)return;
 const files=[...input.files];
 counter.textContent=`${files.length} de ${CAJA_MAX_FILES} archivos seleccionados.`;
 counter.classList.toggle('over-limit',files.length>CAJA_MAX_FILES);
 if(files.length>CAJA_MAX_FILES)counter.textContent=`${files.length} archivos seleccionados. El máximo es ${CAJA_MAX_FILES}: quita algunos antes de enviar.`;
 list.innerHTML=files.map(f=>`<li><span class="file-name">${esc(f.name)}</span><span class="file-size">${fmtBytes(f.size)}</span></li>`).join('');
}
export function validateCajaFiles(files){
 if(files.length>CAJA_MAX_FILES)throw new Error('Solo puedes adjuntar hasta cinco archivos.');
 const types={'application/pdf':['pdf'],'image/jpeg':['jpg','jpeg'],'image/png':['png'],'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['xlsx']};
 for(const f of files){const ext=f.name.split('.').pop()?.toLowerCase();if(!types[f.type]?.includes(ext))throw new Error(`Formato no admitido: ${f.name}.`);if(f.size<1||f.size>CAJA_MAX_BYTES)throw new Error(`El archivo ${f.name} supera 5 MB o está vacío.`);}
}
export async function createCaja(form){
 const data=Object.fromEntries(new FormData(form));
 delete data.attachments;
 data.payment_methods=[...form.querySelectorAll('[name="payment_methods"]:checked')].map(x=>x.value);
 data.privacy_accepted=form.elements.privacy_accepted.checked;
 const files=[...form.elements.attachments.files];validateCajaFiles(files);
 const fingerprint=JSON.stringify(files.map(f=>[f.name,f.size,f.lastModified]));
 if(form.dataset.cajaFingerprint&&form.dataset.cajaFingerprint!==fingerprint)throw new Error('No cambies la selección de archivos durante el reintento. Completa el borrador desde Mis solicitudes.');
 form.dataset.cajaFingerprint=fingerprint;
 if(!data.payment_methods.length)throw new Error('Selecciona al menos un medio de pago.');
 if(!form.dataset.cajaDraftId){const result=await cajaApi('create',{data});form.dataset.cajaDraftId=result.id;}
 const id=form.dataset.cajaDraftId;
 // Track uploaded indices in this form; if the connection fails, retry without duplicating successes.
 const completed=new Set(JSON.parse(form.dataset.cajaUploaded||'[]'));
 for(let i=0;i<files.length;i++)if(!completed.has(i)){
  await cajaUpload(id,files[i]);completed.add(i);form.dataset.cajaUploaded=JSON.stringify([...completed]);
 }
 await cajaApi('submit',{id});delete form.dataset.cajaDraftId;delete form.dataset.cajaUploaded;delete form.dataset.cajaFingerprint;
 return id;
}
const statusTag=s=>`<span class="badge ${esc(s)}">${esc(statusNames[s]||s)}</span>`;
export async function loadCaja(){
 const list=document.getElementById('cajaList');if(!list)return;
 const rows=await cajaApi('list');
 list.innerHTML=rows.length?rows.map(r=>`<div class="doc-row"><div><strong>${esc(r.data?.reference||'Sin referencia')}</strong> · ${esc(r.data?.procedure||'')}<br><small>${new Date(r.created_at).toLocaleDateString('es-MX')} · ${statusTag(r.status)}</small></div><button type="button" class="button secondary small" data-caja-action="open" data-caja-id="${esc(r.id)}">Ver detalle</button></div>`).join(''):'<p class="muted">Aún no has registrado solicitudes de Caja.</p>';
}
export async function showCaja(id){
 const el=document.getElementById('cajaDetail');if(!el)return;
 const {request:r,files}=await cajaApi('get',{id});
 const f=r.data||{},isDraft=r.status==='borrador';
 el.innerHTML=`<section class="caja-detail"><div class="section-head"><h3>Detalle de ${esc(f.reference||'solicitud')}</h3>${statusTag(r.status)}</div><dl class="facts">${[['Trámite',f.procedure],['Ramo',f.branch],['Concepto',f.concept],['Contratante',f.contractor],['Importe',`${f.amount||''} ${f.currency||''}`],['CUA',f.cua],['Folio anterior',f.previous_folio],['Referencia de GNP',r.gnp_reference]].map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v||'—')}</dd></div>`).join('')}</dl><h4>Documentos</h4>
 ${files.filter(x=>!x.deleted_at).length?files.filter(x=>!x.deleted_at).map(x=>`<div class="doc-row"><span>${esc(x.filename)} · ${(x.bytes/1e6).toFixed(2)} MB</span>${isDraft?`<button class="button subtle small" data-caja-action="delete-file" data-caja-id="${esc(id)}" data-file-id="${esc(x.id)}">Quitar</button>`:''}</div>`).join(''):r.attachments_purged_at?'<p class="muted">Los documentos temporales ya se eliminaron.</p>':'<p class="muted">No hay archivos adjuntos.</p>'}
 ${isDraft?`<div class="stack"><label class="field">Adjuntar más documentos al borrador<input id="cajaDraftFiles" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.xlsx"></label><p class="muted">Máximo 5 documentos por solicitud, 5 MB cada uno.</p><div class="actions"><button type="button" class="button secondary" data-caja-action="upload-draft" data-caja-id="${esc(id)}">Subir archivos</button><button type="button" class="button" data-caja-action="submit-draft" data-caja-id="${esc(id)}">Enviar a revisión</button></div></div>`:''}
 ${r.review_note?`<p class="callout">Nota del coordinador: ${esc(r.review_note)}</p>`:''}
 ${isDraft?'':`<div class="actions"><button type="button" class="button" data-caja-action="gnp-open" data-caja-id="${esc(id)}">Abrir en GNP pre-llenado</button></div>`}
 <p class="muted">Al enviar, se abre el formulario oficial de GNP ya pre-llenado con los datos de esta solicitud. Revisa cada campo y da Enviar; el folio llega por correo.</p></section>`;
}
export async function cajaAction(button){
 const action=button.dataset.cajaAction,id=button.dataset.cajaId;
 if(action==='copy-whatsapp'){
  const form=document.getElementById('cajaForm');if(!form)return '';
  const d=Object.fromEntries(new FormData(form));
  const labels={agent_name:'Agente',cua:'CUA',phone:'Teléfono',reference:'Referencia',contractor:'Contratante',procedure:'Trámite',branch:'Ramo',concept:'Concepto',amount:'Importe',currency:'Moneda',comments:'Comentarios'};
  const text=['Solicitud de Caja · D.A. 445',...Object.entries(labels).filter(([k])=>String(d[k]||'').trim()).map(([k,label])=>`${label}: ${String(d[k]).trim()}`)].join('\n');
  try{await navigator.clipboard.writeText(text);return 'Información copiada. Pégala en WhatsApp para compartirla con tu coordinador.';}
  catch{const fallback=form.querySelector('#cajaCopyFallback');fallback.hidden=false;const area=fallback.querySelector('textarea');area.value=text;area.focus();area.select();return 'Selecciona y copia el mensaje mostrado.';}
 }
 if(action==='refresh'){await loadCaja();return 'Listado actualizado.';}
 if(action==='open'){await showCaja(id);return '';}
 if(action==='delete-file'){if(!confirm('¿Eliminar este documento temporal?'))return '';await cajaApi('delete_file',{id,file_id:button.dataset.fileId});await showCaja(id);return 'Adjunto eliminado.';}
 if(action==='upload-draft'){
  const files=[...document.querySelector('#cajaDraftFiles')?.files||[]];
  if(!files.length)throw new Error('Selecciona los documentos.');validateCajaFiles(files);
  const detail=await cajaApi('get',{id});if(files.length+detail.files.filter(f=>!f.deleted_at).length>CAJA_MAX_FILES)throw new Error('No puedes superar cinco adjuntos.');
  for(const file of files)await cajaUpload(id,file);await showCaja(id);return 'Archivos añadidos.';
 }
 if(action==='submit-draft'){await cajaApi('submit',{id});await loadCaja();await showCaja(id);return 'Solicitud enviada a revisión.';}
 if(action==='gnp-open'){
  // La pestaña se abre en el mismo toque: Safari (iPhone) bloquea window.open
  // después de esperar al servidor. Sin opener para que GNP no controle el portal.
  const tab=window.open('','_blank');
  if(!tab)throw new Error('Tu navegador bloqueó la nueva pestaña. Permite ventanas emergentes para este portal y vuelve a intentarlo.');
  try{const {request}=await cajaApi('get',{id});tab.opener=null;tab.location=gnpPrefillUrl(request.data);}
  catch(err){tab?.close();throw err;}
  return 'Formulario de GNP abierto pre-llenado. Revisa y envía.';
 }
 const quickRoutes={'quick-aplicaciones':{procedure:'Aplicaciones',concept:'Pago de Prima'},'quick-sart':{procedure:'Referencia SART'},'quick-facturas':{procedure:'Recibos/Facturas'}};
 if(quickRoutes[action]){
  const form=document.getElementById('cajaForm');if(!form)return '';
  for(const [name,value] of Object.entries(quickRoutes[action])){const el=form.elements[name];if(el)el.value=value;}
  form.scrollIntoView({behavior:'smooth',block:'start'});
  return 'Ruta rápida aplicada. Completa los campos restantes.';
 }
 return '';
}
