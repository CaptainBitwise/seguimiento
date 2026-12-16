// Financial-scenario parameters behind the generated format. Every value was read
// from Nautilus_CPL.mdb (opened read-only) and checked against the PDFs Nautilus
// itself produced: TRASCIENDE H41 P100 PL10.pdf (escenario Alto) and
// CAPITALIZA M29 P10.pdf (tasa de inflación 4.0%).
//
// Trasciende = Necesidad 3 / Producto 7 / Moneda 1.
// Capitaliza = Necesidad 8 / Producto 17 / Moneda 1.

// EscenarioFinancieroPredefinido joined with ProyeccionEscenarioFinancieroPredefinidoTasas
// (idTipoTasa 1 = tasa nominal, 2 = inflación, 3 = real). The combo shows
// EscenarioFinancieroPredefinido.descripcion, so Nautilus lists "Bajo/Medio/Alto"
// and keeps the row flagged seleccionado=1 as the default.
import {normalizeSavings} from './capitaliza-ahorro.js';

export const TRASCIENDE_SCENARIOS = Object.freeze([
  Object.freeze({id: 1, name: 'Bajo', inflation: 0, real: 1, nominal: 1, selected: true}),
  Object.freeze({id: 2, name: 'Medio', inflation: 3.5, real: 1, nominal: 4.535, selected: false}),
  Object.freeze({id: 3, name: 'Alto', inflation: 5, real: 1, nominal: 6.05, selected: false}),
]);

// Consolida = Necesidad 6 / Producto 14 / Moneda 1. Las tres tasas existen por
// escenario (idTipoTasa 1 = nominal, 2 = inflación, 3 = real) y el combo de Nautilus
// imprime `descripcion || "(" || round(valor*100,2) || "%)"`, así que muestra
// "Bajo(1%)", "Medio(5.57%)" y "Alto(6.6%)". Sólo la fila nominal del escenario 1
// trae seleccionado=1 y el combo arranca en el índice 0: Bajo es el default.
// OJO: el producto Proyecta (id 1) es otro catálogo (1 / 4.535 / 6.05).
export const CONSOLIDA_SCENARIOS = Object.freeze([
  Object.freeze({id: 1, name: 'Bajo', inflation: 0, real: 1, nominal: 1, selected: true}),
  Object.freeze({id: 2, name: 'Medio', inflation: 3.5, real: 2, nominal: 5.57, selected: false}),
  Object.freeze({id: 3, name: 'Alto', inflation: 3.5, real: 3, nominal: 6.6, selected: false}),
]);

// Capitaliza hides the Predefinido/Personalizado radios and relabels the combo as
// "Tasa de inflación anual". Its text is `descripcion || "(" || round(valor*100,2) || "%)"`
// over EscenarioFinancieroPredefinido ids 7 and 8, whose descripcion is blank, so
// Nautilus renders "(4.0%)" and "(0.0%)".
export const CAPITALIZA_INFLATIONS = Object.freeze([
  Object.freeze({id: 7, label: '4.0%', inflation: 4, selected: true}),
  Object.freeze({id: 8, label: '0.0%', inflation: 0, selected: false}),
]);

// EsquemaPagos ordered by ProyeccionEsquemaPagos.orden (the same four rows exist for
// Necesidad 3/Producto 7 and for Necesidad 8/Producto 17). llenaComboEsquemaPagos
// moves to index 3 whenever the product has more than two options, so Regular wins.
export const ESQUEMAS_PAGO = Object.freeze([
  Object.freeze({id: 1, name: 'Autofinanciable'}),
  Object.freeze({id: 2, name: 'Pagos limitados'}),
  Object.freeze({id: 3, name: 'Pagos variables'}),
  Object.freeze({id: 4, name: 'Regular'}),
]);

// EstrategiaInversion (Necesidad 8 / Producto 17): TasaHistorica5 and TasaHistorica10
// of the twelve Alternativas listed by the strategy editor, in its display order.
// Refreshed against Nautilus_CPL.mdb, Nautilus 3.1.11.14 liberación 174 (2026-12-03,
// «Rendimientos Capitaliza», tasas de diciembre 2026): rate5 and rate10 changed on all 12 funds.
export const CAPITALIZA_FUNDS = Object.freeze([
  Object.freeze({id: 1, name: 'Vida Activa 2030', rate5: 4.5, rate10: 5.84}),
  Object.freeze({id: 2, name: 'Vida Activa 2035', rate5: 4.8, rate10: 6.23}),
  Object.freeze({id: 3, name: 'Vida Activa 2040', rate5: 4.42, rate10: 6.16}),
  Object.freeze({id: 4, name: 'Vida Activa 2045', rate5: 5.18, rate10: 6.63}),
  Object.freeze({id: 5, name: 'Deuda Corto Plazo', rate5: 7.35, rate10: 6.11}),
  Object.freeze({id: 6, name: 'Deuda Largo Plazo', rate5: 6.63, rate10: 6.31}),
  Object.freeze({id: 7, name: 'UDIS Mediano Plazo', rate5: 7.66, rate10: 7.39}),
  Object.freeze({id: 8, name: 'UDIS Largo Plazo', rate5: 6.21, rate10: 6.94}),
  Object.freeze({id: 9, name: 'Dólares Corto Plazo', rate5: -2.59, rate10: -1.26}),
  Object.freeze({id: 10, name: 'Dólares Largo Plazo', rate5: -0.89, rate10: 0.8}),
  Object.freeze({id: 11, name: 'Bolsa MX', rate5: 9.68, rate10: 5.94}),
  Object.freeze({id: 12, name: 'Bolsa USA', rate5: 6.31, rate10: 9.79}),
]);

// Default strategy: Vida Activa 2040 at 100% and the custom nominal rates the desk
// enters through "Utilizar tasas personalizadas" (same 11% convention the Cotizaciones
// module already enforces in CAPITALIZA_RATES).
export const DEFAULT_DISTRIBUTION = Object.freeze({3: 100});
export const DEFAULT_RATE_5 = 11;
export const DEFAULT_RATE_10 = 11;

const number = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

// Nautilus renders the inflation and interest tags with formato_numero(valor, 2).
export const formatRate = value => number(value, 0).toFixed(2);

// redondearNumero(numero, decimales) as Nautilus applies it right before printing
// |TASA5PONDERADA| / |TASA10PONDERADA| (resource_433371.txt:311): it keeps the first
// `decimales - 1` decimals and rounds the last one with a >= 4 threshold, then QML
// stores the result in a `double`, which drops the trailing zeros. It is not a
// standard round — 5.7553 prints "5.76" and 3.6 prints "3.67" — so it is reproduced
// here verbatim instead of using toFixed.
function redondearNumero(numero, decimales) {
  const text = String(numero);
  const decPos = text.indexOf('.');
  if (decPos === -1) return text;
  const head = text.substring(0, decPos);
  const tail = text.substring(decPos + 1, decPos + decimales);
  const last = parseInt(tail.slice(-1), 10);
  const rounded = Number.isNaN(last) ? '' : String(last >= 4 ? last + 1 : last);
  const kept = text.substring(decPos + 1, decPos + decimales - 1);
  return `${head}.${kept}${rounded}`;
}

// The tag carries `redondearNumero(v, 3)` plus "%": 11 stays "11", 3.63 stays "3.63"
// and a raw 5.7553 becomes "5.76" (the value Nautilus itself prints in M29).
export const formatPonderada = value => {
  const rounded = Number(redondearNumero(number(value, 0), 3));
  return String(Number.isFinite(rounded) ? rounded : 0);
};

function normalizeDistribution(value) {
  if (!value || typeof value !== 'object') return {...DEFAULT_DISTRIBUTION};
  const out = {};
  let total = 0;
  for (const fund of CAPITALIZA_FUNDS) {
    const pct = number(value[fund.id], 0);
    if (pct > 0) {
      out[fund.id] = pct;
      total += pct;
    }
  }
  return total > 0 ? out : {...DEFAULT_DISTRIBUTION};
}

// Sum of the percentages currently assigned to known funds. Nautilus requires the
// distribution to add up to 100 before calculaTasaPortafolio can average it, so this
// counts the raw values instead of falling back to the default distribution.
export function distributionTotal(distribution) {
  if (!distribution || typeof distribution !== 'object') return 0;
  return CAPITALIZA_FUNDS.reduce((sum, fund) => sum + Math.max(0, number(distribution[fund.id], 0)), 0);
}

// calculaTasaPortafolio averages TasaHistorica5/10 over the distribution. With 0% annual
// inflation it takes the path preTasa = ((1 + tasa/100) / (1 + 0)) - 1, i.e. the same
// rate: since the «Fix 09-Nov-2026» (already in 3.1.11.12, still in 3.1.11.14) Nautilus
// no longer divides by 1.04 nor clamps negative rates at zero. The arithmetic is kept so
// the floating-point result matches what Nautilus feeds redondearNumero.
export function weightedRates(distribution, inflation) {
  const dist = normalizeDistribution(distribution);
  let total = 0, sum5 = 0, sum10 = 0;
  const deflate = rate => (number(inflation, 0) === 0 ? ((1 + rate / 100) / (1 + 0) - 1) * 100 : rate);
  for (const fund of CAPITALIZA_FUNDS) {
    const pct = dist[fund.id];
    if (!pct) continue;
    total += pct;
    sum5 += deflate(fund.rate5) * pct;
    sum10 += deflate(fund.rate10) * pct;
  }
  return total > 0 ? {rate5: sum5 / total, rate10: sum10 / total} : {rate5: 0, rate10: 0};
}

export function defaultScenario(product) {
  if (product === 'cap') {
    return {inflationId: 7, esquemaId: 4, customRates: true, rate5: DEFAULT_RATE_5, rate10: DEFAULT_RATE_10, distribution: {...DEFAULT_DISTRIBUTION}};
  }
  const catalog = product === 'con' ? CONSOLIDA_SCENARIOS : TRASCIENDE_SCENARIOS;
  const base = catalog.find(s => s.selected) || catalog[0];
  return {type: 'predefinido', scenarioId: base.id, esquemaId: 4, inflation: base.inflation, nominal: base.nominal, real: base.real};
}

// Escenario con el que abre el portal. Nautilus preselecciona «Bajo»; la agencia
// decidió (2026-12-11) que Trasciende y Consolida abran en «Alto». defaultScenario
// conserva el valor de Nautilus para documentos guardados sin escenario.
export const PORTAL_SCENARIO_ID = 3;
export function initialScenario(product) {
  return product === 'cap' ? defaultScenario('cap')
    : normalizeScenario(product, {type: 'predefinido', scenarioId: PORTAL_SCENARIO_ID});
}

// Fill a stored scenario with the values the panel can rely on. Unknown ids fall back
// to the defaults so a stale document never invents a rate.
export function normalizeScenario(product, value) {
  const source = value && typeof value === 'object' ? value : {};
  const base = defaultScenario(product);
  if (product === 'cap') {
    const inflation = CAPITALIZA_INFLATIONS.find(x => x.id === number(source.inflationId, base.inflationId)) || CAPITALIZA_INFLATIONS[0];
    const savings = normalizeSavings(source.savings);
    return {
      inflationId: inflation.id,
      esquemaId: ESQUEMAS_PAGO.some(x => x.id === number(source.esquemaId, base.esquemaId)) ? number(source.esquemaId, base.esquemaId) : base.esquemaId,
      customRates: source.customRates !== false,
      rate5: number(source.rate5, base.rate5),
      rate10: number(source.rate10, base.rate10),
      distribution: normalizeDistribution(source.distribution),
      // Ahorro adicional: sólo viaja cuando el agente lo configuró.
      ...(savings ? {savings} : {}),
    };
  }
  const type = source.type === 'personalizado' ? 'personalizado' : 'predefinido';
  const catalog = product === 'con' ? CONSOLIDA_SCENARIOS : TRASCIENDE_SCENARIOS;
  const scenario = catalog.find(s => s.id === number(source.scenarioId, base.scenarioId)) || catalog[0];
  return {
    type,
    scenarioId: scenario.id,
    esquemaId: ESQUEMAS_PAGO.some(x => x.id === number(source.esquemaId, base.esquemaId)) ? number(source.esquemaId, base.esquemaId) : base.esquemaId,
    inflation: type === 'predefinido' ? scenario.inflation : number(source.inflation, scenario.inflation),
    nominal: type === 'predefinido' ? scenario.nominal : number(source.nominal, scenario.nominal),
    real: type === 'predefinido' ? scenario.real : number(source.real, scenario.real),
  };
}

// Resolved rates for one document: the predefined scenario for Trasciende, or the
// inflation option plus the strategy rates for Capitaliza.
export function scenarioValues(product, value) {
  const scenario = normalizeScenario(product, value);
  if (product === 'cap') {
    const inflation = CAPITALIZA_INFLATIONS.find(x => x.id === scenario.inflationId) || CAPITALIZA_INFLATIONS[0];
    const computed = weightedRates(scenario.distribution, inflation.inflation);
    return {
      inflation: inflation.inflation,
      rate5: scenario.customRates ? scenario.rate5 : computed.rate5,
      rate10: scenario.customRates ? scenario.rate10 : computed.rate10,
      computedRate5: computed.rate5,
      computedRate10: computed.rate10,
      customRates: scenario.customRates,
      ...(scenario.savings ? {savings: scenario.savings} : {}),
    };
  }
  return {inflation: scenario.inflation, nominal: scenario.nominal, real: scenario.real};
}
