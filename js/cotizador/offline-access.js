// Autorización limitada, recibida previamente del servidor. No contiene tokens.
// No sustituye la validación en línea y nunca habilita operaciones remotas/PDF.
import {CATALOG_VERSION} from './access.js';

const KEY = 'aa_cotizador_offline_grant_v1';
const SESSION_KEY = 'aguilar_agent_session';
export const OFFLINE_MAX_MS = 60 * 60 * 1000; // Una hora tras la última autorización real.

function cachedSession(){
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!session?.user?.id || !Number.isFinite(Number(session.expires_at))) return null;
    return {userId:session.user.id, expiresAt:Number(session.expires_at)*1000};
  } catch {return null;}
}

export function clearOfflineAccess(){
  try {localStorage.removeItem(KEY);} catch {/* Storage restringido */}
}

export function saveOfflineAccess({session,profile,authorization}){
  if (authorization?.allowed !== true || authorization?.reason !== 'approved' ||
      authorization.catalog_version !== CATALOG_VERSION ||
      !session?.user?.id || profile?.status !== 'activo' || profile.permission === 'limitada') {
    return false;
  }
  const cached=cachedSession();
  if(!cached || cached.userId!==session.user.id)return false;
  const now=Date.now();
  const serverExpiry=Date.parse(authorization.expires_at);
  const sessionExpiry=cached.expiresAt;
  const ttl=Math.min(OFFLINE_MAX_MS,Number(authorization.expires_in_ms),serverExpiry-now,sessionExpiry-now);
  if(!Number.isFinite(ttl)||ttl<=0)return false;
  const grant={
    version:CATALOG_VERSION,userId:session.user.id,issuedAt:now,expiresAt:now+ttl,
    profile:{id:session.user.id,full_name:String(profile.full_name||'Agente').slice(0,120),
      status:'activo',permission:profile.permission,can_transfer:false,can_h107:false},
  };
  try {localStorage.setItem(KEY,JSON.stringify(grant));return true;}catch{return false;}
}

export function readOfflineAccess(){
  try {
    const session=cachedSession();
    const grant=JSON.parse(localStorage.getItem(KEY)||'null');
    const now=Date.now();
    if(!session || !grant || grant.version!==CATALOG_VERSION ||
      grant.userId!==session.userId || grant.profile?.id!==session.userId ||
      grant.profile?.status!=='activo' || grant.profile.permission==='limitada' ||
      !Number.isFinite(grant.issuedAt) || !Number.isFinite(grant.expiresAt) ||
      now<grant.issuedAt || grant.expiresAt<=now ||
      grant.expiresAt-grant.issuedAt>OFFLINE_MAX_MS ||
      session.expiresAt<=now || grant.expiresAt>session.expiresAt) return null;
    return {...grant,remainingMs:Math.min(grant.expiresAt,session.expiresAt)-now};
  } catch {return null;}
}
