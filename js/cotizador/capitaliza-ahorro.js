// Ahorro adicional de Capitaliza (columnas 04, 05, 23 y 116 de Nautilus).
// Reglas leídas del ejecutable instalado (ProyeccionesCapitaliza, 0x513ee0) y
// de su JS (validaAgregarAportacion); sin datos de clientes ni de red.
//   saldo_n = (saldo_(n−1) + aportación_n − retiro_n) × (1 + tasa)
// No lleva el 0.999^12 del objetivo de ahorro. Cotejado con la cotización de
// referencia «H73 P10 Temporal con ahorro adicional».

/** 5 UMA anuales: tope deducible del Art. 151 que usa Nautilus (TopeUma). */
export const TOPE_ART151 = 213973.2;
const MAX_MONTO = 999999999;

function movimientos(value) {
  const out = {};
  for (const [year, raw] of Object.entries(value && typeof value === 'object' ? value : {})) {
    const y = Number(year), monto = Number(raw);
    if (Number.isSafeInteger(y) && y >= 1 && y <= 100 && Number.isFinite(monto) && monto > 0 && monto <= MAX_MONTO) out[y] = monto;
  }
  return out;
}

/**
 * Nautilus lleva el ahorro adicional en su propia pestaña de estrategia, con sus
 * tasas. La agencia lo configura con «Utilizar tasas personalizadas» en 11% / 11%.
 */
export const SAVINGS_RATE = 11;
export const DEFAULT_SAVINGS = Object.freeze({aportaciones: {}, retiros: {}, tasasPropias: true, rate5: SAVINGS_RATE, rate10: SAVINGS_RATE});

/**
 * tasasPropias false = usa las tasas del objetivo de ahorro. Devuelve null
 * cuando todo está por defecto y no hay nada que guardar.
 */
export function normalizeSavings(value) {
  const aportaciones = movimientos(value?.aportaciones), retiros = movimientos(value?.retiros);
  const tasa = raw => {
    const n = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n : SAVINGS_RATE;
  };
  const out = {aportaciones, retiros, tasasPropias: value?.tasasPropias !== false, rate5: tasa(value?.rate5), rate10: tasa(value?.rate10)};
  const vacio = !Object.keys(aportaciones).length && !Object.keys(retiros).length;
  return vacio && out.tasasPropias && out.rate5 === SAVINGS_RATE && out.rate10 === SAVINGS_RATE ? null : out;
}

/**
 * Primer año en que los retiros superan lo aportado (regla de Nautilus), o
 * null si todo cuadra.
 */
export function savingsConflict(savings, years) {
  let neto = 0;
  for (let y = 1; y <= years; y++) {
    neto += (savings?.aportaciones?.[y] || 0) - (savings?.retiros?.[y] || 0);
    if (neto < -0.005) return y;
  }
  return null;
}

/** Serie anual: {aportacion, retiro, saldo5, saldo10}; saldo5 es null sin tasa. */
export function projectSavings(savings, years, rate5, rate10) {
  const r5 = savings?.tasasPropias ? savings.rate5 : rate5;
  const r10 = savings?.tasasPropias ? savings.rate10 : rate10;
  let s5 = 0, s10 = 0;
  return Array.from({length: years}, (_, i) => {
    const aportacion = savings?.aportaciones?.[i + 1] || 0, retiro = savings?.retiros?.[i + 1] || 0;
    // Sin movimientos el saldo es 0 aunque falte la tasa.
    const base5 = s5 + aportacion - retiro, base10 = s10 + aportacion - retiro;
    s5 = base5 === 0 ? 0 : base5 * (1 + Number(r5) / 100);
    s10 = base10 === 0 ? 0 : base10 * (1 + Number(r10) / 100);
    return {aportacion, retiro, saldo5: Number.isFinite(s5) ? s5 : null, saldo10: s10};
  });
}
