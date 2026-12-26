// Datos y acciones de Órdenes de trabajo. RLS limita todo al agente con sesión;
// los filtros por agent_id y visibility son una segunda barrera, no la única.
import {db} from '../api.js';
import {canUse} from '../portal-access.js';
import {listHtml, homeHtml, newHtml, detailHtml, FILE_TYPES, MAX_BYTES} from './render.js';

const state = {filters: {status: '', search: ''}, orderId: null, noteKey: null, types: []};

export function resetOrdenes() {
  state.filters = {status: '', search: ''};
  state.orderId = null;
  state.noteKey = null;
  state.types = [];
}

const unwrap = ({data, error}) => { if (error) throw new Error(error.message); return data; };

async function types() {
  if (!state.types.length) state.types = unwrap(await db.from('ot_request_types').select('code,label,active,sort').order('sort'));
  return state.types;
}

const myOrders = profile => db.from('ot_orders').select('id,folio,ot,status,type_code,branch,customer_name,policy,last_activity_at')
  .eq('agent_id', profile.id).is('merged_into', null).order('last_activity_at', {ascending: false}).limit(1000).then(unwrap);

/** Lo capturado antes de este módulo sigue consultable; los traspasos tienen su propia pantalla. */
async function olderCount(profile) {
  const {data, error} = await db.from('followup_requests').select('type').limit(1000);
  if (error) return 0;
  return data.filter(r => r.type !== 'Traspaso de cartera' || !canUse('transfer', profile)).length;
}

export async function ordenesHome(profile, heading, guide) {
  const [orders, catalog] = await Promise.all([myOrders(profile), types()]);
  return homeHtml(orders, catalog, profile.full_name.split(' ')[0], heading, {canQuote: canUse('cotizador', profile), guide});
}

export async function ordenesView(name, profile, heading, id) {
  if (name === 'orden-new') return newHtml(await types(), crypto.randomUUID(), heading);
  if (name === 'orden') {
    // La llave cambia por orden o al enviar; si cambiara en cada consulta, la pantalla se repintaría sin novedades.
    if (!state.noteKey || (id && id !== state.orderId)) state.noteKey = crypto.randomUUID();
    state.orderId = id || state.orderId;
    const [order, events, files, catalog] = await Promise.all([
      db.from('ot_orders').select('*').eq('id', state.orderId).eq('agent_id', profile.id).maybeSingle().then(unwrap),
      db.from('ot_events').select('id,kind,body,data,actor_role,created_at').eq('order_id', state.orderId).eq('visibility', 'compartida').order('created_at', {ascending: false}).limit(200).then(unwrap),
      db.from('ot_attachments').select('storage_path,filename,bytes,created_at').eq('order_id', state.orderId).eq('visibility', 'compartida').order('created_at', {ascending: false}).then(unwrap),
      types(),
    ]);
    if (!order) throw new Error('La orden no está disponible.');
    return detailHtml({order, events, files}, catalog, {note: state.noteKey}, heading);
  }
  const [orders, catalog, older] = await Promise.all([myOrders(profile), types(), olderCount(profile)]);
  return listHtml(orders, state.filters, catalog, heading, older);
}

async function upload(orderId, file) {
  const extension = file.name.split('.').pop().toLowerCase();
  const mime = FILE_TYPES[extension];
  if (!mime) throw new Error('Formato no permitido. Usa PDF, JPG, PNG, XLSX o DOCX.');
  if (!file.size || file.size > MAX_BYTES) throw new Error('El archivo debe pesar hasta 10 MB.');
  const path = `${orderId}/${crypto.randomUUID()}.${extension}`;
  unwrap(await db.storage.from('ot-documentos').upload(path, file, {contentType: mime}));
  unwrap(await db.rpc('ot_attach', {payload: {order_id: orderId, path, filename: file.name, mime_type: mime, bytes: file.size}}));
}

/** Devuelve la pantalla a mostrar después de guardar: {route, id?, message?}. */
export async function ordenesSubmit(form) {
  const values = Object.fromEntries(new FormData(form));
  const kind = form.dataset.otForm;
  if (kind === 'search') {
    state.filters.search = values.search.trim();
    return {route: 'ordenes'};
  }
  if (kind === 'new') {
    const saved = unwrap(await db.rpc('ot_save', {payload: {...values, idempotency_key: form.dataset.key}}));
    state.orderId = saved.id;
    return {route: 'orden', id: saved.id, message: `Orden ${saved.folio} registrada.`};
  }
  if (kind === 'note') {
    unwrap(await db.rpc('ot_add_note', {payload: {order_id: form.dataset.id, body: values.body, idempotency_key: form.dataset.key}}));
    state.noteKey = null;
    return {route: 'orden', message: 'Comentario enviado.'};
  }
  await upload(form.dataset.id, values.file);
  return {route: 'orden', message: 'Documento agregado.'};
}

export async function ordenesClick(button) {
  if (button.dataset.otStatusFilter !== undefined) {
    state.filters.status = button.dataset.otStatusFilter;
    return {route: 'ordenes'};
  }
  if (button.dataset.otOpen) {
    state.orderId = button.dataset.otOpen;
    return {route: 'orden', id: state.orderId};
  }
  // La pestaña se abre antes de pedir la URL firmada para que el navegador no la bloquee.
  const tab = window.open('', '_blank');
  if (!tab) throw new Error('Tu navegador bloqueó la nueva pestaña. Permite ventanas emergentes para este portal y vuelve a intentarlo.');
  try {
    const {signedUrl} = unwrap(await db.storage.from('ot-documentos').createSignedUrl(button.dataset.otDownload, 60));
    if (tab) { tab.opener = null; tab.location = signedUrl; }
  } catch (error) { tab?.close(); throw error; }
  return null;
}

/** El correo enlaza a #ot=<id>: se abre esa orden después de iniciar sesión. */
export function openFromHash(hash) {
  const id = new URLSearchParams(hash.replace(/^#/, '')).get('ot');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id || '')) return false;
  state.orderId = id;
  return true;
}
