import test from 'node:test';
import assert from 'node:assert/strict';
import {filterOrders, pendingRequest, listHtml, detailHtml} from './render.js';

const heading = (t, d, a = '') => `<h1>${t}</h1>${d}${a}`;
const order = over => ({id: 'o1', folio: 'SOL-2026-000001', ot: null, status: 'EN_PROCESO', type_code: 'X', branch: 'V',
  customer_name: 'Lucía Barragán', policy: null, received_at: '2026-12-10T18:00:00Z', last_activity_at: '2026-12-10T18:00:00Z', ...over});

test('filtra por estatus y busca por OT o cliente sin acentos', () => {
  const list = [order({ot: '26DD8909'}), order({id: 'o2', status: 'TERMINADA', customer_name: 'Raúl Cano'})];
  assert.equal(filterOrders(list).length, 1);
  assert.equal(filterOrders(list, {status: '', search: 'lucia'}).length, 1);
  assert.equal(filterOrders(list, {status: '', search: '26dd 8909'}).length, 1);
  assert.equal(filterOrders(list, {status: 'TERMINADA', search: 'lucia'}).length, 0);
});

test('la documentación pedida deja de estar pendiente cuando el agente adjunta', () => {
  const ask = {id: 1, kind: 'documentacion_solicitada', body: 'INE', created_at: '2026-12-10T10:00:00Z'};
  const own = {id: 2, kind: 'documento_agregado', actor_role: 'agente', created_at: '2026-12-11T10:00:00Z'};
  assert.equal(pendingRequest([ask]), ask);
  assert.equal(pendingRequest([own, ask]), null);
  assert.equal(pendingRequest([ask, {...own, actor_role: 'coordinador'}]), ask);
});

test('escapa el contenido capturado por personas', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const list = listHtml([order({customer_name: evil})], {status: '', search: evil}, [], heading);
  const detail = detailHtml({order: order({customer_name: evil, description: evil}),
    events: [{id: 1, kind: 'comentario', body: evil, actor_role: 'coordinador', created_at: '2026-12-10T10:00:00Z'}],
    files: [{storage_path: 'a"b', filename: evil, bytes: 10, created_at: '2026-12-10T10:00:00Z'}]}, [], {note: 'k'}, heading);
  for (const html of [list, detail]) assert.ok(!html.includes(evil));
});
