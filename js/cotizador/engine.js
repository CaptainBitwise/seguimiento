// Motor de cotización para Capitaliza (17), Trasciende (7), Consolida (14) y Dotal (10).
//
// Toda cifra sale de los catálogos de Nautilus empaquetados en data.js,
// data-fumador.js y data-consolida.js (v3.1.11.12). No hay valores inventados
// ni supuestos actuariales:
//
//   prima plana              = redondeo_half_up(CuotaBase * SA / 1000)
//   Fallecimiento (cob 5)    = redondeo_half_up(CuotaBase * SA / 1000 + RecargoFijo)
//                              Con suma asegurada alta, Capitaliza y Trasciende restan antes a la cuota
//                              el DescuentoPorVolumen de Nautilus (sólo en esta cobertura).
//   Exención Capitaliza      = redondeo_half_up( CuotaBase(20) *
//                               (AportaciónAnual + CuotaBase(19) * SA / 1000
//                                + Σ CuotaBase(c) * SA(c) / 1000) / 100 )
//                               c = IMA, DIBA, Cobertura Mujer o Doble contratadas:
//                               Nautilus exenta también su prima (cobs 20 a 23,
//                               misma cuota que la 20)
//   Exención Trasciende (8)  = prima plana
//   Fallecimiento Consolida  = prima plana(cob 1) + RecargoFijo + Deducible151
//   Deducible Art.151 (14)   = prima plana(cob 14 "Supervivencia")
//   Dotal                    = prima plana; Fallecimiento/Supervivencia (cob 1) + RecargoFijo
//
// Dimensiones de búsqueda: (IdEdad, IdPlan, IdGenero, IdPlazo) con
// IdHabito=1 (Fumador) o IdHabito=2 (No Fumador) según el perfil, e
// IdRiesgo=1, IdMoneda=1 fijos. Cada hábito usa su propio bucket de cuotas.
// Consolida añade la dimensión IdTipoCobertura (bucket kt1 = Cobertura I,
// kt2 = Cobertura II; gen = CoberturasGenericas para las cobs 3 y 7).
//
// El redondeo se hace con enteros exactos (BigInt) para no depender del
// redondeo binario de los flotantes.
import {SCOPE, CUOTA_SCALE, PRODUCTS, CUOTAS} from './data.js';
import {SCOPE_FUMADOR, CUOTAS_FUMADOR} from './data-fumador.js';
import {PRODUCT_DOT, CUOTAS_DOT, CUOTAS_DOT_FUMADOR, CUOTAS_GENERICAS_DOT} from './data-dotal.js';
import {DESCUENTOS} from './data-descuentos.js';
import {SCOPE_CON, PRODUCTS_CON, CUOTAS_CON, CUOTAS_CON_FUMADOR, CUOTAS_GENERICAS_CON} from './data-consolida.js';

// IdHabito verificado en Nautilus_CPL.mdb: 1 = "Fumador   ", 2 = "No Fumador"
// (tabla Habito y constante js.habito = {FUMADOR:1, NOFUMADOR:2}).
// Cada hábito consulta SUS propias filas de CuotaBase: nunca se reutiliza la
// cuota de un hábito para el otro. Los registros sin 'habito' siguen siendo
// No fumador (habitoId 2 por omisión).
const HABIT_IDS = Object.freeze({no_fumador: 2, fumador: 1});
const HABIT_TABLES = Object.freeze({1: CUOTAS_FUMADOR, 2: CUOTAS});
const HABIT_SCOPES = Object.freeze({1: SCOPE_FUMADOR, 2: SCOPE});

// Consolida (14) publica sus propios buckets por IdTipoCobertura (kt1 / kt2) más
// el bucket genérico de CoberturasGenericas, en lugar del kt único de cap/tra.
function tableFor(pkey, habitoId) {
  if (pkey === 'dot') return habitoId === 1 ? CUOTAS_DOT_FUMADOR : CUOTAS_DOT;
  if (pkey !== 'con') return HABIT_TABLES[habitoId][pkey];
  return habitoId === 1 ? CUOTAS_CON_FUMADOR : CUOTAS_CON;
}

function scopeFor(pkey, habitoId) {
  return pkey === 'con' ? SCOPE_CON : HABIT_SCOPES[habitoId];
}

// Catálogo unificado: cap/tra viven en data.js, con en data-consolida.js.
const CATALOG = Object.freeze({...PRODUCTS, con: PRODUCTS_CON, dot: PRODUCT_DOT});
// Fallecimiento de cada producto: la línea que carga el RecargoFijo.
export const COB_BASICA = Object.freeze({cap: 5, tra: 5, con: 1, dot: 1});

const MILL = 10_000_000n;              // 1000 * CUOTA_SCALE
const EXEN_DIV = 10_000_000_000_000n;  // 10^13
const CACHE = new Map();

function cached(id, build) {
  let value = CACHE.get(id);
  if (value === undefined) {
    value = build();
    CACHE.set(id, value);
  }
  return value;
}

/** IdHabito de Nautilus para un hábito del portal (null si no está verificado). */
export function habitIdOf(habito) {
  return HABIT_IDS[habito ?? 'no_fumador'] ?? null;
}

export function keyOf(cob, edad, plan, genero, plazo) {
  return cob * 1000000 + edad * 10000 + plan * 1000 + (genero - 1) * 100 + plazo;
}

function rateTable(pkey, cob, habitoId, tc = 1) {
  const kind = pkey === 'con'
    ? (cob === 3 || cob === 7 ? 'gen' : (tc === 2 ? 'kt2' : 'kt1'))
    : ((pkey === 'tra' || pkey === 'dot') && (cob === 3 || cob === 7) ? 'gen' : 'kt');
  return cached(`${pkey}:${kind}:${habitoId}`, () => {
    const t = tableFor(pkey, habitoId)[kind];
    const map = new Map();
    for (let i = 0; i < t.keys.length; i++) map.set(t.keys[i], t.vals[i]);
    return map;
  });
}

/** CuotaBase escalada por CUOTA_SCALE, o null si no existe la fila.
 *  habitoId: 2 (No fumador, por omisión) o 1 (Fumador), según la base Nautilus.
 *  tc: IdTipoCobertura de Consolida (1 = Cobertura I, 2 = Cobertura II); sólo
 *  aplica a pkey 'con', el resto de productos no tiene esa dimensión. */
export function cuota(pkey, cob, edad, plan, genero, plazo, habitoId = 2, tc = 1) {
  const value = rateTable(pkey, cob, habitoId, tc).get(keyOf(cob, edad, plan, genero, plazo));
  // Dotal Regulares no publica IMA/DIBA por edad: rige la fila genérica.
  if (pkey === 'dot' && plan === 1) return value ?? CUOTAS_GENERICAS_DOT[cob] ?? null;
  return value ?? (pkey === 'con' ? CUOTAS_GENERICAS_CON[cob] ?? null : null);
}

function ageIndex(pkey) {
  return cached(`${pkey}:edad`, () => {
    const map = new Map();
    for (const [cob, plan, plazo, min, max] of CATALOG[pkey].restriccionEdad) map.set(`${cob}:${plan}:${plazo}`, [min, max]);
    return map;
  });
}

function saIndex(pkey) {
  return cached(`${pkey}:sa`, () => {
    const map = new Map();
    for (const [cob, plan, min, max] of CATALOG[pkey].restriccionSA) map.set(`${cob}:${plan}`, [min, max]);
    return map;
  });
}

function recargoIndex(pkey) {
  return cached(`${pkey}:recargo`, () => {
    const exact = new Map();
    const flexible = new Map();
    let wildcard = null;   // IdPlan=-1 e IdPlazo=-1: aplica a todo (Consolida)
    for (const [plan, plazo, value] of CATALOG[pkey].recargos) {
      if (plazo === -1 && plan === -1) {
        if (wildcard !== null && wildcard !== value) throw new Error('RecargoFijo ambiguo: hay dos filas comodín');
        wildcard = value;
      } else if (plazo === -1) {
        if (flexible.has(plan) && flexible.get(plan) !== value) throw new Error(`RecargoFijo ambiguo para el plan ${plan}`);
        flexible.set(plan, value);
      } else {
        const key = `${plan}:${plazo}`;
        if (exact.has(key) && exact.get(key) !== value) throw new Error(`RecargoFijo ambiguo para el plan ${plan} / plazo ${plazo}`);
        exact.set(key, value);
      }
    }
    return {exact, flexible, wildcard};
  });
}

/** RecargoFijo de Fallecimiento: plazo exacto, luego IdPlazo=-1, luego comodín. */
export function recargoFijo(pkey, plan, plazo) {
  const {exact, flexible, wildcard} = recargoIndex(pkey);
  if (exact.has(`${plan}:${plazo}`)) return exact.get(`${plan}:${plazo}`);
  if (flexible.has(plan)) return flexible.get(plan);
  return wildcard === null ? null : wildcard;
}

/**
 * DescuentoPorVolumen (por millar, escalado como la cuota) que Nautilus resta a la cuota de
 * Fallecimiento según la suma asegurada; 0 si el producto, el plan o la suma no lo tienen.
 */
export function descuentoVolumen(pkey, plan, plazo, edad, genero, habitoId, sa) {
  const tabla = DESCUENTOS[pkey];
  const tramos = tabla?.[`${plan}|${plazo}|${edad}|${genero}|${habitoId}`] ?? tabla?.[`${plan}|${plazo}|-1|-1|-1`];
  let descuento = 0;
  for (let i = 0; i < (tramos?.length ?? 0) && sa >= tramos[i]; i += 2) descuento = tramos[i + 1];
  return descuento;
}

export function rangoEdad(pkey, cob, plan, plazo) {
  return ageIndex(pkey).get(`${cob}:${plan}:${plazo}`) || null;
}

export function rangoSa(pkey, cob, plan) {
  return saIndex(pkey).get(`${cob}:${plan}`) || null;
}

/** Coberturas cuyo rango de suma asegurada gobierna la Protección capturada. */
function saKeys(pkey, cob) {
  return pkey === 'cap' && cob === 8 ? [8, 19, 20] : [cob];
}

function intersectRanges(ranges) {
  const list = ranges.filter(Boolean);
  if (!list.length) return null;
  return [Math.max(...list.map(r => r[0])), Math.min(...list.map(r => r[1]))];
}

function roundHalfUpDiv(num, den) {
  return Number((num + den / 2n) / den);
}

function primaPlana(scaledCuota, sa) {
  return roundHalfUpDiv(BigInt(scaledCuota) * BigInt(sa), MILL);
}

function primaFallecimiento(scaledCuota, sa, recargo) {
  return roundHalfUpDiv(BigInt(scaledCuota) * BigInt(sa) + BigInt(recargo) * MILL, MILL);
}

// exentas: [[cuota escalada, suma asegurada], …] de las coberturas opcionales que
// también quedan exentas de pago.
function primaExencionCapitaliza(scaled20, scaled19, sa, ahorro, exentas = []) {
  const base = exentas.reduce((x, [c, suma]) => x + BigInt(c) * BigInt(suma), BigInt(scaled19) * BigInt(sa));
  const numer = BigInt(scaled20) * (BigInt(ahorro) * MILL + base);
  return roundHalfUpDiv(numer, EXEN_DIV);
}

/**
 * Edad mínima/máxima para contratar: intersección de RestriccionEdad y la
 * existencia de cuota en la cobertura obligatoria (Fallecimiento).
 */
export function ageBounds(pkey, plan, plazo, genero, habitoId = 2) {
  const p = CATALOG[pkey];
  if (!p) return null;
  const base = p.coberturas.find(c => c.seleccionada === 1 && c.habilitada === 0) || p.coberturas[0];
  const range = rangoEdad(pkey, base.id, plan, plazo);
  if (!range) return null;
  let min = null;
  let max = null;
  for (let edad = range[0]; edad <= range[1]; edad++) {
    if (cuota(pkey, base.id, edad, plan, genero, plazo, habitoId) === null) continue;
    if (min === null) min = edad;
    max = edad;
  }
  return min === null ? null : {min, max};
}

/**
 * Cotiza una cartera de coberturas.
 *
 * input: {product, edad, genero, plan, plazo, sa, ahorro, seleccion:[ids]}
 * Devuelve errores bloqueantes y el estado de cada cobertura ofrecida.
 */
export const MIN_SUM_INSURED = Object.freeze({cap: 10000, tra: 400000, con: 400000, dot: 400000});
const SOLO_MUJER = new Set([4, 17]);   // Cobertura Mujer y Doble Cobertura Mujer
const PRODUCT_NAMES = Object.freeze({cap: 'Capitaliza', tra: 'Trasciende', con: 'Consolida', dot: 'Dotal'});

export function quote(input) {
  const errors = [];
  const p = CATALOG[input.product];
  if (!p) {
    return {ok: false, errors: [{field: 'product', message: 'Producto no soportado.'}], coverages: [], rows: [], suma: 0};
  }
  // Hábito del solicitante. Sólo se aceptan los identificadores verificados en
  // Nautilus_CPL.mdb (1 = Fumador, 2 = No Fumador); un valor desconocido no cae
  // en No fumador. Cada hábito cotiza con sus propias cuotas.
  const habito = input.habito ?? 'no_fumador';
  const habitoId = HABIT_IDS[habito];
  if (habitoId === undefined) {
    return {
      ok: false,
      errors: [{field: 'habito', message: 'Hábito no reconocido. Selecciona un hábito válido.'}],
      coverages: [], rows: [], suma: 0, primaSeguro: null, primaAhorro: null,
      totalAnual: null, bounds: null, scope: null,
    };
  }
  const plan = Number(input.plan);
  const plazo = Number(input.plazo);
  const genero = Number(input.genero);
  const edad = Number(input.edad);
  const sa = Number(input.sa);
  const ahorro = input.ahorro === null || input.ahorro === undefined || input.ahorro === '' ? null : Number(input.ahorro);
  const pkey = p.key;
  // IdTipoCobertura sólo existe en Consolida: 1 = Cobertura I, 2 = Cobertura II.
  const tc = pkey === 'con' ? (Number(input.tc) === 2 ? 2 : 1) : 1;

  const planOk = p.planes.some(x => x.id === plan);
  const plazoOk = p.plazos.some(x => x.id === plazo) && (!p.plazosPorPlan?.[plan] || p.plazosPorPlan[plan].includes(plazo));
  const generoOk = genero === 1 || genero === 2;
  if (!planOk) errors.push({field: 'plan', message: 'Selecciona un plan válido.'});
  if (!plazoOk) errors.push({field: 'plazo', message: 'Selecciona un plazo válido.'});
  if (!generoOk) errors.push({field: 'genero', message: 'Selecciona el sexo del solicitante.'});

  const dimsOk = planOk && plazoOk && generoOk;
  let bounds = null;
  if (dimsOk) {
    bounds = ageBounds(pkey, plan, plazo, genero, habitoId);
    if (input.edad === '' || input.edad == null || !Number.isSafeInteger(edad)) errors.push({field: 'edad', message: 'Captura la edad del solicitante.'});
    else if (bounds && (edad < bounds.min || edad > bounds.max)) {
      errors.push({field: 'edad', message: `La edad debe estar entre ${bounds.min} y ${bounds.max} años para este plan.`});
    }
  }
  const saOk = Number.isSafeInteger(sa) && sa > 0;
  if (!saOk) errors.push({field: 'sa', message: 'Captura la Protección (suma asegurada).'});
  else if (sa < MIN_SUM_INSURED[pkey]) errors.push({field: 'sa', message: `La suma asegurada mínima para ${PRODUCT_NAMES[pkey] ?? pkey} es ${MIN_SUM_INSURED[pkey].toLocaleString('es-MX')} MXN.`});
  const ahorroOk = pkey !== 'cap' || (Number.isSafeInteger(ahorro) && ahorro >= 0);
  if (!ahorroOk) errors.push({field: 'ahorro', message: 'Captura la prima anual de ahorro en pesos enteros (0 si no habrá ahorro).'});

  // Sin selección explícita se usan las marcadas por el catálogo (Seleccionada=1).
  const explicit = Array.isArray(input.seleccion);
  const chosen = new Set(explicit ? input.seleccion.map(Number) : []);
  const coverages = [];
  const usedRanges = [];

  for (const meta of p.coberturas) {
    const obligatoria = meta.seleccionada === 1 && meta.habilitada === 0;
    const seleccionada = obligatoria || (explicit ? chosen.has(meta.id) : meta.seleccionada === 1);
    const row = {id: meta.id, nombre: meta.nombre, orden: meta.orden, obligatoria, seleccionada,
      disponible: true, motivo: '', sa: null, prima: null, sinSa: meta.id === 8};

    if (dimsOk && bounds) {
      const range = rangoEdad(pkey, meta.id, plan, plazo);
      // Nautilus las oculta para hombres; Capitaliza publica ahí una cuota de 0.
      if (genero === 1 && SOLO_MUJER.has(meta.id)) {
        row.disponible = false; row.motivo = 'Sólo disponible para mujeres.';
      } else if (!range) {
        row.disponible = false; row.motivo = 'Sin restricción de edad publicada.';
      } else if (edad < range[0] || edad > range[1]) {
        row.disponible = false; row.motivo = `Edad fuera del rango ${range[0]}–${range[1]}.`;
      } else if (cuotaFor(pkey, meta.id, edad, plan, genero, plazo, habitoId, tc) === null) {
        row.disponible = false; row.motivo = 'Sin cuota para estos datos.';
      }
    } else {
      row.disponible = false; row.motivo = 'Completa los datos generales.';
    }

    const saRange = intersectRanges(saKeys(pkey, meta.id).map(id => rangoSa(pkey, id, plan)));
    if (saRange && saRange[0] === saRange[1]) row.sa = saRange[0];   // suma fija (Cobertura / Doble Mujer)
    // Solo los rangos no fijos restringen la Protección capturada.
    if (row.seleccionada && row.disponible && saRange && saRange[0] !== saRange[1]) usedRanges.push({meta, saRange});

    if (row.seleccionada && row.disponible && saOk) {
      if (pkey === 'cap' && meta.id === 8 && !ahorroOk) {
        row.motivo = 'Falta la Aportación Anual del Ahorro.';
      } else {
        const priced = priceCoverage(pkey, meta.id, {edad, plan, genero, plazo, sa: row.sa ?? sa, ahorro, habitoId, tc});
        if (priced === null) {
          row.disponible = false;
          row.motivo = 'Sin cuota para estos datos.';
        } else {
          row.sa = row.sa ?? sa;
          row.prima = priced;
        }
      }
    }
    coverages.push(row);
  }

  if (pkey === 'cap') exentarOpcionales(coverages, {edad, plan, genero, plazo, sa, ahorro, habitoId});

  if (saOk && sa >= MIN_SUM_INSURED[pkey]) {
    for (const {meta, saRange} of usedRanges) {
      if (sa < saRange[0] || sa > saRange[1]) {
        errors.push({field: 'sa', message: `La Protección debe estar entre ${saRange[0].toLocaleString('es-MX')} y ${saRange[1].toLocaleString('es-MX')} para «${meta.nombre}».`});
      }
    }
  }

  const rows = coverages.filter(c => c.seleccionada && c.disponible && c.prima !== null);
  const primaSeguro = rows.reduce((total, row) => total + row.prima, 0);
  const primaAhorro = pkey === 'cap' ? (ahorroOk ? ahorro : null) : 0;
  const ok = errors.length === 0 && rows.length > 0;
  return {
    ok,
    errors,
    bounds,
    coverages,
    rows,
    suma: primaSeguro,
    primaSeguro,
    primaAhorro,
    totalAnual: ok ? primaSeguro + primaAhorro : null,
    scope: scopeFor(pkey, habitoId),
  };
}

function cuotaFor(pkey, cob, edad, plan, genero, plazo, habitoId, tc = 1) {
  if (pkey === 'cap' && cob === 8) {
    const a = cuota(pkey, 19, edad, plan, genero, plazo, habitoId);
    const b = cuota(pkey, 20, edad, plan, genero, plazo, habitoId);
    return a === null || b === null ? null : a;
  }
  return cuota(pkey, cob, edad, plan, genero, plazo, habitoId, tc);
}

// Capitaliza: con IMA, DIBA o una cobertura de mujer contratada, la Exención cubre
// también su prima y cambia de nombre (DescripcionCompleta, 0x41fc23).
function exentarOpcionales(coverages, {edad, plan, genero, plazo, sa, ahorro, habitoId}) {
  const exencion = coverages.find(c => c.id === 8);
  if (!exencion || exencion.prima === null) return;
  const opcionales = coverages.filter(c => [7, 3, 4, 17].includes(c.id) && c.prima !== null);
  if (!opcionales.length) return;
  const rate = cob => cuota('cap', cob, edad, plan, genero, plazo, habitoId);
  exencion.prima = primaExencionCapitaliza(rate(20), rate(19), sa, ahorro, opcionales.map(c => [rate(c.id), c.sa]));
  const incluye = ids => opcionales.some(c => ids.includes(c.id));
  exencion.nombre = exencion.nombre.replace(' y Fallecimiento',
    `${incluye([7, 3]) ? ', Indemnización por Muerte Accidental' : ''}${incluye([4, 17]) ? ', Cobertura Mujer' : ''} y Fallecimiento`);
}

function priceCoverage(pkey, cob, dims) {
  const {edad, plan, genero, plazo, sa, ahorro, habitoId, tc = 1} = dims;
  if (pkey === 'cap' && cob === 8) {
    const c19 = cuota(pkey, 19, edad, plan, genero, plazo, habitoId);
    const c20 = cuota(pkey, 20, edad, plan, genero, plazo, habitoId);
    if (c19 === null || c20 === null || ahorro === null) return null;
    return primaExencionCapitaliza(c20, c19, sa, ahorro);
  }
  if (pkey === 'con') return priceConsolida(cob, {edad, plan, genero, plazo, sa, habitoId, tc});
  const c = cuota(pkey, cob, edad, plan, genero, plazo, habitoId);
  if (c === null) return null;
  if (cob === COB_BASICA[pkey]) {
    const recargo = recargoFijo(pkey, plan, plazo);
    if (recargo === null) return null;
    return primaFallecimiento(c - descuentoVolumen(pkey, plan, plazo, edad, genero, habitoId, sa), sa, recargo);
  }
  return primaPlana(c, sa);
}

/**
 * Precios de Consolida verificados contra tres cotizaciones reales de Nautilus
 * v3.1.11.12 (400k Cob I, 700k Cob I, 700k Cob II):
 *
 *   prima plana            = redondeo_half_up(CuotaBase * SA / 1000)
 *   Fallecimiento (cob 1)  = prima plana(cob 1) + RecargoFijo + Deducible151
 *   Deducible Art.151      = prima plana(cob 14 "Supervivencia", misma SA)
 *
 * La cobertura 14 no se cobra aparte: su cuota es justamente el componente de
 * ahorro deducible que se suma dentro de la línea de Fallecimiento.
 */
function priceConsolida(cob, {edad, plan, genero, plazo, sa, habitoId, tc}) {
  if (cob === 14) return null;
  const c = cuota('con', cob, edad, plan, genero, plazo, habitoId, tc);
  if (c === null) return null;
  const base = primaPlana(c, sa);
  if (cob !== 1) return base;
  const recargo = recargoFijo('con', plan, plazo);
  const deducible = cuota('con', 14, edad, plan, genero, plazo, habitoId, tc);
  if (recargo === null || deducible === null) return null;
  return base + recargo + primaPlana(deducible, sa);
}

const money = new Intl.NumberFormat('es-MX', {maximumFractionDigits: 0});
export function formatMoney(value) {
  return `$${money.format(value)}`;
}
