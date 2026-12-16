import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.106.1';
import {config} from './config.js';
// Normal signup/recovery use PKCE. Also accept Supabase-generated administrative
// confirmation/recovery links, which can return an implicit session fragment.
const callbackHash=new URLSearchParams(location.hash.slice(1));
export const db=createClient(config.supabaseUrl,config.publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'aguilar_agent_session',flowType:callbackHash.has('access_token')?'implicit':'pkce'}});
export async function command(action,payload={}){
 const {data:{session}}=await db.auth.getSession();
 if(!session) throw new Error('Inicia sesión para continuar.');
 const res=await fetch(`${config.supabaseUrl}/functions/v1/followup-api`,{method:'POST',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action,payload})});
 let body;try{body=await res.json();}catch{throw new Error('No hay respuesta del servidor. Reintenta.');}
 if(!res.ok||!body.ok)throw new Error(body.message||'No se pudo completar la operación.');
 return body.data??body;
}
export async function rows(table,query={}){
 let q=db.from(table).select('*');for(const [k,v]of Object.entries(query))q=q.eq(k,v);
 const {data,error}=await q.order(['agent_profiles','transfer_requests'].includes(table)?'updated_at':'created_at',{ascending:false});if(error)throw new Error(error.message);return data;
}
export async function listRequests(filters={}){
 const {data,error}=await db.rpc('followup_list',{filters});if(error)throw new Error(error.message);return data;
}
function saveBlob(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
// Generación efímera: solo se conserva la descarga que el usuario elija guardar.
// El backend devuelve los bytes sin escribir documentos en Storage ni en tablas.
export async function downloadTransfer(requestId,kind,policy){
 if(!['carta','solicitud','ambos'].includes(kind))throw new Error('Tipo de descarga inválido.');
 const {data:{session}}=await db.auth.getSession();
 if(!session)throw new Error('Inicia sesión para descargar.');
 const response=await fetch(`${config.supabaseUrl}/functions/v1/followup-api`,{
  method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:`Bearer ${session.access_token}`},
  body:JSON.stringify({action:'render_transfer',payload:{request_id:requestId,kind}})
 });
 if(!response.ok){let err;try{err=await response.json();}catch{}throw new Error(err?.message||'No fue posible generar el documento.');}
 const blob=await response.blob();
 const poliza=String(policy||'POLIZA').replace(/[^0-9A-Za-z_-]/g,'').slice(0,60)||'POLIZA';
 const name=kind==='ambos'?`TRASPASO-${poliza}.zip`:kind==='carta'?`CARTA-TRASPASO-${poliza}.pdf`:`SOLICITUD-TRASPASO-${poliza}.pdf`;
 saveBlob(blob,name);
}
// A PREVIEW uses exactly the same private server PDF generator as final download,
// but sends the unsaved form data. No transfer record is created by this action.
export async function previewTransfer(transfer,kind){
 if(!['carta','solicitud'].includes(kind))throw new Error('Documento de vista previa inválido.');
 const {data:{session}}=await db.auth.getSession();if(!session)throw new Error('Inicia sesión para continuar.');
 const response=await fetch(`${config.supabaseUrl}/functions/v1/followup-api`,{
  method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',apikey:config.publicKey,Authorization:`Bearer ${session.access_token}`},
  body:JSON.stringify({action:'render_transfer_preview',payload:{kind,transfer}})
 });
 if(!response.ok){let body;try{body=await response.json();}catch{}throw new Error(body?.message||'No se pudo obtener la vista previa del PDF.');}
 return response.blob();
}
