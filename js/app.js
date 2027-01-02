import {db,command,rows,listRequests,downloadTransfer,previewTransfer} from './api.js';
import {TYPES,REFERENCE_KINDS,BRANCHES,STATES,label,escape as e,date,options,badge,field,gmmGuide,gnpAppGuide,transferFields,transferData,normalizeTransfer,tipoLabel,syncMotivos,addPolicyRow,removePolicyRow,refreshPolicyRows,refreshInsuredOptions,suggestion,requestHint,statusNext} from './domain.js';
import {initSignature,clearSignature} from './signature.js';
import {h107View,resetH107} from './h107/view.js';
import {mountCotizador,resetCotizador,unmountCotizador} from './cotizador/view.js';
import {emailDeCua,esCorreoReal,identificadorDeAcceso,normalizeEmail,validateContactEmail} from './credentials.js';
import {cajaView,loadCaja,createCaja,cajaAction,updateCajaFileCounter} from './caja.js';
import {canUse} from './portal-access.js';
import {readOfflineAccess,clearOfflineAccess} from './cotizador/offline-access.js';
import {videoGuides} from './guide-videos.js';
import {initFieldErrors} from './field-errors.js';
import {ordenesView,ordenesHome,ordenesSubmit,ordenesClick,resetOrdenes,openFromHash} from './ordenes/view.js';

const root=document.querySelector('#app');
const state={session:null,profile:null,route:'home',authMode:'login',recovery:false,detail:null,filters:{},page:0,list:null};
let renderVersion=0,noticeTimer,pollBusy=false,lastContentHtml=null;
const icon=paths=>`<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">${paths}</svg>`;
// El orden es la jerarquía del portal: el Cotizador va primero.
const nav=[
  ['cotizador',icon('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>'),'Cotizador'],
  ['home',icon('<path d="M4 11l8-7 8 7M6 10v10h12V10"/>'),'Mi resumen'],
  ['ordenes',icon('<path d="M9 4h6v3H9zM9 5H6v16h12V5h-3M9 12h6M9 16h6"/>'),'Órdenes de trabajo'],
  ['transfer',icon('<path d="M4 8h15l-4-4M20 16H5l4 4"/>'),'Traspaso de cartera'],
  ['caja',icon('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>'),'Servicios de Caja'],
  ['h107',icon('<path d="M13 3H6v18h12V8zM13 3v5h5M9 16l6-6"/>'),'Generador H107'],
  ['profile',icon('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),'Mi perfil'],
  ['help',icon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>'),'Ayuda y Guía']
];
// Alcance del portal por agente. 'permission' decide SOLO el Cotizador; los
// subagentes creados desde el dashboard llegan con can_transfer y can_h107 en
// false, así que no ven Traspaso de cartera ni Generador H107. Quien se
// auto-registra en el portal nace con ambas en true.
// Alcance del portal por agente: ver js/portal-access.js.
const navItems=()=>nav.filter(([r])=>canUse(r,state.profile)&& (navigator.onLine!==false || r==='cotizador'));
// Fase D — Vista cómoda: escala de texto persistida como preferencia NO sensible.
// Solo se guarda "aa_ui_scale=v1:<nivel>" (nada personal ni de sesión).
const AA_SCALES=['small','normal','comfortable','large','xlarge'];
const AA_ZOOM={small:0.9,normal:1,comfortable:1.12,large:1.25,xlarge:1.4};
const AA_LABEL={small:'Pequeña',normal:'Normal',comfortable:'Cómoda',large:'Grande',xlarge:'Muy grande'};
const aaLevel=()=>AA_SCALES.includes(document.documentElement.dataset.aaScale)?document.documentElement.dataset.aaScale:'normal';
function applyAaScale(level){
 level=AA_SCALES.includes(level)?level:'normal';
 document.documentElement.dataset.aaScale=level;
 document.documentElement.style.zoom=String(AA_ZOOM[level]);
 try{localStorage.setItem('aa_ui_scale','v1:'+level);}catch{/* Preferencia no crítica: si no persiste, el portal sigue funcionando. */}
 const out=document.getElementById('aaScaleLevel');if(out)out.textContent=AA_LABEL[level];
 const comfort=document.querySelector('[data-action="aa-comfort"]');if(comfort)comfort.setAttribute('aria-pressed',String(level==='comfortable'));
}
function stepAaScale(delta){
 const i=AA_SCALES.indexOf(aaLevel());
 applyAaScale(AA_SCALES[Math.min(AA_SCALES.length-1,Math.max(0,i+delta))]);
}
// Los fallos de red del navegador llegan en inglés y sin contexto ('Failed to fetch',
// 'Load failed' en Safari). Sólo se traducen esos; los mensajes del backend se muestran tal cual.
const NETWORK_ERROR=/^(TypeError: )?(Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed|The network connection was lost\.?)$/i;
function friendly(text){const m=String(text??'');return NETWORK_ERROR.test(m.trim())?'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.':m;}
function notice(text){const n=document.querySelector('#notice');n.textContent=friendly(text);clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.textContent='',7000);}
function brand(){return '<div class="brand"><img src="./assets/aguilar-logo.png" alt="" width="376" height="397"><div>Aguilar & Asociados<small>PORTAL DE AGENTES</small></div></div>';}
function errorBox(err){return `<p class="error" role="alert">${e(friendly(err.message))}</p>`;}
// Si falla sólo el listado de Caja, el formulario de captura debe seguir disponible.
async function loadCajaSafe(){try{await loadCaja();}catch(err){const list=document.querySelector('#cajaList');if(!list)throw err;list.innerHTML=errorBox(err)+'<button type="button" class="button secondary small" data-caja-action="refresh">Reintentar</button>';}}
// Al cambiar de pantalla (no en refrescos ni al reenviar en la misma solicitud) se vuelve al inicio.
let lastRouteKey='';
function resetScrollFor(key,quiet){if(!quiet&&key!==lastRouteKey)window.scrollTo(0,0);lastRouteKey=key;}
function empty(title,description){return `<div class="empty"><div class="empty-symbol" aria-hidden="true">▤</div><h3>${e(title)}</h3><p>${e(description)}</p></div>`;}
function heading(title,description,action=''){return `<div class="page-heading"><div><h1>${e(title)}</h1><p>${e(description)}</p></div>${action}</div>`;}
let shellKey='';
const crumbTitle=()=>nav.find(n=>n[0]===state.route)?.[2]||{orden:'Detalle de la orden','orden-new':'Nueva orden de trabajo',requests:'Solicitudes anteriores'}[state.route]||'Detalle de solicitud';
// Reconstruir todo el DOM en cada navegación vaciaba #content mientras llegaban los
// datos y volvía a decodificar el logo: eso se veía como un parpadeo. El armazón sólo
// se repinta si cambia la estructura del menú; si no, sólo se sincroniza lo dinámico.
function shell(){const visibleNav=navItems();const key=visibleNav.map(([r])=>r).join(',');if(root.querySelector('.shell')&&key===shellKey){syncShell();return;}shellKey=key;lastContentHtml=null;root.innerHTML=`<div class="shell"><aside class="sidebar"><div class="sidebar-header">${brand()}<button type="button" class="sidebar-menu-toggle" data-action="nav-toggle" aria-controls="aa-sidebar-menu" aria-expanded="false"><span aria-hidden="true">☰</span> Menú</button></div><div class="sidebar-nav-block" id="aa-sidebar-menu"><p class="nav-label">MI ESPACIO</p><nav class="nav" aria-label="Navegación principal">${visibleNav.map(([r,icon,title])=>`<button data-route="${r}" class="${state.route===r?'active':''}" ${state.route===r?'aria-current="page"':''}><span aria-hidden="true">${icon}</span><span>${title}</span></button>`).join('')}</nav></div><section class="sidebar-bottom" aria-label="Soporte del equipo"><div class="sidebar-support-heading"><small>ESTAMOS PARA APOYARTE</small><p>Tu equipo, siempre cerca.</p></div><a class="button secondary small sidebar-support-wa" href="https://wa.me/522294502492" target="_blank" rel="noopener noreferrer" aria-label="Contactar al coordinador por WhatsApp"><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true" focusable="false"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg><span class="sidebar-wa-label">WhatsApp del coordinador</span></a><a class="sidebar-support-tel" href="tel:+522294502492">O llamar al coordinador</a><button type="button" class="button secondary small" data-action="install" hidden>Instalar la app</button></section></aside><div class="main"><header class="topbar"><span class="crumb">Portal de agentes &nbsp; / &nbsp; <strong>${e(crumbTitle())}</strong></span><div class="actions"><div class="aa-scale" role="group" aria-label="Tamaño del texto"><button type="button" class="aa-scale-btn" data-action="aa-down" aria-label="Reducir el tamaño del texto">A−</button><span class="aa-scale-value" id="aaScaleLevel" aria-live="polite">${AA_LABEL[aaLevel()]}</span><button type="button" class="aa-scale-btn" data-action="aa-up" aria-label="Aumentar el tamaño del texto">A+</button><button type="button" class="aa-scale-btn aa-comfort" data-action="aa-comfort" aria-pressed="${aaLevel()==='comfortable'}" title="Vista cómoda: texto más grande y más aire">Vista cómoda</button></div><span class="online">Sesión segura</span><span class="avatar" aria-label="Perfil">${e((state.profile?.full_name||'A').split(' ').slice(0,2).map(n=>n[0]).join(''))}</span><button class="button subtle small" data-action="logout">Salir</button></div></header><main id="content" tabindex="-1"><p>Cargando…</p></main></div></div>`;syncInstall();}
// Actualiza sólo lo que cambia entre rutas (ruta activa del nav y migajas) sin
// reconstruir el armazón: el parpadeo venía de repintar root entero en cada route().
function syncShell(){
 root.querySelectorAll('.nav button[data-route]').forEach(b=>{
  const active=b.dataset.route===state.route;
  b.classList.toggle('active',active);
  if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 });
 const crumb=root.querySelector('.topbar .crumb strong');
 if(crumb)crumb.textContent=crumbTitle();
 const avatar=root.querySelector('.topbar .avatar');
 if(avatar)avatar.textContent=(state.profile?.full_name||'A').split(' ').slice(0,2).map(n=>n[0]).join('');
 syncInstall();
}
// Instalación PWA: Chromium avisa con beforeinstallprompt; iOS Safari no lo hace y
// sólo ofrece instrucciones. El botón vive en el shell y sólo se muestra si sirve.
let deferredInstall=null;
const standaloneApp=()=>window.matchMedia?.('(display-mode: standalone)').matches||window.navigator.standalone===true;
const installHintIOS=/iP(hone|ad|od)/.test(navigator.userAgent);
function syncInstall(){const b=root.querySelector('[data-action="install"]');if(b)b.hidden=standaloneApp()||(!deferredInstall&&!installHintIOS);}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstall=event;syncInstall();});
window.addEventListener('appinstalled',()=>{deferredInstall=null;syncInstall();notice('App instalada. Ya puedes abrirla desde tu pantalla de inicio.');});
const SHOW_PASSWORD='<button type="button" class="button subtle small show-password" data-action="toggle-password" aria-pressed="false">Mostrar contraseña</button>';
function authView(){
 const mode=state.recovery?'password':state.authMode;
 root.innerHTML=`<main class="auth" id="content"><section class="auth-story">${brand()}<div><div class="story-rule"></div><p class="eyebrow">CONTIGO, EN CADA PASO</p><h1>Más claridad.<br>Mejor seguimiento.<br><em>Siempre conectados.</em></h1><p>Un solo espacio para tus solicitudes y comunicación con el equipo de Aguilar & Asociados.</p></div><small class="story-footer">AGUILAR & ASOCIADOS &nbsp; · &nbsp; ACOMPAÑAMOS TU CRECIMIENTO</small></section><section class="auth-main"><div class="auth-form"><p class="eyebrow">BIENVENIDO A TU PORTAL</p><h2>${mode==='register'?'Forma parte de tu equipo conectado':mode==='reset'?'Recupera tu acceso':mode==='password'?'Define tu nueva contraseña':'Es bueno tenerte de vuelta'}</h2><p class="muted">${mode==='login'?'Ingresa con tu CUA y contraseña para dar seguimiento a lo que importa.':mode==='register'?'Crea tu cuenta con tu CUA y contraseña; tu coordinador valida tu alta.':'El correo de contacto no recupera el acceso: tu coordinador restablece tu contraseña si la olvidas.'}</p>${['login','register'].includes(mode)?`<div class="auth-tabs"><button data-auth="login" class="${mode==='login'?'active':''}">Iniciar sesión</button><button data-auth="register" class="${mode==='register'?'active':''}">Crear cuenta</button></div>`:''}${mode==='reset'?`<div class="callout stack"><strong>Tu acceso es con CUA y contraseña.</strong><p>El correo de contacto no recupera el acceso. Si olvidaste tu contraseña, contacta a tu coordinador al <a href="tel:+522294502492">229 450 2492</a> para que la restablezca.</p></div>`:`<form id="authForm" class="stack" data-mode="${mode}">${mode==='register'?`${field('full_name','Nombre completo','','required autocomplete="name" minlength="3" maxlength="120"') }<div class="form-grid">${field('cua','CUA','','required minlength="2" maxlength="30"')}${field('phone','Teléfono','','required type="tel" autocomplete="tel" minlength="7" maxlength="30"')}</div>${field('email','Correo de contacto (opcional)','','type="email" autocomplete="email" inputmode="email" maxlength="254" placeholder="tu.correo@ejemplo.com"')}<small class="muted">Tu acceso sigue siendo con CUA y contraseña; el correo es solo para que el equipo te contacte.</small>`:''}${mode==='login'?field('identifier','CUA o correo','','required autocomplete="username" maxlength="254" autocapitalize="none" spellcheck="false"'):''}${mode!=='reset'?field('password',mode==='password'?'Nueva contraseña':'Contraseña','','required type="password" autocomplete="'+(mode==='login'?'current-password':'new-password')+'" minlength="12" maxlength="128"'):''}${['register','password'].includes(mode)?field('confirm','Confirma la contraseña','','required type="password" autocomplete="new-password" minlength="12" maxlength="128"'):''}${mode==='login'?'':'<small class="muted">La contraseña debe tener al menos 12 caracteres.</small>'}${SHOW_PASSWORD}<div id="formError" aria-live="polite"></div><button class="button" type="submit">${mode==='register'?'Crear mi cuenta →':mode==='password'?'Guardar contraseña':'Entrar a mi portal →'}</button></form>`}${mode==='password'?'':`<button class="button subtle" data-auth="${mode==='login'?'reset':'login'}">${mode==='login'?'¿Olvidaste tu contraseña?':'Volver a iniciar sesión'}</button>`}<p class="auth-foot">¿Necesitas ayuda? <a href="tel:+522294502492">229 450 2492</a><br>El CUA identifica tu perfil; tu acceso se protege con contraseña.</p></div></section></main>`;
 // Existing administrative passwords may predate the new registration policy.
 if(mode==='login')document.querySelector('[name=password]').removeAttribute('minlength');
}
async function boot(){
 try{
  const {data:{session},error:sessionError}=await db.auth.getSession();if(sessionError)throw sessionError;state.session=session;
  if(!session||state.recovery){authView();return;}
  let profile=(await rows('agent_profiles',{id:session.user.id}))[0];
  if(!profile){
   const m=session.user.user_metadata||{};
   if(!m.full_name||!m.cua||!m.phone){state.profile=null;shell();lastContentHtml=null;document.querySelector('#content').innerHTML=heading('Completa tu perfil','Tu identidad será validada por un administrador.')+`<form id="completeProfile" class="card stack">${field('full_name','Nombre completo','','required minlength="3" maxlength="120"')}${field('cua','CUA','','required minlength="2" maxlength="30"')}${field('phone','Teléfono','','required minlength="7" maxlength="30"')}${field('email','Correo de contacto (opcional)','','type="email" autocomplete="email" inputmode="email" maxlength="254" placeholder="tu.correo@ejemplo.com"')}<button class="button">Solicitar aprobación</button><div class="form-error" role="alert"></div></form>`;return;}
   profile=await command('profile',{full_name:m.full_name,cua:m.cua,phone:m.phone,email:m.contact_email??(esCorreoReal(m.email)?m.email:'')});
  }
  state.profile=profile;if(profile.status!=='activo'||profile.permission==='limitada')clearOfflineAccess();await route(state.route);updateOfflineShell();
 }catch(err){authView();notice(err.message);}
}
function pending(){const p=state.profile;return heading('Tu cuenta está en revisión','Tu equipo verificará tu identidad y CUA.')+`<section class="card stack">${badge(p.status)}<h2>${e(p.full_name)}</h2><p>CUA ${e(p.cua)}</p><p>${p.status==='pendiente_aprobacion'?'Ya recibimos tu alta. Cuando sea aprobada podrás crear y consultar solicitudes.':p.status==='suspendido'?'El acceso operativo está suspendido. Contacta a tu coordinador.':'Tu alta requiere revisión. Contacta a tu coordinador para aclarar los datos.'}</p><div class="actions"><button class="button" data-action="refresh-profile">Revisar aprobación</button><a class="button secondary" href="tel:+522294502492">Llamar al coordinador</a></div></section>`;}
// The signature widget lives inside the rendered transfer forms only.
function mountSignature(){
 document.querySelectorAll('[data-sign-canvas]').forEach(canvas=>initSignature({canvas}));
 const form=document.querySelector('#requestForm,#transferEdit');if(form)refreshInsuredOptions(form);
}
const previews=new WeakMap();
function clearPreview(form){
 const old=previews.get(form);if(old)Object.values(old.urls).forEach(url=>URL.revokeObjectURL(url));
 previews.delete(form);
}
async function showTransferPreview(form){
 if(!form.reportValidity())return;
 const data=transferData(form),el=form.querySelector('#transferPreview');
 if(!el)throw new Error('No se encontró la sección de vista previa.');
 el.hidden=false;el.innerHTML='<p role="status">Preparando los dos PDF originales…</p>';
 // Parallel requests: carta and solicitud originate from the SAME generator as saved downloads.
 try{
  const [solicitud,carta]=await Promise.all(['solicitud','carta'].map(k=>previewTransfer(data,k)));
  const urls={solicitud:URL.createObjectURL(solicitud),carta:URL.createObjectURL(carta)};
  clearPreview(form);previews.set(form,{urls,snapshot:JSON.stringify(data)});
  el.innerHTML=`<section class="preview"><h3>Vista previa real · documentos sin guardar</h3><p>Revisa los datos y la posición de ambas firmas antes de confirmar.</p><div class="actions"><button type="button" class="button secondary small" data-action="preview-kind" data-kind="solicitud" aria-pressed="true">Solicitud GNP</button><button type="button" class="button secondary small" data-action="preview-kind" data-kind="carta" aria-pressed="false">Carta del asegurado</button><button type="button" class="button subtle small" data-action="preview-transfer">Actualizar PDF</button><button type="button" class="button subtle small" data-action="focus-signature" data-who="cliente">Agregar / ajustar firma del cliente</button><button type="button" class="button subtle small" data-action="focus-signature" data-who="agente">Agregar / ajustar firma del agente</button></div><div class="actions"><a class="button secondary small" href="${urls.solicitud}" target="_blank" rel="noopener">Abrir solicitud PDF</a><a class="button secondary small" href="${urls.carta}" target="_blank" rel="noopener">Abrir carta PDF</a></div><iframe class="transfer-pdf-frame" title="Vista previa del PDF real de traspaso" src="${urls.solicitud}"></iframe><p class="muted">La vista previa usa la plantilla oficial privada. Los documentos definitivos se generan después de guardar. Si cambias algún dato o firma, pulsa «Actualizar PDF».</p></section>`;
 }catch(err){el.innerHTML=`<p class="error" role="alert">${e(err.message)}</p>`;throw err;}
}

async function route(name,id,quiet){
 if(navigator.onLine===false){
   if(!readOfflineAccess() || !state.session || state.profile?.status!=='activo'){
     document.querySelector('#notice').textContent='Sin conexión. Abre el cotizador con internet para habilitarlo antes de salir.';
     return;
   }
   name='cotizador';
 }
 if(name==='new')name='orden-new';
 if(!canUse(name,state.profile))name='home';
 if(state.route==='cotizador')unmountCotizador();
 const previous=document.querySelector('#requestForm,#transferEdit');if(previous)clearPreview(previous);
 state.route=name;const version=++renderVersion;if(!state.session){authView();return;}
 shell();const content=document.querySelector('#content');
 if(!state.profile){await boot();return;}
 if(state.profile.status!=='activo'&&!['profile','help'].includes(name)){lastContentHtml=null;content.innerHTML=pending();return;}
 try{
  const routeKey=name==='detail'?'detail:'+(id||state.detail?.request.id||''):name;
  if(name==='cotizador'){lastContentHtml=null;mountCotizador(content,state);resetScrollFor(routeKey,quiet);content.focus({preventScroll:true});return;}
  let html='';
  if(name==='home'){html=await ordenesHome(state.profile,heading,gmmGuide());
  }else if(name==='requests'){
   const loaded=await listRequests({...state.filters,offset:state.page*25,limit:25});if(version!==renderVersion)return;state.list=loaded;
   html=requests(state.list);
  }else if(name==='ordenes'||name==='orden'||name==='orden-new'){html=await ordenesView(name,state.profile,heading,id);}
  else if(name==='transfer') html=newForm(true)+await transferHistory();
  else if(name==='h107') html=h107View(state);
  else if(name==='caja') html=cajaView(state.profile);
  else if(name==='profile') html=profileView();
  else if(name==='help') html=heading('Ayuda y Guía','Encuentra videos y orientación para tus trámites, o contacta a tu coordinador.')+videoGuides(canUse('h107',state.profile))+`<div class="video-guides__support"><h2>Guías y soporte</h2><p>Resuelve tus dudas y consulta los pasos de cada procedimiento.</p></div>`+gmmGuide()+gnpAppGuide()+`<section class="card" style="margin-top:24px"><h2>Sobre tu seguimiento</h2><p>Cada orden de trabajo tiene un folio SOL; el número de OT de GNP se agrega cuando existe. Los traspasos de cartera conservan su folio SEG. El estatus lo actualiza tu coordinador.</p><p>Para recuperar tu contraseña, contacta a tu coordinador; el correo de contacto no recupera el acceso. Para corregir un CUA aprobado, contacta a tu coordinador.</p></section>`;
  else if(name==='detail'){
   const rid=id||state.detail?.request.id;const request=(await rows('followup_requests',{id:rid}))[0];if(!request)throw new Error('La solicitud no está disponible.');
   const [refs,messages,history,transfers]=await Promise.all(['followup_references','followup_messages','followup_status_history','transfer_requests'].map(t=>rows(t,{request_id:rid})));
   if(version!==renderVersion)return;
   state.detail={request,refs,messages,history,transfer:transfers[0]};html=detailView(state.detail);
  }
  if(version!==renderVersion)return;
  // El refresco del poll (45 s) sólo repinta si el HTML cambió: reescribir el mismo
  // markup destruía y recreaba los nodos y se veía como un parpadeo de la página.
  if(quiet&&lastContentHtml!==null&&lastContentHtml===html){if(name==='caja')await loadCajaSafe();return;}
  content.innerHTML=html;lastContentHtml=html;resetScrollFor(routeKey,quiet);mountSignature();if(name==='caja')await loadCajaSafe();content.focus({preventScroll:true});
 }catch(err){if(version===renderVersion){lastContentHtml=null;content.innerHTML=errorBox(err)+'<button class="button secondary" data-action="retry">Reintentar</button>';}}
}
function requestRows(data){return data.length?data.map(r=>`<article class="request-row"><div><p class="folio">${e(r.folio)} · ${e(date(r.created_at))}</p><button data-request="${r.id}">${e(r.type)} <span aria-hidden="true">↗</span></button><p>${e(label(r.branch))} · ${e(r.references?.map(x=>x.value).join(' · ')||'Sin referencia formal')}</p></div><div>${badge(r.status)}</div></article>`).join(''):empty('Sin resultados','No hay solicitudes con ese filtro.');}
// Los traspasos se consultan en su propia pantalla; el seguimiento de trámites vive en Órdenes de trabajo.
async function transferHistory(){
 try{const data=await listRequests({type:'Traspaso de cartera',limit:25});if(!data.items.length)return '';
  return `<section class="card" style="margin-top:20px"><div class="section-head"><h2>Tus traspasos</h2>${data.total>data.items.length?'<button class="button subtle small" data-route="requests">Ver todos →</button>':''}</div>${requestRows(data.items)}</section>`;
 }catch(err){return errorBox(err);}
}
function requests(data){return heading('Solicitudes anteriores','Lo registrado antes de Órdenes de trabajo y tus traspasos.',`<button class="button secondary" data-route="ordenes">← Órdenes de trabajo</button>`)+`<section class="card"><form id="filterForm" class="filters"><label>Buscar<input name="search" value="${e(state.filters.search)}" placeholder="Folio, referencia o descripción" maxlength="120"></label><label>Estado<select name="status">${options(STATES,state.filters.status,'Todos')}</select></label><label>Ramo<select name="branch">${options(BRANCHES,state.filters.branch,'Todos')}</select></label><label>Tipo<select name="type">${options([...TYPES,'Traspaso de cartera'],state.filters.type,'Todos')}</select></label><label>Desde<input type="date" name="from" value="${e(state.filters.from)}"></label><label>Hasta<input type="date" name="to" value="${e(state.filters.to)}"></label><button class="button secondary">Aplicar filtros</button></form><p class="muted">${data.total} solicitudes encontradas</p>${requestRows(data.items)}<div class="actions pagination"><button class="button secondary small" data-action="prev" ${state.page===0?'disabled':''}>← Anterior</button><small>Página ${state.page+1}</small><button class="button secondary small" data-action="next" ${(state.page+1)*25>=data.total?'disabled':''}>Siguiente →</button></div></section>`;}
function newForm(transfer){return heading(transfer?'Traspaso de cartera':'Nueva solicitud',transfer?'Prepara la carta y la solicitud con tus datos verificados.':'Comparte tu referencia y tus notas para que el equipo pueda dar seguimiento.')+`<section class="card"><form id="requestForm" class="stack" data-transfer="${transfer}" data-key="${crypto.randomUUID()}"><div class="form-grid">${transfer?'<input type="hidden" name="type" value="Traspaso de cartera">':`<label class="field">Tipo de solicitud<select name="type">${options(TYPES)}</select></label>`}${!transfer?`<label class="field">Ramo<select name="branch">${options(BRANCHES)}</select></label><label class="field">Tipo de referencia<select name="reference_kind">${options(REFERENCE_KINDS)}</select></label>${field('reference','Referencia (si ya cuentas con ella)','','maxlength="120" placeholder="OT, póliza, CIGNNE o SV0"')}<div id="referenceSuggestion" class="full"></div><details class="help-inline full"><summary>¿Qué significa?</summary><div class="help-body"><p><span class="help-term">OT</span> = Orden de Trabajo. Es el número que tu oficina genera para dar seguimiento interno.</p><p><span class="help-term">CUA</span> = Clave Única de Agente. Es tu identificación como agente; ya está guardada en tu perfil.</p><p><span class="help-term">CIGNNE</span> = referencia de GMM. Escríbela tal como aparece en tu documento.</p><p><span class="help-term">SV0</span> = referencia preliminar de GNP. Aún no es una póliza emitida.</p><p>Si aún no tienes ninguna referencia, envía la solicitud igual: el equipo te pedirá lo que falte.</p></div></details>`:''}</div>${!transfer?`<label class="field">Notas del agente<textarea name="description" required minlength="5" maxlength="5000" placeholder="Escribe qué necesitas y las notas para dar seguimiento."></textarea><small>Puedes enviar una solicitud aunque todavía no tengas una OT.</small></label><details class="help-inline full"><summary>¿Qué debo escribir?</summary><div class="help-body"><p>Ejemplo: <em>«Necesito saber por qué no se reflejó el pago de la póliza 123456789 del asegurado Juan Pérez. Ya hice la transferencia el 3 de octubre.»</em></p><p>Incluye: <strong>qué necesitas</strong>, <strong>la referencia</strong> si ya la tienes y <strong>qué intentaste</strong>. No escribas números completos de tarjetas, CVV ni contraseñas.</p></div></details>`:''}${transfer?transferFields({},state.profile):''}<div id="contextGuide" hidden>${gmmGuide()}</div><p class="muted">Agente: ${e(state.profile.full_name)} · CUA ${e(state.profile.cua)}${transfer?' · D.A. 445':''}</p><div id="transferPreview" hidden></div>${transfer?'<p class="muted">Primero genera la vista previa y revísala; después crea el traspaso.</p>':''}<div class="actions">${transfer?'<button class="button secondary" type="button" data-action="preview-transfer">Vista previa de los PDF</button>':''}<button class="button" type="submit">${transfer?'Crear traspaso':'Enviar solicitud'} →</button><button type="button" class="button subtle" data-route="${transfer?'home':'ordenes'}">Cancelar</button></div><div class="form-error" role="alert"></div></form></section>`;}
function profileView(){const p=state.profile;const correoReal=esCorreoReal(p.email)?p.email:'';return heading('Mi perfil','Tus datos de identidad son verificados por el equipo.')+`<section class="card"><dl class="facts"><div><dt>Nombre</dt><dd>${e(p.full_name)}</dd></div><div><dt>CUA</dt><dd>${e(p.cua)}</dd></div>${correoReal?`<div><dt>Correo</dt><dd>${e(correoReal)}</dd></div>`:`<div><dt>Acceso</dt><dd>CUA y contraseña · sin correo de contacto</dd></div>`}<div><dt>D.A. receptora</dt><dd>${e(p.da||'Pendiente de verificación')}</dd></div><div><dt>Estado</dt><dd>${badge(p.status)}</dd></div></dl><form id="profileForm" class="stack">${field('phone','Teléfono de contacto',p.phone,'type="tel" required minlength="7" maxlength="30"')}${field('email','Correo de contacto (opcional)',correoReal,'type="email" autocomplete="email" inputmode="email" maxlength="254" placeholder="tu.correo@ejemplo.com"')}<div><button class="button">Guardar contacto</button></div><div class="form-error" role="alert"></div></form><p class="muted">Tu acceso es con CUA y contraseña; el correo es solo para que el equipo te contacte. Para corregir nombre, CUA o D.A., contacta al coordinador. Tu CUA aprobado no se puede modificar desde el portal.</p></section><section class="card"><h3>Cambiar contraseña</h3><p class="muted">Usa una contraseña que elijas tú. La temporal que te dio tu coordinador deja de servir en cuanto guardes la nueva.</p><form id="passwordForm" class="stack">${field('password','Nueva contraseña','','type="password" required minlength="12" autocomplete="new-password"')}${field('confirm','Repite la nueva contraseña','','type="password" required minlength="12" autocomplete="new-password"')}<small class="muted">La contraseña debe tener al menos 12 caracteres.</small>${SHOW_PASSWORD}<div><button class="button">Guardar contraseña</button></div><div class="form-error" role="alert"></div></form></section>`;}
function detailView({request:r,refs,messages,history,transfer}){const t=transfer?normalizeTransfer(transfer.data,r.branch):null;return heading(r.folio,`${r.type} · ${label(r.branch)}`,transfer?`<button class="button secondary" data-route="transfer">← Traspaso de cartera</button>`:`<button class="button secondary" data-route="requests">← Solicitudes anteriores</button>`)+`<div class="detail-grid"><div class="stack"><section class="card"><div class="section-head"><h2>${e(r.type)}</h2>${badge(r.status)}</div>${statusNext(r.status)?`<p class="status-next" role="note"><strong>Qué sigue:</strong> ${e(statusNext(r.status))}</p>`:''}<p class="description">${e(r.description)}</p><dl class="facts"><div><dt>Creada</dt><dd>${date(r.created_at)}</dd></div><div><dt>Última actividad</dt><dd>${date(r.updated_at)}</dd></div><div><dt>Referencias y OT</dt><dd>${refs.map(x=>`${e(label(x.kind))}: ${e(x.value)}`).join('<br>')||'Aún sin referencia'}</dd></div><div><dt>Estado GNP (captura manual)</dt><dd>${e(r.gnp_status||'Sin reporte')}<br><small>${e(r.gnp_source||'')}${r.gnp_updated_at?' · '+date(r.gnp_updated_at):''}</small></dd></div></dl></section>${transfer?`<section class="card"><h2>Generador de traspaso</h2><p class="muted">Corrige los datos y guarda antes de descargar. Los PDF se generan al momento y <strong>no se almacenan</strong> en tu portal; la firma capturada sí queda guardada con la solicitud para poder regenerarlos. Confirma la vigencia del formato 2021 con tu coordinador.</p><dl class="facts"><div><dt>Fecha</dt><dd>${e(t.date)}</dd></div><div><dt>${t.tipo==='3'?'Tipo y motivo':'Tipo de movimiento'}</dt><dd>${e(tipoLabel(t.tipo))}${t.tipo==='3'?' · '+e(label(t.motivo)):''}</dd></div><div><dt>Ubicación</dt><dd>${e(t.ubicacion)}</dd></div><div><dt>Firma</dt><dd>${t.firma_cliente?'Asegurado: capturada':'Asegurado: firma física'} · ${t.firma_agente?'Agente: capturada':'Agente: firma física'}</dd></div></dl><div class="policy-summary">${t.policies.length?t.policies.map(p=>`<p><strong>${e(p.policy)}</strong> · ${e(label(p.branch))} · ${e(p.insured)}</p>`).join(''):'<p class="muted">Sin pólizas registradas.</p>'}</div><form id="transferEdit" class="stack">${transferFields(t,state.profile,r.branch)}<div id="transferPreview" hidden></div><button type="button" class="button secondary" data-action="preview-transfer">Vista previa de los PDF</button><button class="button secondary">Guardar correcciones</button><div class="form-error" role="alert"></div></form><div class="actions" style="margin-top:20px"><button class="button" data-action="transfer-download" data-kind="solicitud">Descargar solicitud PDF ↓</button><button class="button secondary" data-action="transfer-download" data-kind="carta">Descargar carta PDF ↓</button><button class="button secondary" data-action="transfer-download" data-kind="ambos">Descargar ambos (ZIP) ↓</button></div><div class="callout"><strong>Firmas pendientes:</strong> la firma del cliente y la firma del agente se capturan de forma independiente o se imprimen para firma física. La fila <em>Nombre y Firma D.A. que recibe</em> nunca se captura en el portal: descarga el PDF ya lleno y envíalo al coordinador de la D.A. para la firma física. Los documentos no se archivan aquí.<div class="actions"><button class="button secondary small" data-action="transfer-whatsapp">Mensaje al coordinador ↗</button></div></div></section>`:''}<section class="card"><h2>Conversación con tu equipo</h2><div id="messages">${messages.slice().reverse().map(m=>`<div class="message ${e(m.author_role)}"><small>${m.author_role==='admin'?'Equipo Aguilar':'Tú'} · ${date(m.created_at)}</small>${e(m.body)}</div>`).join('')||'<p class="muted">Aquí podrás conversar con el equipo sobre esta solicitud.</p>'}</div><form id="messageForm" class="stack" data-key="${crypto.randomUUID()}"><label class="field">Tu mensaje<textarea name="body" required maxlength="5000" placeholder="Comparte una actualización o consulta…"></textarea></label><button class="button">Enviar mensaje</button><div class="form-error" role="alert"></div></form></section></div><aside class="stack"><section class="card"><h2>Historial</h2><ol class="timeline">${history.map(h=>`<li><strong>${e(h.event)}</strong>${h.details?.to?'<p>'+e(label(h.details.to))+'</p>':''}${h.details?.value?'<p>'+e(h.details.value)+'</p>':''}<small>${date(h.created_at)}</small></li>`).join('')}</ol></section>${r.branch==='GMM'?gmmGuide(true):''}</aside></div>`;}
async function formSubmit(event){
 event.preventDefault();const form=event.target;const button=form.querySelector('button[type=submit]')||form.querySelector('button');if(button){button.dataset.label=button.textContent;button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Enviando…';}
 const error=form.querySelector('.form-error')||document.querySelector('#formError');if(error)error.textContent='';
 try{
  const values=Object.fromEntries(new FormData(form));
  if(form.dataset.otForm){const next=await ordenesSubmit(form);await route(next.route,next.id);if(next.message)notice(next.message);return;}
  if(form.id==='authForm'){
   const mode=form.dataset.mode;let result;
   if(['register','password'].includes(mode)&&values.password!==values.confirm)throw new Error('Las contraseñas no coinciden.');
   if(mode==='register'){
    const email=emailDeCua(values.cua);if(!email)throw new Error('Captura tu CUA para crear la cuenta.');
    result=await db.auth.signUp({email,password:values.password,options:{data:{full_name:values.full_name,cua:values.cua,phone:values.phone,contact_email:validateContactEmail(values.email)}}});
    if(result.error)throw result.error;
    if(result.data.session){notice('Cuenta creada. Tu alta la valida tu coordinador.');state.authMode='login';await boot();return;}
    state.authMode='login';authView();notice('El alta no devolvió una sesión. Contacta a tu coordinador para verificar la cuenta antes de intentar ingresar.');
   }else if(mode==='password'){
    result=await db.auth.updateUser({password:values.password});if(result.error)throw result.error;state.recovery=false;notice('Contraseña actualizada.');await boot();
   }else{const email=identificadorDeAcceso(values.identifier);if(!email)throw new Error('Captura tu CUA o correo.');result=await db.auth.signInWithPassword({email,password:values.password});if(result.error)throw new Error(/Invalid login credentials/.test(result.error.message)?'El CUA o la contraseña no coinciden.':result.error.message);await boot();}
  }else if(form.id==='completeProfile'){values.email=validateContactEmail(values.email);await command('profile',values);await boot();}
  else if(form.id==='profileForm'){
   const email=validateContactEmail(values.email),phone=values.phone.trim(),payload={expected_updated_at:state.profile.updated_at};
   if(email!==(esCorreoReal(state.profile.email)?normalizeEmail(state.profile.email):''))payload.email=email;
   if(phone!==state.profile.phone)payload.phone=phone;
   if(!('email' in payload||'phone' in payload)){notice('No hay cambios de contacto.');return;}
   state.profile=await command('profile_contact',payload);await route('profile');notice('Contacto actualizado.');
  }
  else if(form.id==='passwordForm'){if(values.password!==values.confirm)throw new Error('Las contraseñas no coinciden.');const updated=await db.auth.updateUser({password:values.password});if(updated.error)throw updated.error;await route('profile');notice('Contraseña actualizada. Ya puedes entrar con tu CUA y la nueva contraseña.');}
  else if(form.id==='cajaForm'){await createCaja(form);notice('Solicitud de Caja registrada y enviada a tu coordinador. No se envió todavía a GNP.');await route('caja');}
  else if(form.id==='filterForm'){state.filters=values;state.page=0;await route('requests');}
  else if(form.id==='requestForm'){
   const proposed=suggestion(values.reference||'');
   if(proposed&&!form.dataset.referenceConfirmed)throw new Error('Revisa la sugerencia de referencia y elige conservar o corregir antes de enviar.');
   // The transfer form is built explicitly: branch and description derive from its policies.
   let payload={...values,idempotency_key:form.dataset.key};
   if(form.dataset.transfer==='true'){const t=transferData(form);if(previews.get(form)?.snapshot!==JSON.stringify(t))throw new Error('Antes de crear el traspaso, genera y revisa la vista previa PDF actualizada.');payload={type:'Traspaso de cartera',branch:t.policies[0].branch,description:`Traspaso de cartera: ${t.policies.length} póliza(s)`,idempotency_key:form.dataset.key,transfer:t};}
   const r=await command('create',payload);notice(`Solicitud ${r.folio} recibida.`);await route('detail',r.id);
  }else if(form.id==='messageForm'){
   await command('message',{request_id:state.detail.request.id,body:values.body,visibility:'agent',idempotency_key:form.dataset.key});await route('detail');notice('Mensaje enviado.');
  }else if(form.id==='transferEdit'){const t=transferData(form);if(previews.get(form)?.snapshot!==JSON.stringify(t))throw new Error('Revisa primero la vista previa PDF con los cambios antes de guardar.');await command('transfer',{request_id:state.detail.request.id,transfer:t});notice('Datos corregidos. Genera una nueva versión para reflejar los cambios.');await route('detail');}
 }catch(err){if(error)error.innerHTML=errorBox(err);else notice(err.message);}finally{if(button){button.disabled=false;button.removeAttribute('aria-busy');if(button.dataset.label)button.textContent=button.dataset.label;delete button.dataset.label;}}
}
root.addEventListener('submit',formSubmit);
initFieldErrors(root);
root.addEventListener('change',event=>{
 const form=event.target.closest('#requestForm,#transferEdit');if(!form)return;
 if(event.target.name==='type'){const el=document.querySelector('#typeContext');if(el)el.textContent=requestHint(event.target.value);}
 if(event.target.name==='branch'){const g=document.querySelector('#contextGuide');if(g)g.hidden=event.target.value!=='GMM';}
 if(event.target.name==='tipo')syncMotivos(form);
 if(event.target.name==='reference'){
  delete form.dataset.referenceConfirmed;const s=suggestion(event.target.value);const el=document.querySelector('#referenceSuggestion');
  el.innerHTML=s?`<div class="callout">Escribiste CIGNEE. ¿Tu referencia corresponde a <strong>${e(s)}</strong>?<div class="actions"><button type="button" class="button secondary small" data-action="fix-reference">Usar CIGNNE</button><button type="button" class="button subtle small" data-action="keep-reference">Conservar lo escrito</button></div></div>`:'';
 }
});
root.addEventListener('input',event=>{
 const form=event.target.closest('#requestForm,#transferEdit');if(form&&event.target.matches('[data-field="insured"]'))refreshInsuredOptions(form);
 if(event.target.matches('[data-position]')){const output=event.target.closest('label')?.querySelector('output');if(output)output.textContent=event.target.value;}
});
// UX-05: contador de adjuntos de Caja (0–5) con nombre y peso de cada archivo.
root.addEventListener('change',event=>{
 if(event.target.closest('#cajaForm')&&event.target.name==='attachments')updateCajaFileCounter(event.target.form);
});
root.addEventListener('click',async event=>{
 const b=event.target.closest('button');if(!b)return;
 if(b.dataset.auth){state.authMode=b.dataset.auth;authView();return;}
 if(b.dataset.route){const sidebar=root.querySelector('.sidebar');sidebar?.classList.remove('is-open');const menu=root.querySelector('.sidebar-menu-toggle');if(menu)menu.setAttribute('aria-expanded','false');state.page=0;await route(b.dataset.route);return;}
 if(b.dataset.request){await route('detail',b.dataset.request);return;}
 if(b.type!=='submit'&&(b.dataset.otOpen||b.dataset.otDownload||b.dataset.otStatusFilter!==undefined)){b.disabled=true;try{const next=await ordenesClick(b);if(next)await route(next.route,next.id);}catch(err){notice(err.message);}finally{b.disabled=false;}return;}
 if(!b.dataset.action&&!b.dataset.document&&!b.dataset.cajaAction)return;
 b.disabled=true;
 try{
    const action=b.dataset.action;
  if(action==='nav-toggle'){const sidebar=b.closest('.sidebar');const expanded=sidebar?.classList.toggle('is-open')||false;b.setAttribute('aria-expanded',String(expanded));return;}
  if(b.dataset.cajaAction){const result=await cajaAction(b);if(result)notice(result);return;}
  if(action==='logout'){resetOrdenes();resetH107();resetCotizador();clearOfflineAccess();await db.auth.signOut();state.session=null;state.profile=null;state.detail=null;state.authMode='login';state.recovery=false;authView();}
  else if(action==='install'){
   if(deferredInstall){const choice=await deferredInstall.prompt();deferredInstall=null;syncInstall();
    if(choice.outcome!=='accepted')notice('Puedes instalarla después desde el menú de tu navegador.');}
   else notice('En Safari toca el botón Compartir y elige "Agregar a pantalla de inicio".');
  }
  else if(action==='toggle-password'){const show=b.getAttribute('aria-pressed')!=='true';b.closest('form').querySelectorAll('[name=password],[name=confirm]').forEach(i=>{i.type=show?'text':'password';});b.setAttribute('aria-pressed',String(show));b.textContent=show?'Ocultar contraseña':'Mostrar contraseña';}
  else if(action==='goto-files'){const input=document.querySelector('[data-ot-form="file"] input[type=file]');input?.closest('section').scrollIntoView({block:'start'});input?.focus({preventScroll:true});}
  else if(action==='aa-up')stepAaScale(1);
  else if(action==='aa-down')stepAaScale(-1);
  else if(action==='aa-comfort')applyAaScale(aaLevel()==='comfortable'?'normal':'comfortable');
  else if(action==='refresh-profile')await boot();
  else if(action==='retry')await route(state.route);
  else if(action==='prev'||action==='next'){state.page+=action==='prev'?-1:1;await route('requests');}
   else if(action==='gmm-support'){const f=document.querySelector('#messageForm');f.elements.body.value='Ya revisé mi tarea en GNP y necesito apoyo. Referencia: '+state.detail.refs.filter(r=>['preliminar','cignne','sv0'].includes(r.kind)).map(r=>r.value).join(', ')+'. Detalle: ';f.elements.body.focus();f.scrollIntoView({behavior:'smooth',block:'center'});}
  else if(action==='fix-reference'||action==='keep-reference'){const f=document.querySelector('#requestForm');if(action==='fix-reference')f.elements.reference.value=suggestion(f.elements.reference.value);f.dataset.referenceConfirmed='true';document.querySelector('#referenceSuggestion').innerHTML='<p class="muted">Referencia confirmada. Se guardará tal como aparece en el campo.</p>';}
  else if(action==='add-policy'){const f=b.closest('form');addPolicyRow(f?.querySelector('#policyRows'));refreshInsuredOptions(f);}
  else if(action==='remove-policy'){const row=b.closest('[data-policy-row]');removePolicyRow(row&&row.parentElement,row);refreshInsuredOptions(b.closest('form'));}
  else if(action==='clear-signature'){clearSignature(b.closest('.signature-block'));}
  else if(action==='preview-transfer')await showTransferPreview(b.closest('form'));
  else if(action==='focus-signature'){const block=b.closest('form')?.querySelector(`[data-signature="${b.dataset.who}"]`);const fold=block?.closest('details');if(fold)fold.open=true;const detail=block?.querySelector('.signature-controls');if(detail)detail.open=true;block?.scrollIntoView({behavior:'smooth',block:'center'});}
  else if(action==='preview-kind'){
   const form=b.closest('form'),p=previews.get(form),frame=form?.querySelector('.transfer-pdf-frame');
   if(!p||!frame||!p.urls[b.dataset.kind])throw new Error('Genera primero la vista previa.');
   frame.src=p.urls[b.dataset.kind];
   form.querySelectorAll('[data-action="preview-kind"]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));
  }
  else if(action==='transfer-download'){
   await downloadTransfer(state.detail.request.id,b.dataset.kind,normalizeTransfer(state.detail.transfer.data).policies[0]?.policy);
   notice('Documento descargado. La plataforma no guarda una copia.');
  }
  else if(action==='transfer-whatsapp'){
   const ps=normalizeTransfer(state.detail.transfer.data).policies;
   const ref=ps.length>1?`${ps.length} pólizas (${ps.map(p=>p.policy).join(', ')})`:`la póliza ${ps[0]?ps[0].policy:''}`;
   const mensaje=`Hola, buen día. Voy a compartirte la solicitud de traspaso de ${ref} y, cuando aplique, la carta de petición del asegurado. ¿Me apoyas a revisar y gestionar las firmas y autorizaciones pendientes de la D.A. 445? Muchas gracias.`;
   window.open('https://wa.me/522294502492?text='+encodeURIComponent(mensaje),'_blank','noopener,noreferrer');
   notice('Adjunta manualmente los PDF descargados. Abrir WhatsApp no envía archivos automáticamente.');
  }
 }catch(err){notice(err.message);}finally{b.disabled=false;refreshPolicyRows(b.closest('form'));}
});
db.auth.onAuthStateChange((event)=>{
 if(event==='PASSWORD_RECOVERY'){state.recovery=true;setTimeout(authView,0);}
 if(event==='SIGNED_OUT'){clearOfflineAccess();resetOrdenes();resetH107();resetCotizador();state.session=null;state.profile=null;state.detail=null;state.recovery=false;setTimeout(authView,0);}
});
async function syncNow(){
 if(document.hidden||!state.session||pollBusy||state.recovery)return;
 pollBusy=true;
 try{
  const p=(await rows('agent_profiles',{id:state.session.user.id}))[0];
  if(p&&p.status!==state.profile?.status){if(p.status!=='activo'||p.permission==='limitada')clearOfflineAccess();state.profile=p;await route(state.route);notice('El estado de tu cuenta cambió.');return;}
  if(!p||p.status!=='activo')return;
  // La orden abierta también se actualiza, salvo que haya un comentario o archivo sin enviar.
  const draft=state.route==='orden'&&[...document.querySelectorAll('#content textarea,#content input[type=file]')].some(x=>x.value);
  if(['home','requests','ordenes','orden'].includes(state.route)&&!draft&&!document.activeElement?.closest('form'))await route(state.route,null,true);
  else if(state.route==='detail'){
   const r=(await rows('followup_requests',{id:state.detail.request.id}))[0];
   if(r&&r.updated_at!==state.detail.request.updated_at)notice('Hay novedades en esta solicitud. Vuelve a abrirla desde el menú para ver la versión actualizada.');
  }
 }catch{/* Transient network failures do not clear an active form. */}finally{pollBusy=false;}
}
setInterval(syncNow,45000);
document.addEventListener('visibilitychange',()=>{void syncNow();});
// Cuando se interrumpe internet, ninguna sección distinta al cotizador queda
// disponible. Se mantiene el formulario abierto sin repintarlo.
function updateOfflineShell(){
  const offline=navigator.onLine===false;
  document.body.classList.toggle('aa-offline-cotizador-only',offline);
  const label=root.querySelector('.topbar .online');
  if(label)label.textContent=offline?'Sin conexión · Solo cotizador':'Sesión segura';
  // Restaurar el menú sin destruir el formulario de cotización abierto.
  const list=root.querySelector('.sidebar .nav');
  if(list){
    const visible=navItems();
    const key=visible.map(([r])=>r).join(',');
    if(key!==shellKey){
      list.innerHTML=visible.map(([r,icon,title])=>`<button data-route="${r}" class="${state.route===r?'active':''}" ${state.route===r?'aria-current="page"':''}><span aria-hidden="true">${icon}</span><span>${title}</span></button>`).join('');
      shellKey=key;
    }
  }
  if(offline && state.session && state.profile?.status==='activo' && readOfflineAccess() && state.route!=='cotizador')void route('cotizador');
}
window.addEventListener('offline',updateOfflineShell);
window.addEventListener('online',()=>{document.body.classList.remove('aa-offline-cotizador-only');updateOfflineShell();});
async function start(){
 const url=new URL(location.href),hash=new URLSearchParams(url.hash.slice(1));
 if(hash.has('error')||url.searchParams.has('error')){
  history.replaceState(null,'',url.pathname);authView();notice('El enlace expiró o ya fue utilizado. Solicita uno nuevo desde recuperación de acceso.');return;
 }
 // Enlace de los avisos de órdenes de trabajo.
 if(openFromHash(url.hash)){state.route='orden';history.replaceState(null,'',url.pathname+url.search);}
 // Supports approved email templates that send TokenHash directly to this page.
 const tokenHash=url.searchParams.get('token_hash'),type=url.searchParams.get('type');
 if(tokenHash){
  history.replaceState(null,'',url.pathname);
  if(!['signup','email','recovery'].includes(type)){authView();notice('El enlace de acceso no es válido.');return;}
  const {error}=await db.auth.verifyOtp({token_hash:tokenHash,type});
  if(error){authView();notice('El enlace expiró o ya fue utilizado. Solicita uno nuevo.');return;}
  state.recovery=type==='recovery';
 }
 await boot();
}
start();
// Actualizaciones de la PWA: ver js/updates.js (aviso persistente + botón).
