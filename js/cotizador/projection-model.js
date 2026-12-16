// Column arrangements contain no quote values or customer records.
import {parseTable, validateQuote, blankQuote} from '../cotizaciones/model.js';
import {PROJECTION_COLUMNS} from './projection-catalog.js';
import {FORMAT_SECTIONS} from './format-sections.js';
import {generateNative} from './projection-engine.js';

export {parseTable};
export const productName = key => key === 'cap' ? 'Capitaliza' : key === 'tra' ? 'Trasciende' : key === 'trm' ? 'Trasciende Menores' : key === 'con' ? 'Consolida' : key === 'dot' ? 'Dotal' : key === 'pro' ? 'Profesional' : key === 'pab' ? 'Profesional Abuelos' : '';
/** Nombre para documentos y listas cuando no se capturó el del asegurado. */
export const SIN_NOMBRE = 'Apreciable';
export const clientOrDefault = client => String(client ?? '').trim() || SIN_NOMBRE;
export const columnSignature = columns => JSON.stringify(columns.map(c => c.label));
// Nautilus QML: maximoColumnasImpresion = 8 (single-product Flexible format).
export const PRINT_COLUMN_LIMIT = 8;
export const PRINT_COLUMN_NOTICE = 'Para efectos de impresión sólo se consideran las primeras 8 columnas por producto.';
export function validateTable(table) {
  const q = validateQuote({...blankQuote(), columns: table.columns, rows: table.rows});
  return {columns: q.columns, rows: q.rows};
}
export function normalizeLayout(columns, value = {}) {
  const ids = columns.map(c => c.id);
  const order = [...new Set((Array.isArray(value.order) ? value.order : []).filter(id => ids.includes(id)))];
  for (const id of ids) if (!order.includes(id)) order.push(id);
  // Nautilus mantiene Año como primera columna, incluso al cargar presets antiguos.
  if(ids.length && order[0]!==ids[0]) {order.splice(order.indexOf(ids[0]),1);order.unshift(ids[0]);}
  const hidden = [...new Set((Array.isArray(value.hidden) ? value.hidden : []).filter(id => ids.includes(id) && id !== ids[0]))];
  const groups = Object.fromEntries(ids.map(id => [id, typeof value.groups?.[id] === 'string' ? value.groups[id].trim().slice(0,60) : '']));
  return {order, hidden, groups};
}
/** Reordena entre grupos o en la barra horizontal sin desplazar la primera columna. */
export function moveLayoutColumn(columns, value, from, to, {groupTarget=false,after=false}={}) {
  const p=normalizeLayout(columns,value);
  const fixed=columns[0]?.id;
  if(!from||!to||from===to||from===fixed||!p.order.includes(from)||!p.order.includes(to))return p;
  if(groupTarget)p.groups[from]=p.groups[to];
  p.order.splice(p.order.indexOf(from),1);
  p.order.splice(Math.max(1,p.order.indexOf(to)+(after?1:0)),0,from);
  return p;
}
// Vista con la que abre Capitaliza (decisión de la agencia, 2026-12-11). El resto
// de las columnas queda disponible en el organizador.
export const CAPITALIZA_TEMPLATE = Object.freeze([
  'Año','Aportación Anual','Monto deducible al Art. 151','Aportación Anual Acumulada',
  'Prem. de Leal. del Obj. de Ahorro/ Tasa Histórica de 10 años',
  'Proyec. del Obj. de Ahorro/Tasa Histórica de 10 años',
  'Suma Asegurada','Protec. Tot./ Tasa Histórica de 10 años',
]);
export function defaultLayout(columns, kind = 'all', product = 'cap') {
  const layout = normalizeLayout(columns);
  const samples={capitaliza:[1,6,12,26,7,17],adicionales:[1,6,12,26,7,17,4,23],trasciende:[1,2,3,14,20,8,13],consolida:[1,2,3,43,14,22,7],dotal:[1,2,3,20,14,8,15],
    // Profesional y Abuelos: prima, ahorro garantizado y valores en efectivo garantizado y proyectado.
    profesional:[1,2,3,20,33,7,8,15]};
  const selected=samples[kind];
  if(kind==='capitaliza'){
    const ids=CAPITALIZA_TEMPLATE.map(label=>columns.find(c=>c.label===label)?.id).filter(Boolean);
    layout.order=normalizeLayout(columns,{order:ids}).order;
  }
  for (const [index,c] of columns.entries()) {
    // La columna obligatoria «Año» también pertenece a «Básicas» en Nautilus.
    const meta=PROJECTION_COLUMNS[product]?.find(x=>x.label===c.label);
    layout.groups[c.id] = meta?.group || 'Proyecciones';
    const shown=kind==='capitaliza'?CAPITALIZA_TEMPLATE.includes(c.label):selected?.includes(meta?.id);
    if (index>0 && selected && !shown) layout.hidden.push(c.id);
  }
  return layout;
}
export function printableColumns(table, value) {
  const layout = normalizeLayout(table.columns, value);
  // jsFormatos.js:8048-8061 traverses visible grid columns in their current
  // order, stopping at eight. Group labels organize selection, not PDF tables.
  return layout.order.filter(id => !layout.hidden.includes(id))
    .slice(0, PRINT_COLUMN_LIMIT).map(id => table.columns.find(c => c.id === id));
}
export function validateCombinations(raw, columns) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0,20).filter(p => p && typeof p.name === 'string' && p.name.trim() && p.signature === columnSignature(columns))
    .map(p => ({name:p.name.trim().slice(0,60),signature:columnSignature(columns),...normalizeLayout(columns,p)}));
}
export function storeCombination(existing, name, columns, layout) {
  name = String(name || '').trim();
  if (!name || name.length > 60) throw new Error('Escribe un nombre de combinación de hasta 60 caracteres.');
  const list = validateCombinations(existing,columns).filter(p => p.name !== name);
  if (list.length >= 20) throw new Error('Puedes guardar hasta 20 combinaciones por tabla. Elimina alguna antes de agregar otra.');
  return [...list, {name,signature:columnSignature(columns),...normalizeLayout(columns,layout)}];
}
export function validateConsolidaProjection(snapshot, projection) {
  if(snapshot?.input?.product!=='con')return true;
  const years=65-Number(snapshot.input.edad),inflation=Number(snapshot.input.inflacion);
  if(!Number.isSafeInteger(years)||years<1||!Number.isFinite(inflation)||
      projection?.product!=='con'||!Array.isArray(projection?.columns)||
      !Array.isArray(projection?.rows)||projection.rows.length!==years)
    throw new Error('Genera la proyección completa de Consolida con el escenario vigente antes de descargar el PDF.');
  const expected=generateNative(snapshot,inflation,years);
  for(const column of expected.columns){
    const matches=projection.columns.filter(c=>c.label===column.label);
    if(matches.length!==1)throw new Error('La proyección de Consolida debe conservar todas las columnas calculadas, aunque algunas no se impriman.');
    for(let i=0;i<years;i++){
      const value=String(projection.rows[i]?.[matches[0].id]??'');
      const wanted=String(expected.rows[i][column.id]);
      if(!/^-?\d+$/.test(value)||!Number.isSafeInteger(Number(value))||
          !/^-?\d+$/.test(wanted)||Number(value)!==Number(wanted))
        throw new Error(`Recalcula Consolida antes de descargar: «${column.label}», año ${i+1}, tiene una cifra pendiente o desactualizada.`);
    }
  }
  return true;
}

// El nombre es opcional en los tres productos: sin él, el documento dice «Apreciable».
export function validateDocument({snapshot, projection, format, sections}) {
  // Hábito: sólo los valores verificados con Nautilus (1 = Fumador, 2 = No Fumador).
  const habitoDoc = snapshot?.input?.habito ?? 'no_fumador';
  if (habitoDoc !== 'no_fumador' && habitoDoc !== 'fumador') throw new Error('Hábito no reconocido. Selecciona un hábito válido.');
  if (!snapshot?.result?.ok || !productName(snapshot?.input?.product)) throw new Error('Completa una cotización válida antes de generar el documento.');
  if (!['ficha','proyeccion'].includes(format)) throw new Error('Selecciona un formato válido.');
  const known = new Set((FORMAT_SECTIONS[snapshot.input.product] || []).map(s => s.id));
  if (!Array.isArray(sections) || !sections.length) throw new Error('Selecciona las secciones del formato.');
  if (sections.some(id => !known.has(id))) throw new Error('El documento incluye secciones que no pertenecen a este producto.');
  if (format === 'proyeccion' && !sections.includes(44)) throw new Error('El formato de proyección requiere la sección «Proyección».');
  if (format === 'proyeccion') {
    if (!projection?.rows?.length) throw new Error('Genera o importa una proyección antes de preparar el documento.');
    if (projection.product !== snapshot.input.product) throw new Error('La proyección no corresponde al producto seleccionado.');
    validateTable(projection);
  }
  if(snapshot.input.product==='con'&&(format==='proyeccion'||sections.includes(44)))
    validateConsolidaProjection(snapshot,projection);
  const r = snapshot.result;
  if (!Number.isSafeInteger(r.suma) || !Number.isSafeInteger(r.totalAnual) || r.totalAnual < r.suma) throw new Error('No está disponible el total anual de la cotización.');
  return true;
}
