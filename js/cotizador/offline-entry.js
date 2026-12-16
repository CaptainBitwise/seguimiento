// Página independiente: sólo importa el Cotizador y los catálogos locales.
// No importa la API de Supabase, la navegación del portal ni los demás módulos.
import {readOfflineAccess} from './offline-access.js';
import {mountCotizador,resetCotizador} from './view.js';

const root=document.getElementById('offline-cotizador');
function unavailable(){
  resetCotizador();
  root.innerHTML=`<section class="aa-offline-help" role="status"><h1>Necesitas conexión para activar el Cotizador</h1>
  <p>Este equipo no tiene una autorización reciente y vigente. Conéctate, inicia sesión y abre el Cotizador una vez para preparar su uso sin internet.</p>
  <p>No se permite acceder a solicitudes, documentos del servidor ni a otros módulos en este modo.</p>
  <a class="button" href="./index.html">Abrir portal con internet</a></section>`;
}
const grant=readOfflineAccess();
if(!grant){unavailable();}
else{
  mountCotizador(root,{
    session:{user:{id:grant.userId}},profile:grant.profile,
  },{offline:true});
  const delay=Math.max(0,grant.remainingMs);
  setTimeout(unavailable,delay);
  window.addEventListener('storage',event=>{
    if(['aa_cotizador_offline_grant_v1','aguilar_agent_session'].includes(event.key) && !readOfflineAccess())unavailable();
  });
}
