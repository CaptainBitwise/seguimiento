import test from 'node:test';
import assert from 'node:assert/strict';
import {saveOfflineAccess,readOfflineAccess,clearOfflineAccess,OFFLINE_MAX_MS} from './offline-access.js';
import {CATALOG_VERSION} from './access.js';

function fakeStore(){
  const data=new Map();
  return {getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};
}
const sessionId='offline-test-agent';
function approved(expiresMs=OFFLINE_MAX_MS){
  const now=Date.now();
  return {session:{user:{id:sessionId},expires_at:Math.floor((now+3600000)/1000)},
    profile:{id:sessionId,full_name:'Persona Ejemplo',status:'activo',permission:'completa'},
    authorization:{allowed:true,reason:'approved',catalog_version:CATALOG_VERSION,
      expires_at:new Date(now+expiresMs).toISOString(),expires_in_ms:expiresMs}};
}

test('offline solo al agente autorizado con sesión y catálogo vigentes; no almacena token ni datos de cotización',()=>{
  globalThis.localStorage=fakeStore();
  const req=approved();
  localStorage.setItem('aguilar_agent_session',JSON.stringify({...req.session,access_token:'secreto'}));
  assert.equal(saveOfflineAccess(req),true);
  const grant=readOfflineAccess();
  assert.equal(grant.userId,sessionId);
  assert.equal(grant.profile.permission,'completa');
  assert.ok(grant.remainingMs>0&&grant.remainingMs<=OFFLINE_MAX_MS);
  assert.ok(!localStorage.getItem('aa_cotizador_offline_grant_v1').includes('secreto'));
  localStorage.setItem('aguilar_agent_session',JSON.stringify({user:{id:'otro'},expires_at:req.session.expires_at}));
  assert.equal(readOfflineAccess(),null);
  clearOfflineAccess();assert.equal(readOfflineAccess(),null);
});

test('no se habilita con cuenta limitada, sin aprobación, catálogo diferente o plazo vencido',()=>{
  globalThis.localStorage=fakeStore();
  const req=approved();
  localStorage.setItem('aguilar_agent_session',JSON.stringify(req.session));
  assert.equal(saveOfflineAccess({...req,profile:{...req.profile,permission:'limitada'}}),false);
  assert.equal(saveOfflineAccess({...req,authorization:{...req.authorization,reason:'pending_approval'}}),false);
  assert.equal(saveOfflineAccess({...req,authorization:{...req.authorization,catalog_version:'otro'}}),false);
  assert.equal(saveOfflineAccess({...req,authorization:{...req.authorization,expires_in_ms:0}}),false);
  assert.equal(readOfflineAccess(),null);
});

test('cambio de fecha, expiración de autorización y sesión invalidan acceso offline',()=>{
  globalThis.localStorage=fakeStore();
  const req=approved();
  localStorage.setItem('aguilar_agent_session',JSON.stringify(req.session));
  saveOfflineAccess(req);
  const grant=JSON.parse(localStorage.getItem('aa_cotizador_offline_grant_v1'));
  grant.issuedAt=Date.now()+60000;
  localStorage.setItem('aa_cotizador_offline_grant_v1',JSON.stringify(grant));
  assert.equal(readOfflineAccess(),null);
  grant.issuedAt=Date.now()-OFFLINE_MAX_MS;
  grant.expiresAt=Date.now()-1;
  localStorage.setItem('aa_cotizador_offline_grant_v1',JSON.stringify(grant));
  assert.equal(readOfflineAccess(),null);
  saveOfflineAccess(req);
  localStorage.setItem('aguilar_agent_session',JSON.stringify({...req.session,expires_at:1}));
  assert.equal(readOfflineAccess(),null);
});
