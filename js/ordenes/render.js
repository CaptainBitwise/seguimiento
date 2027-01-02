// Vistas de Órdenes de trabajo del agente. Módulo puro (sin red ni DOM) para poder probarlo.
// Qué filas puede leer cada agente lo decide RLS; aquí solo se presentan.
import {parseOt, BRANCHES} from './ot-code.js';

export const STATUS = {EN_PROCESO: 'En proceso', ACTIVADA: 'Activada: falta documentación', TERMINADA: 'Terminada', CANCELADA: 'Cancelada'};
export const FILE_TYPES = {pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
export const MAX_BYTES = 10 * 1024 * 1024;

const EVENT = {solicitud_registrada: 'Solicitud registrada', agente_asignado: 'Agente asignado', agente_vinculado: 'Vinculada a tu cuenta',
  ot_incorporada: 'Número de OT asignado', ot_corregida: 'Número de OT corregido', estatus: 'Estatus actualizado', comentario: 'Comentario',
  documentacion_solicitada: 'Documentación solicitada', documentacion_recibida: 'Documentación recibida', documento_agregado: 'Documento agregado',
  datos_actualizados: 'Datos actualizados', importada: 'Registrada desde el reporte de GNP', cotizada: 'GNP ya cotizó', observacion_gnp: 'Observación de GNP'};
const WHO = {coordinador: 'Coordinación', agente: 'Tú', sistema: 'Sistema'};

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const TZ = 'America/Mexico_City';
export const when = v => v ? new Intl.DateTimeFormat('es-MX', {dateStyle: 'medium', timeStyle: 'short', timeZone: TZ}).format(new Date(v)) : '—';
export const day = v => v ? new Intl.DateTimeFormat('es-MX', {dateStyle: 'medium', timeZone: TZ}).format(new Date(v)) : '—';

export const statusBadge = status => `<span class="badge ot-badge ot-badge--${esc(status)}">${esc(STATUS[status] || status)}</span>`;

export function otPlate(ot) {
  const p = parseOt(ot);
  if (!p) return '<span class="ot-code ot-code--empty">OT pendiente</span>';
  return `<span class="ot-code" aria-label="OT ${esc(p.code)}"><b>${p.code.slice(0, 2)}</b><b>${p.monthCode}</b>${p.day ? `<b>${p.code.slice(2 + p.monthCode.length, 4 + p.monthCode.length)}</b>` : ''}<b>${p.branch}</b><b>${p.seq}</b></span>`;
}

const OPEN = ['EN_PROCESO', 'ACTIVADA'];
const fold = v => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function filterOrders(orders, {status = '', search = ''} = {}) {
  const term = fold(search).replace(/\s+/g, '');
  const matches = o => !status || (status === 'SIN_OT' ? OPEN.includes(o.status) && !o.ot : o.status === status);
  return orders.filter(o => matches(o) &&
    (!term || [o.ot, o.folio, o.customer_name, o.policy].some(v => fold(v).replace(/\s+/g, '').includes(term))));
}

const itemList = (orders, types) => `<ul class="ot-list">${orders.map(o => {
  const type = types.find(t => t.code === o.type_code)?.label || o.type_code;
  return `<li><button type="button" data-ot-open="${esc(o.id)}">
    <span class="ot-list-main">${otPlate(o.ot)}<strong>${esc(o.customer_name || type)}</strong>
      <small>${esc([o.folio, type, BRANCHES[o.branch]].filter(Boolean).join(' · '))}</small></span>
    <span class="ot-list-side">${statusBadge(o.status)}<small>Último movimiento ${day(o.last_activity_at)}</small></span></button></li>`;
}).join('')}</ul>`;

const NEW_BUTTON = '<button type="button" class="button" data-route="orden-new">＋ Nueva orden</button>';

export function homeHtml(orders, types, firstName, heading, {canQuote, guide}) {
  const metrics = [['ACTIVADA', 'Activadas', 'Falta documentación'], ['EN_PROCESO', 'En proceso', 'Tu equipo está trabajando'],
    ['SIN_OT', 'Sin número de OT', 'GNP aún no la asigna'], ['TERMINADA', 'Terminadas', 'Trámites concluidos'], ['CANCELADA', 'Canceladas', 'Consulta el motivo']];
  return heading(`Hola, ${firstName}`, 'Aquí tienes el panorama de tus órdenes de trabajo.', NEW_BUTTON) +
    (canQuote ? '<section class="quote-band"><div><h2>Cotiza un seguro de Vida</h2><p>Arma la propuesta de tu cliente y consulta tus cotizaciones guardadas.</p></div>' +
      '<button type="button" class="button orange" data-route="cotizador">Abrir cotizador</button></section>' : '') +
    `<div class="metrics">${metrics.map(([status, title, sub]) => `<button type="button" class="metric metric--${status}" data-ot-status-filter="${status}"><span class="metric-top"><span>${title}</span><span class="metric-dot"></span></span><strong>${filterOrders(orders, {status}).length}</strong><small>${sub}</small></button>`).join('')}</div>` +
    `<div class="grid-content"><section class="card"><div class="section-head"><h2>Actividad reciente</h2><button class="button subtle small" data-route="ordenes">Ver todas →</button></div>${orders.length
      ? itemList(orders.slice(0, 5), types)
      : '<div class="empty"><h3>Aún no tienes órdenes de trabajo</h3><p>Registra la primera y aquí verás su avance.</p></div>'}</section>${guide}</div>`;
}

export function listHtml(orders, filters, types, heading, older = 0) {
  const shown = filterOrders(orders, filters);
  const count = status => filterOrders(orders, {status}).length;
  const tabs = [['', 'Todas'], ['EN_PROCESO', 'En proceso'], ['ACTIVADA', 'Activadas'], ['SIN_OT', 'Sin OT'], ['TERMINADA', 'Terminadas'], ['CANCELADA', 'Canceladas']];
  return heading('Órdenes de trabajo', 'El avance de tus trámites ante GNP, con las observaciones de tu coordinador.', NEW_BUTTON) +
    `<section class="card stack">
      <div class="ot-tabs" role="group" aria-label="Filtrar por estatus">${tabs.map(([k, l]) =>
        `<button type="button" data-ot-status-filter="${k}" aria-pressed="${filters.status === k}">${l} <span>${count(k)}</span></button>`).join('')}</div>
      <form data-ot-form="search" class="ot-search"><label class="field">Buscar por OT, folio, cliente o póliza<input name="search" type="search" value="${esc(filters.search)}" maxlength="80"></label><button type="submit" class="button secondary">Buscar</button></form>
      ${shown.length ? itemList(shown, types)
        : `<div class="empty"><h3>${orders.length ? 'No hay órdenes con ese filtro' : 'Aún no tienes órdenes de trabajo'}</h3><p>${orders.length ? 'Cambia el estatus o la búsqueda.' : 'Registra una nueva; el número de OT aparecerá cuando GNP lo asigne.'}</p></div>`}
    </section>${older ? `<p><button type="button" class="button subtle" data-route="requests">Ver solicitudes anteriores</button></p>` : ''}`;
}

export function newHtml(types, key, heading) {
  return heading('Nueva orden de trabajo', 'No necesitas el número de OT: tu coordinador lo agrega cuando exista.',
    '<button type="button" class="button secondary" data-route="ordenes">← Órdenes de trabajo</button>') +
    `<section class="card"><form data-ot-form="new" class="stack" data-key="${esc(key)}">
      <div class="form-grid">
        <label class="field">Tipo de solicitud<select name="type_code" required>${types.filter(t => t.active).map(t => `<option value="${esc(t.code)}">${esc(t.label)}</option>`).join('')}</select></label>
        <label class="field">Ramo<select name="branch"><option value="">No estoy seguro</option>${Object.entries(BRANCHES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
        <label class="field">Cliente o contratante<input name="customer_name" maxlength="160" required></label>
        <label class="field">Póliza (opcional)<input name="policy" maxlength="40"></label>
      </div>
      <label class="field">¿Qué necesitas?<textarea name="description" rows="5" required minlength="5" maxlength="4000" placeholder="Describe el trámite. Si tienes una referencia CIGNNE o SV0, inclúyela."></textarea></label>
      <p class="muted">Podrás adjuntar documentos en cuanto la registres.</p>
      <div class="form-error" role="alert"></div>
      <button type="submit" class="button">Registrar orden</button>
    </form></section>`;
}

/** Documentación pedida y todavía sin respuesta. */
export function pendingRequest(events) {
  const sorted = [...events].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
  let pending = null;
  for (const e of sorted) {
    if (e.kind === 'documentacion_solicitada' || (e.kind === 'estatus' && e.data?.to === 'ACTIVADA')) pending = e;
    else if (e.kind === 'estatus' && e.data?.from === 'ACTIVADA') pending = null;
    else if (e.kind === 'documentacion_recibida' || (e.kind === 'documento_agregado' && e.actor_role === 'agente')) pending = null;
  }
  return pending;
}

function eventText(e) {
  const d = e.data || {};
  if (e.kind === 'estatus') return [`${STATUS[d.from] || ''} → ${STATUS[d.to] || ''}`, d.policy && `Póliza emitida: ${d.policy}`, e.body].filter(Boolean).join('\n');
  if (e.body) return e.body;
  if (e.kind === 'ot_incorporada' || e.kind === 'ot_corregida') return d.to || '';
  if (e.kind === 'documento_agregado') return d.filename || '';
  return '';
}

export function detailHtml({order: o, events, files}, types, keys, heading) {
  const type = types.find(t => t.code === o.type_code)?.label || o.type_code;
  const asked = ['EN_PROCESO', 'ACTIVADA'].includes(o.status) && pendingRequest(events);
  const facts = [['Tipo', type], ['Ramo', BRANCHES[o.branch]], ['Cliente', o.customer_name], ['Póliza', o.policy], ['Producto', o.product],
    ['Registrada', when(o.received_at)], ['OT asignada', o.ot_assigned_at && when(o.ot_assigned_at)],
    ['Terminada', o.completed_at && when(o.completed_at)], ['Cancelada', o.cancelled_at && when(o.cancelled_at)], ['Motivo de cancelación', o.cancel_reason]];
  return heading(o.folio, type, '<button type="button" class="button secondary" data-route="ordenes">← Órdenes de trabajo</button>') +
    `<div class="detail-grid"><div class="stack">
      <section class="card stack">
        <div class="section-head">${otPlate(o.ot)}${statusBadge(o.status)}</div>
        ${asked ? `<p class="ot-asked" role="note"><strong>Te piden documentación:</strong> ${esc(asked.body || 'adjunta lo pendiente o escribe a tu coordinador para confirmar qué falta.')}</p><div class="actions"><button type="button" class="button small" data-action="goto-files">Adjuntar documentación</button></div>` : ''}
        <dl class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${o.description ? `<p class="description">${esc(o.description)}</p>` : ''}
      </section>
      <section class="card stack"><h2>Seguimiento</h2>
        <form data-ot-form="note" class="stack" data-id="${esc(o.id)}" data-key="${esc(keys.note)}">
          <label class="field">Escribe a tu coordinador<textarea name="body" rows="3" required maxlength="5000"></textarea></label>
          <div class="form-error" role="alert"></div>
          <button type="submit" class="button small">Enviar comentario</button>
        </form>
        <ol class="ot-history">${[...events].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id).map(e => `<li>
          <p><strong>${esc(EVENT[e.kind] || 'Actividad')}</strong></p>
          ${eventText(e) ? `<p class="ot-history-text">${esc(eventText(e))}</p>` : ''}
          <p class="muted">${when(e.created_at)} · ${WHO[e.actor_role] || ''}</p></li>`).join('') || '<li><p class="muted">Todavía no hay movimientos.</p></li>'}</ol>
      </section>
    </div>
    <section class="card stack"><h2>Documentos</h2>
      ${files.length ? `<ul class="ot-files">${files.map(f => `<li><button type="button" class="button subtle small" data-ot-download="${esc(f.storage_path)}">${esc(f.filename)}</button><small class="muted">${day(f.created_at)} · ${Math.ceil(f.bytes / 1024)} KB</small></li>`).join('')}</ul>` : '<p class="muted">Sin documentos.</p>'}
      <form data-ot-form="file" class="stack" data-id="${esc(o.id)}">
        <label class="field">Adjuntar PDF, JPG, PNG, XLSX o DOCX (hasta 10 MB)<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx"></label>
        <div class="form-error" role="alert"></div>
        <button type="submit" class="button secondary small">Subir documento</button>
      </form>
    </section></div>`;
}
