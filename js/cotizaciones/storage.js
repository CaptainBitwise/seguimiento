import {db} from '../api.js';

const summary='id,title,created_at,updated_at';
// Retención: cada cotización es observable 15 días desde su última actualización.
const RETENTION_DAYS=15;
const retentionCutoff=()=>new Date(Date.now()-RETENTION_DAYS*86400000).toISOString();
function fail(error){
 if(!error)return;
 if(['42P01','PGRST205'].includes(error.code))throw new Error('El guardado en línea aún no está habilitado. Falta aplicar la migración de Cotizaciones; puedes descargar tu archivo JSON.');
 if(['42501','PGRST301','PGRST302'].includes(error.code))throw new Error('Tu sesión o perfil no permite guardar cotizaciones. Revisa que tu cuenta esté activa.');
 throw new Error('No se pudo completar el guardado o la consulta. Reintenta sin cerrar tu cotización.');
}
async function owner(){
 const {data,error}=await db.auth.getSession();fail(error);
 if(!data?.session?.user?.id)throw new Error('Inicia sesión para continuar.');
 return data.session.user.id;
}
function bounded(payload,limit){
 if(!payload||Array.isArray(payload)||typeof payload!=='object')throw new Error('El contenido debe ser un objeto válido.');
 // Leave room for PostgreSQL JSONB spacing when enforcing the same byte budget.
 const serialized=JSON.stringify(payload);
 if(new TextEncoder().encode(serialized).length>limit*0.8)throw new Error('El archivo es demasiado grande para guardarlo en línea.');
 return JSON.parse(serialized);
}
export async function listQuotes(){
 const id=await owner(), cutoff=retentionCutoff();
 // Purga de vencidas (best-effort): aunque el borrado falle, el filtro de
 // abajo ya excluye cualquier cotización fuera de la ventana de 15 días.
 await db.from('nautilus_quotes').delete().eq('agent_id',id).lt('updated_at',cutoff);
 const {data,error}=await db.from('nautilus_quotes').select(summary).eq('agent_id',id).gte('updated_at',cutoff).order('updated_at',{ascending:false}).limit(100);
 fail(error);return data||[];
}
export async function loadQuote(id){
 const agent=await owner();
 const {data,error}=await db.from('nautilus_quotes').select('*').eq('agent_id',agent).eq('id',id).gte('updated_at',retentionCutoff()).maybeSingle();
 fail(error);
 if(!data)throw new Error('Esta cotización pasó los 15 días de vigencia y fue eliminada.');
 return data;
}
export async function saveQuote(payload,id){
 const agent=await owner(), clean=bounded(payload,1048576);
 // Agent contact data is always read from the current profile, never duplicated here.
 delete clean.agent;delete clean.agentProfile;delete clean.agent_snapshot;
 // Sin nombre: «Apreciable» y la edad, para distinguir las cotizaciones en la lista.
 const edad=clean.snapshot?.input?.edad;
 const quien=String(clean.client||'').trim()||`Apreciable${edad?` (${edad} años)`:''}`;
 const record={title:`${clean.product||'Cotización'} · ${quien}`.slice(0,240),payload:clean};
 const q=id?db.from('nautilus_quotes').update(record).eq('id',id).eq('agent_id',agent):db.from('nautilus_quotes').insert({...record,agent_id:agent});
 const {data,error}=await q.select(summary).single();fail(error);return data;
}
export async function loadPreferences(){
 const agent=await owner();
 const {data,error}=await db.from('nautilus_quote_preferences').select('payload').eq('agent_id',agent).maybeSingle();
 fail(error);return data?.payload||null;
}
export async function savePreferences(payload){
 const agent=await owner(),clean=bounded(payload,32768);
 // UPDATE and INSERT separately avoid requiring UPDATE permission on agent_id.
 const {data:existing,error:readError}=await db.from('nautilus_quote_preferences').select('agent_id').eq('agent_id',agent).maybeSingle();fail(readError);
 const q=existing?db.from('nautilus_quote_preferences').update({payload:clean}).eq('agent_id',agent):db.from('nautilus_quote_preferences').insert({agent_id:agent,payload:clean});
 const {error}=await q;fail(error);return clean;
}
