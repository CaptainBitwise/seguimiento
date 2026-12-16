// Columnas de la proyección de Profesional (12) y Profesional Abuelos (20).
// Sólo datos: lo importan profesional.js y projection-catalog.js sin ciclos.
import {PRODUCT_PRO, PRODUCT_PAB} from './data-profesional.js';

const PRODUCTOS = Object.freeze({pro: PRODUCT_PRO, pab: PRODUCT_PAB});
// «Prorrogado» (años, meses, efectivo) usa tablas de mortalidad: no se ofrece.
const SIN_PRORROGADO = new Set([10, 11, 12]);
// ColumnaProducto.idAgrupadorCol (12 y 20) → ColumnasAgrupacion.
const GRUPO = Object.freeze({1: 'Básicas', 2: 'Costos y Valores del Seguro', 3: 'Aportaciones y Retiros', 4: 'Proyecciones'});
const GRUPO_COLUMNA = Object.freeze({1: 1, 2: 1, 3: 1, 4: 3, 5: 3, 6: 1, 7: 4, 8: 4, 9: 4, 10: 2, 11: 2, 12: 2, 13: 4, 14: 1, 15: 4, 19: 1, 20: 1, 22: 1, 32: 1, 33: 4});

/** Columnas de la proyección que el portal puede calcular, en el orden de Nautilus. */
export function columnasProyeccion(key) {
  return (PRODUCTOS[key]?.columnas ?? []).filter(c => !SIN_PRORROGADO.has(c.id));
}

/** Columnas con su grupo, en el formato de PROJECTION_COLUMNS. */
export function catalogoColumnas(key) {
  return columnasProyeccion(key).map(c => ({id: c.id, label: c.descripcion, group: GRUPO[GRUPO_COLUMNA[c.id]] ?? 'Proyecciones'}));
}
