// Catálogo de los productos con captura estándar (los que comparten formulario).
// Consolida tiene el suyo en data-consolida.js.
import {PRODUCTS} from './data.js';
export const STANDARD_PRODUCTS = Object.freeze({...PRODUCTS});

/** Plazos que admite un plan; sin regla propia, todos. */
export function plazosDe(product, plan) {
  const p = STANDARD_PRODUCTS[product];
  const ids = p?.plazosPorPlan?.[plan];
  return ids ? p.plazos.filter(x => ids.includes(x.id)) : p?.plazos ?? [];
}
