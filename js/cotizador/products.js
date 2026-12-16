// Catálogo de los productos con captura estándar (los que comparten formulario).
// Consolida tiene el suyo en data-consolida.js.
import {PRODUCTS} from './data.js';
import {PRODUCT_DOT} from './data-dotal.js';
import {PRODUCT_PRO, PRODUCT_PAB} from './data-profesional.js';

// Profesional (pro) y Profesional Abuelos (pab) cotizan con profesional.js; aquí
// sólo aportan su catálogo (formas de pago, planes y plazos).
export const STANDARD_PRODUCTS = Object.freeze({...PRODUCTS, dot: PRODUCT_DOT, pro: PRODUCT_PRO, pab: PRODUCT_PAB});

/** Plazos que admite un plan; sin regla propia, todos. */
export function plazosDe(product, plan) {
  const p = STANDARD_PRODUCTS[product];
  const ids = p?.plazosPorPlan?.[plan];
  return ids ? p.plazos.filter(x => ids.includes(x.id)) : p?.plazos ?? [];
}
