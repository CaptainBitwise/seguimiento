// Modalidades de pago (PrimasParcialidad de Nautilus): Anual / Semestral /
// Trimestral / Mensual con su recargo por pago fraccionado.
//
// Evidencia REA (Nautilus v3.1.11.11):
// - jsProyeccion.js obtenerRecargoPorPagoFraccionado(): ProductoFormaPago
//   INNER JOIN RecargoFormaPago (IdNecesidad, IdProducto, IdFormaPago, IdMoneda)
//   INNER JOIN FormasPago, ORDER BY ProductoFormaPago.Orden.
// - resource_3ff712.txt getResultadoCotizacion(): PrimasParcialidad[] con
//   {Descripcion, Id, Pagos (1/2/4/12), Prima, PrimaAnualizada}.
// - resource_2df773.txt (ticket): "%1 pago%2 de:" + "Anualizado:".
// - Redondeo al peso (Math.round): la captura de Capitaliza (133,772 / 12 =
//   11,147.67) muestra 11,148, que sólo sale con redondeo, no con piso.
// - Recargo sólo cuando la forma cae en su posición canónica (1 Anual,
//   2 Semestral, 3 Trimestral, 4 Mensual): Nautilus indexa la lista devuelta
//   por posición, no por IdFormaPago. Capitaliza publica [Anual, Mensual], así
//   que el 1.0% de RecargoFormaPago (fila IdFormaPago=4) queda fuera de su
//   hueco y el ticket no lo muestra. Verificado en vivo 2026-11-06: Prima total
//   133,772 → Anual 1 pago de 133,772 y Mensual 12 pagos de 11,148, AMBOS con
//   Anualizado 133,772. Trasciende ([1,2,3,4]) sí aplica 0/4/6.3/8.
//
// Este módulo NO toca el motor de precios: sólo deriva el total anual ya
// calculado por engine.quote() con los recargos exportados del catálogo.
import {STANDARD_PRODUCTS as PRODUCTS} from './products.js';
import {FORMAS_PAGO_CON, RECARGO_FORMA_PAGO_CON} from './data-consolida.js';

/**
 * Modalidades de pago de un producto para un total anual.
 * @param {string} pkey 'cap' | 'tra' | 'con'
 * @param {number} totalAnual total anual a pagar (prima del seguro + ahorro)
 * @param {number|string} plan plazo de pago seleccionado (para recargos por plan)
 * @returns {Array<{id:number, descripcion:string, pagos:number, recargo:number,
 *                  prima:number, anualizada:number}>}
 */
// Consolida trae sus modalidades de ProductoFormaPago y recargos en archivos
// propios (IdProducto=14, Moneda Nacional=1, Nautilus v3.1.11.12).
// No sustituirlos por las tasas de Trasciende o Capitaliza.
function consolidaPaymentCatalog(planId) {
  return [...FORMAS_PAGO_CON].sort((a, b) => a.orden - b.orden).flatMap(form => {
    const entries = RECARGO_FORMA_PAGO_CON.filter(row => row.formaPago === form.id &&
      row.moneda === 1 && (row.plan === -1 || row.plan === planId));
    const exact = entries.find(row => row.plan === planId);
    const matched = exact || entries.find(row => row.plan === -1);
    if (!matched || !Number.isFinite(matched.recargo) || !Number.isSafeInteger(form.numeroPagos) || form.numeroPagos < 1) return [];
    return [{id:form.id, descripcion:form.descripcion, pagos:form.numeroPagos,
      recargo:matched.recargo, plan:matched.plan}];
  });
}

export function paymentForms(pkey, totalAnual, plan) {
  const p = pkey === 'con' ? {formasPago:consolidaPaymentCatalog(Number(plan))} : PRODUCTS[pkey];
  const total = Number(totalAnual);
  if (!p || !Array.isArray(p.formasPago) || !p.formasPago.length) return [];
  if (!Number.isFinite(total) || total <= 0) return [];

  const planId = Number(plan);
  const byId = new Map();
  for (const row of p.formasPago) {
    if (row.plan !== -1 && row.plan !== planId) continue;   // recargo específico de plan
    const current = byId.get(row.id);
    // Ante dos filas para la misma forma gana la del plan; -1 aplica a todos.
    if (!current || (current.plan === -1 && row.plan !== -1)) byId.set(row.id, row);
  }

  const forms = [...byId.values()];
  // Cada forma sólo refleja su recargo si está en su posición canónica.
  const canonicas = forms.every((row, i) => row.id === i + 1);

  return forms.map(row => {
    const recargo = canonicas ? row.recargo : 0;
    const factor = 1 + recargo / 100;
    const anualizada = Math.round(total * factor);
    return {
      id: row.id,
      descripcion: row.descripcion,
      pagos: row.pagos,
      recargo,
      prima: Math.round(total * factor / row.pagos),
      anualizada,
    };
  });
}
