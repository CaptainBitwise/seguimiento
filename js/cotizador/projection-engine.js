// Genera en el portal las columnas de la proyección cuyas cifras se pueden
// reproducir desde la cotización y el escenario, con la misma regla que usa
// Nautilus. Nada se ajusta ni se inventa: cada fórmula está verificada fila a
// fila contra los .xlsx que el propio Nautilus exportó
// (proyecciones/trasciende.xlsx y proyecciones/capitaliza.xlsx) y contra los
// PDFs de referencia (CAPITALIZA M29/M47/SANDRA/IVAN, TRASCIENDE H41/M37).
//
// Las columnas actuarias de Trasciende (Valor en Efectivo Proyectado y %
// recuperación sobre prima básica) se calculan con la tabla de factores que se
// extrajo del propio Nautilus. Si la serie exacta de (edad, género, término)
// no existe o se alcanza la frontera de cancelación de una cobertura, esas
// columnas se omiten: nunca se inventa un monto.
//
// Reglas verificadas (verify4.py: 6/6 fixtures, error 0 en todas las columnas):
//   Trasciende · prima n        = round(primaBase × infl^(n−1))   sólo hasta el plazo de pago
//   Trasciende · protección     = round(SA × infl^(n−1))
//   Trasciende · prima acum.    = round(primaBase × (infl^min(n,pago) − 1)/(infl − 1))
//   Trasciende · básica acum.   = round(fallecimiento × (infl^min(n,pago) − 1)/(infl − 1))
//   Trasciende · VEP            = round(factor(n) × SA × infl^(n−1) / 1000), con los
//                                 factores extraídos de Nautilus (trasciende-vg-factors.js)
//   Trasciende · % recuperación = round(100 × VEP / Σ(fallecimiento, infl, min(n,pago)))
//   Capitaliza · saldo total D  = D ← g·(D + ahorro × infl^(n−1) × factor(n))  sólo hasta el pago
//                                  g = (1 + tasa10) × 0.999^12
//                                  factor(1) = 0.95 + 0.6f · factor(2) = 1 − P2(f) · factor(n≥3) = 0.98
//   Capitaliza · premio lealtad = rhu(ahorro × f × g^n)           f = banda del plazo de pago
//   Capitaliza · aportación     = rhu(T × infl^(n−1))             sólo hasta el pago; T = totalAnual
//   Capitaliza · aport. acum.   = rhu(T × (infl^min(n,pago) − 1)/(infl − 1))
//   Capitaliza · suma asegurada = rhu(SA × infl^min(n−1, 65−edad))  se congela a los 65
//   Capitaliza · protección     = rhu(SA + D)                     suma en doble precisión
//   Capitaliza · deducible      = rhu(ahorro × infl^(n−1))        sólo hasta el pago; después,
//                                  la aportación adicional hasta 5 UMA (Nautilus 3.1.11.14)
//   Saldo Disp. = D − lealtad antes del pago, D a partir de él (modo disp)
//
// Todo se calcula a doble precisión y se redondea UNA vez al imprimir
// (redondearNumero de Nautilus, half-away-from-zero): sumar importes ya
// redondeados deja ±1 de diferencia.
import {PRODUCTS} from './data.js';
import {PRODUCTS_CON, CUOTA_SCALE_CON} from './data-consolida.js';
import {cuota, habitIdOf, recargoFijo} from './engine.js';
import {consolidaReserves, consolidaDeductibles, consolidaContributions} from './consolida-reserves.js';
import {esProfesional, proyeccionProfesional, aniosProfesional, pagosProfesional} from './profesional.js';
import {pagosTrm} from './trasciende-menores.js';
import {FACTORES_VEP_TRM, PRODUCT_TRM} from './data-trasciende-menores.js';
import {normalizeSavings, projectSavings, TOPE_ART151} from './capitaliza-ahorro.js';
import {PRODUCT_DOT} from './data-dotal.js';
import FACTORES_VEP_DOTAL from './dotal-vg-factors.js';
import FACTORES_VEP from './trasciende-vg-factors.js';
import FACTORES_VEP_FUMADOR from './trasciende-vg-factors-fumador.js';

// Catálogo unificado: cap/tra viven en data.js, con en data-consolida.js
// (mismo criterio que CATALOG de engine.js).
const CATALOG = Object.freeze({...PRODUCTS, con: PRODUCTS_CON, dot: PRODUCT_DOT});

// Etiquetas exactas de PROJECTION_COLUMNS. El resto de la UI las empareja por
// etiqueta, así que no se pueden acortar ni traducir. La forma sin «2/», «3/»
// es la que Nautilus imprime en el PDF y exporta al .xlsx (los marcadores del
// catálogo son del 2.º/3.er objetivo de ahorro).
export const NATIVE_LABELS = Object.freeze({
  tra: Object.freeze(['Año', 'Edad', 'Prima Anual', 'Protección Contratada', 'Prima Anual Acumulada', 'Prima Básica Acumulada', 'Valor en Efectivo Proyectado', '% Recuperación sobre Prima Básica']),
  trm: Object.freeze(['Año', 'Edad', 'Prima Anual', 'Protección Contratada', 'Prima Anual Acumulada', 'Prima Básica Acumulada', 'Valor en Efectivo Proyectado', '% Recuperación sobre Prima Básica']),
  cap: Object.freeze([
    'Año',
    'Aportación Anual',
    'Aportación Anual Acumulada',
    'Prem. de Leal. del Obj. de Ahorro/ Tasa Histórica de 10 años',
    'Saldo Total/Tasa Histórica de 10 años',
    'Saldo Disp. Obj. de Ahorro/ Tasa Histórica de 10 años',
    'Suma Asegurada',
    'Protec. Tot./ Tasa Histórica de 10 años',
    'Monto deducible al Art. 151',
    // Resto de columnas de Nautilus para un objetivo de ahorro. Van al final para
    // que los formatos y combinaciones guardados conserven sus identificadores.
    'Edad',
    'Aportación  Objetivo de Ahorro',
    'Aportación de Protección',
    'Proyec. del Obj. de Ahorro/Tasa Histórica de 10 años',
    '% de Recup. Obj. de Ahorro/ Tasa Histórica de 10 años',
    'Vto. del Obj. de Ahorro/ Tasa Histórica de 10 años',
    'Prem. de Leal. del Obj. de Ahorro/ Tasa Histórica de 5 años',
    'Proyec. del Obj. de Ahorro/Tasa Histórica de 5 años',
    'Saldo Disp. Obj. de Ahorro/ Tasa Histórica de 5 años',
    '% de Recup. Obj. de Ahorro/ Tasa Histórica de 5 años',
    'Vto. del Obj. de Ahorro/ Tasa Histórica de 5 años',
    'Protec. Tot./ Tasa Histórica de 5 años',
    'Aportaciones adicionales',
    'Retiros parciales',
    'Proyección de Aportaciones Adicionales/ Tasa Histórica de 5 años',
    'Proyección de Aportaciones Adicionales/ Tasa Histórica de 10 años',
    'Aportación Total',
    'Aportación Total Acumulada',
    'Saldo Total/Tasa Histórica de 5 años',
    'Saldo Tot. Disp. / Tasa Histórica de 5 años',
    'Saldo Tot. Disp. / Tasa Histórica de 10 años',
    '% de Recup. Total/ Tasa Histórica de 5 años',
    '% de Recup. Total/ Tasa Histórica de 10 años',
  ]),
  dot: Object.freeze(['Año', 'Edad', 'Prima Anual', 'Prima Anual Acumulada', 'Protección Contratada', 'Valor en Efectivo Proyectado', '% Recuperación sobre Prima Total', 'Prima Básica Acumulada', '% Recuperación sobre Prima Básica', 'Valor en Efectivo', 'Protección Total']),
  // Consolida (IdNecesidad 6 / IdProducto 14). Las etiquetas son literales de
  // ColumnaProducto.Descripcion (incluye el doble espacio de «Prima Total  Acumulada»).
  con: Object.freeze([
    'Año',
    'Edad',
    'Prima Anual',
    'Prima Total  Acumulada',
    'Monto Deducible al Art. 151 (PPR)',
    'Monto Deducible al Art. 185',
    'Protección Total Garantizada',
    'Protección Total Proyectada',
    'Recuperación Garantizada',
    'Ahorro Adicional',
    'Recuperación Proyectada',
    'Ahorro Adicional Proyectado',
  ]),
});

/**
 * Años de pago de la prima. Los planes son VPL n (Planes.Valor en la base de
 * Nautilus: 5, 10, 15, 20, 65, 1); «A edad 65» se paga hasta esa edad
 * alcanzada y el resto son años exactos.
 */
export function plazoPago(product, plan, edad, plazo) {
  if (esProfesional(product)) return pagosProfesional(product, plan, plazo);
  if (product === 'trm') return pagosTrm(plan);
  const meta = CATALOG[product]?.planes?.find(p => p.id === Number(plan));
  if (!meta) return null;
  // Dotal «Regulares» se paga durante todo el plazo contratado.
  if (product === 'dot' && meta.id === 1) return plazoDotal(plazo);
  // Consolida sólo cotiza «Regulares» (se paga hasta la edad del plazo, 65) y
  // «VPL n» (n años exactos): KTPT3BT sólo trae los planes 1, 3, 4, 5 y 6.
  if (product === 'con') {
    const vpl = /^VPL (\d+)$/.exec(meta.label);
    if (vpl) return Number(vpl[1]);
    if (meta.label !== 'Regulares') return null;
    const limite = 65 - Number(edad);
    return Number.isFinite(limite) ? Math.max(0, limite) : null;
  }
  const hasta = /^A edad (\d+)$/.exec(meta.label);
  if (hasta) return Math.max(0, Number(hasta[1]) - Number(edad));
  const anios = /^(\d+) años?$/.exec(meta.label);
  return anios ? Number(anios[1]) : null;
}

function plazoDotal(plazo) {
  const meta = PRODUCT_DOT.plazos.find(p => p.id === Number(plazo));
  return meta ? Number.parseInt(meta.label, 10) : null;
}

/**
 * Filas de la proyección que Nautilus imprime para esta cotización. El
 * horizonte lo fija el plazo («A edad 100 años» → 100 − edad; «Temporal» →
 * los años de pago del plan, la misma regla que usa el JS embebido de Nautilus
 * en maxAnioContratacion: vValores.plazoPago, no 65 − edad) y, si el plazo no
 * lo dice, el plan («A edad 65» → 65; el resto → 100).
 * Verificado contra los PDFs de referencia: M29 (Temporal, plan «A edad 65»)
 * → 36, H73 P10 Temporal → 10, H46 P15 Temporal → 15, M47 → 18,
 * IVAN/MERLIN/SANDRA (A edad 100 años) → 50/63/75, TRASCIENDE H41 → 59 y
 * M37 → 63.
 */
export function aniosProyeccion(product, plan, edad, plazo) {
  if (product === 'dot') return plazoDotal(plazo);
  // Profesional proyecta el plazo del ahorro (año 1 a la entrega al menor).
  if (esProfesional(product)) return aniosProfesional(product, plazo);
  // Trasciende Menores: plazo «A edad 100» sobre la edad del menor.
  if (product === 'trm') {
    const n = 100 - Number(edad);
    return PRODUCT_TRM.planes.some(p => p.id === Number(plan)) && Number.isSafeInteger(n) ? Math.min(200, Math.max(1, n)) : null;
  }
  const prod = CATALOG[product];
  const meta = prod?.planes?.find(p => p.id === Number(plan));
  const plazoMeta = prod?.plazos?.find(p => p.id === Number(plazo));
  let limite = null;
  if (plazoMeta) {
    const hasta = /^A edad (\d+) años?$/.exec(plazoMeta.label) || /^(\d+) años?$/.exec(plazoMeta.label);
    if (hasta) limite = Number(hasta[1]);
    // Temporal no se detiene en 65 − edad: Nautilus proyecta los años de pago
    // del plan (H73/P10 → 10 filas a los 73; H46/P15 → 15 a los 46; M29 con
    // plan «A edad 65» → 65 − 29 = 36, que es el propio plazo de pago).
    else if (plazoMeta.label === 'Temporal') {
      const pago = plazoPago(product, plan, edad);
      if (pago === null) return null;
      return Math.min(200, Math.max(1, pago));
    }
    // Consolida publica el plazo como «Edad 65»: el horizonte termina ahí
    // (los cuatro PDFs de referencia traen 65 − edad filas, p. ej. 38 a los 27).
    else { const edadLimite = /^edad\s+(\d+)$/i.exec(plazoMeta.label); if (edadLimite) limite = Number(edadLimite[1]); }
  }
  if (limite === null && meta) {
    const hasta = /^A edad (\d+)$/.exec(meta.label);
    limite = hasta ? Number(hasta[1]) : 100;
  }
  if (limite === null) return null;
  const n = limite - Number(edad);
  return Number.isFinite(n) ? Math.min(200, Math.max(1, n)) : null;
}

/**
 * Restricción del estudio para el configurador web. «A edad 100» produce
 * (100 - edad) anualidades, NO cien filas. Puede reducirse la vista, nunca
 * ampliar su vigencia más allá del plazo de Nautilus.
 * Se mantiene separada de generateNative para no cambiar fórmulas actuariales.
 */
export function validarFilasProyeccion(product, plan, edad, plazo, requested) {
  const max=aniosProyeccion(product,plan,edad,plazo);
  if (!Number.isSafeInteger(max) || max < 1) throw new Error('Selecciona un plan y plazo válidos para calcular el horizonte de Nautilus.');
  const years=Number(requested);
  if (!Number.isSafeInteger(years) || years < 1 || years > max)
    throw new Error(`El plazo seleccionado admite de 1 a ${max} anualidades. Para «A edad 100», no son 100 filas; se descuentan los años cumplidos del solicitante.`);
  return years;
}

// Suma de una progresión geométrica de `base` en `pasos` periodos, redondeada
// al final. Con inflación 0 la suma es simplemente base × pasos.
function acumulado(base, infl, pasos) {
  if (pasos <= 0) return 0;
  if (Math.abs(infl) < Number.EPSILON) return Math.round(base * pasos);
  return Math.round(base * ((1 + infl) ** pasos - 1) / infl);
}

// redondearNumero(numero, decimales) de Nautilus al imprimir una cifra:
// half-away-from-zero sobre la doble precisión en que se calcula.
function rhu(x) {
  return x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5);
}

// PremioLealtadFactores.json: el factor f del Premio de Lealtad sale de la
// banda del plazo de pago (10-14 → 0.5, 15-19 → 0.75, 20 o más → 1.0). Por
// debajo de 10 Nautilus no tiene fila y se toma 0.5.
function factorLealtad(pago) {
  if (pago >= 20) return 1;
  if (pago >= 15) return 0.75;
  return 0.5;
}

// Comisiones.json (IdPlan × Anio): la comisión que retiene el segundo año cae
// con la misma banda (1 − Porcentaje → 0.10 / 0.14 / 0.20) y a partir del
// tercero rige 0.98.
const COMISION_SEGUNDO = Object.freeze({0.5: 0.10, 0.75: 0.14, 1: 0.20});

function factorInyeccion(anio, f) {
  if (anio === 1) return 0.95 + 0.6 * f;
  if (anio === 2) return 1 - COMISION_SEGUNDO[f];
  return 0.98;
}

// Suma de la progresión geométrica con la inflación ya resuelta como factor
// (1.04 = 4%): base × (infl^pasos − 1)/(infl − 1), sin redondear por paso.
function geom(base, infl, pasos) {
  if (pasos <= 0) return 0;
  const d = infl - 1;
  return Math.abs(d) < Number.EPSILON ? base * pasos : base * ((infl ** pasos - 1) / d);
}

// Celda sin cifra verificada: nunca se inventa un importe, se deja el guion y
// la UI lo marca «Pendiente de validación».
const SIN_CIFRA = '—';

function fila(product, values) {
  return Object.fromEntries(NATIVE_LABELS[product].map((label, i) => [`c${i}`, String(values[label])]));
}

// Etiquetas actuarias de Trasciende: se emiten sólo con serie exacta.
const VEP_LABELS = Object.freeze(['Valor en Efectivo Proyectado', '% Recuperación sobre Prima Básica']);

// Frontera de cancelación de coberturas (projection-reference.mjs): si la
// proyección la alcanza, Nautilus corta la cobertura y la regla
// inclusiva/exclusiva no está inferida; se omiten las columnas actuarias en
// lugar de inventar montos.
const VEP_EXPIRACION = Object.freeze({2: 60, 8: 60, 7: 70, 3: 70, 4: 65, 17: 65, 18: 99, 5: 100});

// Serie de factores VEP exacta para esta cotización (alcance MXN / riesgo
// estándar / el hábito de la cotización), o null si no la hay: edad, género,
// término de pago, hábito, frontera de cancelación y horizonte deben coincidir
// con la tabla extraída. Cada hábito tiene su propio archivo de factores.
function serieVep(edad, genero, plan, pago, coberturas, anios, habito = 'no_fumador') {
  if (!Number.isSafeInteger(edad) || ![1, 2].includes(genero)) return null;
  if ((coberturas || []).some(c => VEP_EXPIRACION[c.id] && edad + pago - 1 >= VEP_EXPIRACION[c.id])) return null;
  const habitoId = habito === 'fumador' ? 1 : habito === 'no_fumador' || habito == null ? 2 : 0;
  if (!habitoId) return null;
  const termino = plan === 7 ? 65 : pago;   // «A edad 65» consulta el término 65
  const serie = (habitoId === 1 ? FACTORES_VEP_FUMADOR : FACTORES_VEP)[`${edad}_${genero}_1_${termino}_${habitoId}_1`];
  if (!serie || serie[0] !== 1 || serie[1] !== 100 - edad) return null;
  const factores = serie[2];
  if (factores.length < anios || factores.slice(0, anios).some(v => !Number.isFinite(v))) return null;
  return factores;
}

// Objetivo de ahorro de Capitaliza a una tasa: saldo y premio de lealtad por año,
// en doble precisión (NaN si no hay tasa).
function objetivoCapitaliza(ahorro, inflacion, pago, n, f, tasa) {
  const g = (1 + tasa / 100) * 0.999 ** 12;        // factor con el que Nautilus infla el saldo
  let saldo = 0;
  return Array.from({length: n}, (_, i) => {
    const anio = i + 1;
    saldo = anio <= pago ? g * (saldo + ahorro * inflacion ** i * factorInyeccion(anio, f)) : g * saldo;
    return {saldo, lealtad: ahorro * f * g ** anio};
  });
}

/**
 * Proyección nativa para la cotización actual.
 *
 * @param snapshot {input, result} la cotización del portal
 * @param inflation inflación anual en porcentaje (5 = escenario Alto de Trasciende)
 * @param years     número de filas de la proyección
 * @param rate10    tasa histórica de 10 años del escenario (sólo Capitaliza)
 * @param extras    {rate5, savings} sólo Capitaliza: tasa de 5 años y ahorro adicional.
 *                  Sin rate5 las columnas de 5 años quedan en «—».
 * @returns {{columns: {id: string, label: string}[], rows: Record<string, string>[]}}
 */
export function generateNative(snapshot, inflation, years, rate10, extras = {}) {
  const input = snapshot?.input, result = snapshot?.result;
  const product = input?.product;
  // Hábito: sólo los identificadores verificados en Nautilus (1 = Fumador,
  // 2 = No Fumador). Un valor desconocido no se cotiza ni se proyecta.
  const habito = input?.habito ?? 'no_fumador';
  if (habito !== 'no_fumador' && habito !== 'fumador') throw new Error('Hábito no reconocido. Selecciona un hábito válido.');
  if (product !== 'tra' && product !== 'trm' && product !== 'cap' && product !== 'con' && product !== 'dot' && !esProfesional(product)) throw new Error('Genera la proyección desde una cotización de Dotal, Profesional, Capitaliza, Trasciende o Consolida.');
  if (!result?.ok) throw new Error('Completa una cotización válida antes de generar la proyección.');
  const n = Number(years);
  if (!Number.isSafeInteger(n) || n < 1 || n > 200) throw new Error('La proyección debe tener entre 1 y 200 filas.');
  // Profesional y Abuelos: motor propio (profesional.js), filas = plazo del ahorro.
  if (esProfesional(product)) {
    const t = proyeccionProfesional(input, inflation);
    if (n > t.rows.length) throw new Error('La proyección excede el plazo del ahorro.');
    return {columns: t.columns, rows: t.rows.slice(0, n)};
  }
  const edad = Number(input.edad), sa = Number(input.sa), infl = Number(inflation) / 100;
  if (!Number.isSafeInteger(edad)) throw new Error('Captura la edad del solicitante antes de generar la proyección.');
  if (!Number.isSafeInteger(sa) || sa <= 0) throw new Error('Captura la Protección antes de generar la proyección.');

  const columns = NATIVE_LABELS[product].map((label, i) => ({id: `c${i}`, label}));
  const rows = [];

  // ── Dotal ────────────────────────────────────────────────────────────────
  // ProyeccionDotal (0x506260). Cada cobertura se paga hasta el menor de plazo de
  // pago y años a su edad de cancelación; los importes crecen con la inflación.
  if (product === 'dot') {
    const plazo = plazoDotal(input.plazo), pago = plazoPago('dot', input.plan, edad, input.plazo);
    if (!plazo || !pago || n > plazo) throw new Error('Selecciona un plan y plazo válidos de Dotal.');
    const factores = FACTORES_VEP_DOTAL[`${edad}_${Number(input.genero)}_${habitIdOf(habito)}_${plazo}_${pago}`];
    if (!factores) throw new Error('No hay valores en efectivo de Nautilus para esta edad y plazo.');
    const primas = result.rows.map(r => ({prima: r.prima, basica: r.id === 1,
      hasta: r.id === 1 ? pago : Math.min(pago, (PRODUCT_DOT.edadesCancelacion[r.id] ?? 100) - edad)}));
    // La Protección Adicional por Fallecimiento (9) también se entrega al fallecer.
    const adicional = result.rows.find(r => r.id === 9)?.sa ?? 0;
    let total = 0, basica = 0;                       // doble precisión, sin redondeo por paso
    for (let i = 0; i < n; i++) {
      const anio = i + 1, growth = (1 + infl) ** i;
      const vigentes = primas.filter(p => anio <= p.hasta);
      const suma = list => list.reduce((x, p) => x + p.prima * growth, 0);
      const prima = suma(vigentes);
      total += prima; basica += suma(vigentes.filter(p => p.basica));
      const vep = factores[i] * sa * growth / 1000;
      rows.push(fila('dot', {
        'Año': anio, 'Edad': edad + i,
        'Prima Anual': rhu(prima), 'Prima Anual Acumulada': rhu(total), 'Prima Básica Acumulada': rhu(basica),
        'Protección Contratada': rhu(sa * growth), 'Protección Total': rhu((sa + adicional) * growth),
        'Valor en Efectivo': rhu(factores[i] * sa / 1000), 'Valor en Efectivo Proyectado': rhu(vep),
        '% Recuperación sobre Prima Total': rhu(100 * vep / rhu(total)),
        '% Recuperación sobre Prima Básica': rhu(100 * vep / rhu(basica)),
      }));
    }
    return {columns, rows};
  }

  // ── Trasciende Menores ──────────────────────────────────────────────────
  // Mismas columnas y reglas que Trasciende. Fallecimiento se paga durante el plazo de
  // pago; la Muerte Accidental del Contratante además se cancela cuando el contratante
  // cumple 99 (CoberturasEdadCancelacion). VEP con los factores de la necesidad 7.
  if (product === 'trm') {
    const pago = pagosTrm(input.plan);
    if (!pago) throw new Error('No se reconoce el plazo de pago de esta cotización.');
    const fall = result.rows?.find(r => r.id === 5);
    if (!fall || !Number.isSafeInteger(fall.prima)) throw new Error('No está disponible la prima de la protección por fallecimiento.');
    const contratante = Number(input.contratante);
    const cancelaMac = PRODUCT_TRM.edadesCancelacion['18'] ?? 99;
    const primas = result.rows.map(r => ({prima: r.prima,
      hasta: r.id === 18 && Number.isSafeInteger(contratante) ? Math.min(pago, cancelaMac - contratante) : pago}));
    const factores = FACTORES_VEP_TRM[`${edad}_${Number(input.genero)}_${pago}_${habitIdOf(habito)}`] ?? null;
    const labels = factores ? NATIVE_LABELS.trm : NATIVE_LABELS.trm.filter(l => !VEP_LABELS.includes(l));
    // Acumulados año por año, como Nautilus (Alto, año 2: 20,850 + 21,892.5 = 42,742.5 → 42,743;
    // la suma geométrica cerrada da 42,742.4999… y redondearía hacia abajo).
    let acumulada = 0, pagado = 0;
    for (let i = 0; i < n; i++) {
      const anio = i + 1, growth = (1 + infl) ** i;
      const prima = primas.filter(p => anio <= p.hasta).reduce((t, p) => t + p.prima * growth, 0);
      acumulada += prima;
      if (anio <= pago) pagado += fall.prima * growth;
      const valores = {'Año': anio, 'Edad': edad + i, 'Prima Anual': rhu(prima), 'Protección Contratada': rhu(sa * growth),
        'Prima Anual Acumulada': rhu(acumulada), 'Prima Básica Acumulada': rhu(pagado)};
      if (factores) {
        const vep = rhu(factores[i] * sa * growth / 1000);
        valores['Valor en Efectivo Proyectado'] = vep;
        valores['% Recuperación sobre Prima Básica'] = pagado > 0 ? rhu(100 * vep / pagado) : 0;
      }
      rows.push(Object.fromEntries(labels.map((label, j) => [`c${j}`, String(valores[label])])));
    }
    return {columns: labels.map((label, i) => ({id: `c${i}`, label})), rows};
  }

  if (product === 'tra') {
    const pago = plazoPago('tra', input.plan, edad);
    if (pago === null) throw new Error('No se reconoce el plazo de pago de esta cotización.');
    const primaBase = result.totalAnual;
    const fallecimiento = result.rows?.find(r => r.id === 5)?.prima;
    if (!Number.isSafeInteger(primaBase) || primaBase <= 0) throw new Error('No está disponible la prima anual de la cotización.');
    if (!Number.isSafeInteger(fallecimiento)) throw new Error('No está disponible la prima de la protección por fallecimiento.');
    // Las columnas actuarias (VEP y % de recuperación) sólo se emiten cuando
    // existe la serie exacta de factores; si no, la tabla sale sin ellas.
    const factores = serieVep(edad, Number(input.genero), Number(input.plan), pago, result.rows, n, habito);
    const labels = factores ? NATIVE_LABELS.tra : NATIVE_LABELS.tra.filter(l => !VEP_LABELS.includes(l));
    const columnas = labels.map((label, i) => ({id: `c${i}`, label}));
    const filas = [];
    for (let i = 0; i < n; i++) {
      const anio = i + 1, vigente = anio <= pago;
      const growth = (1 + infl) ** i;
      const valores = {
        'Año': anio,
        'Edad': edad + i,
        'Prima Anual': vigente ? Math.round(primaBase * growth) : 0,
        'Protección Contratada': Math.round(sa * growth),
        'Prima Anual Acumulada': acumulado(primaBase, infl, Math.min(anio, pago)),
        'Prima Básica Acumulada': acumulado(fallecimiento, infl, Math.min(anio, pago)),
      };
      if (factores) {
        const vep = Math.round(factores[i] * sa * growth / 1000);
        const pagado = geom(fallecimiento, 1 + infl, Math.min(anio, pago));
        valores['Valor en Efectivo Proyectado'] = vep;
        valores['% Recuperación sobre Prima Básica'] = pagado > 0 ? Math.round(100 * vep / pagado) : 0;
      }
      filas.push(Object.fromEntries(labels.map((label, j) => [`c${j}`, String(valores[label])])));
    }
    return {columns: columnas, rows: filas};
  }

  // ── Consolida ───────────────────────────────────────────────────────────
  // Native product-14 factors drive the monthly model for every catalog profile.
  // PDF grids are test fixtures, not production lookups. Fiscal allocation comes
  // from the captured 93/151/185 shares; unsupported branches retain pending cells.
  if (product === 'con') {
    const pago = plazoPago('con', input.plan, edad);
    if (pago === null) throw new Error('No se reconoce el plazo de pago de esta cotización.');
    const aport = Number(result.totalAnual);
    if (!Number.isSafeInteger(aport) || aport <= 0) throw new Error('No está disponible la prima anual de la cotización.');
    const tc = Number(input.tc) === 2 ? 2 : 1;
    const cob14 = cuota('con', 14, edad, Number(input.plan), Number(input.genero), Number(input.plazo), habitIdOf(habito), tc);
    if (cob14 === null) throw new Error('No está disponible la prima del Art. 151 para esta cotización.');
    const ded1 = cob14 * sa / CUOTA_SCALE_CON / 1000;
    const deducibles = consolidaDeductibles(input, ded1, Number(inflation), n, pago);
    const contribuciones = consolidaContributions(input, n);
    const reservas = consolidaReserves(input, result, Number(inflation), n,
      recargoFijo('con', Number(input.plan), Number(input.plazo)));
    for (let i = 0; i < n; i++) {
      const anio = i + 1, vigente = anio <= pago;
      const growth = (1 + infl) ** i;
      rows.push(fila('con', {
        'Año': anio,
        'Edad': edad + i,
        'Prima Anual': vigente ? rhu(aport * growth) : 0,
        'Prima Total  Acumulada': rhu(geom(aport, 1 + infl, Math.min(anio, pago))),
        'Monto Deducible al Art. 151 (PPR)': deducibles?.[i].art151 ?? SIN_CIFRA,
        'Monto Deducible al Art. 185': deducibles?.[i].art185 ?? SIN_CIFRA,
        'Protección Total Garantizada': reservas?.[i].guaranteedProtection ?? (tc === 1 ? sa : SIN_CIFRA),
        'Protección Total Proyectada': reservas?.[i].projectedProtection ?? SIN_CIFRA,
        'Recuperación Garantizada': reservas?.[i].guaranteedRecovery ?? SIN_CIFRA,
        'Ahorro Adicional': contribuciones?.[i] ?? SIN_CIFRA,
        'Recuperación Proyectada': reservas?.[i].projectedRecovery ?? SIN_CIFRA,
        'Ahorro Adicional Proyectado': reservas?.[i].projectedSaving ?? SIN_CIFRA,
      }));
    }
    return {columns, rows};
  }

  // ── Capitaliza ───────────────────────────────────────────────────────────
  const ahorro = Number(input.ahorro);
  if (!Number.isFinite(ahorro) || ahorro < 0) throw new Error('Captura la prima anual de ahorro antes de generar la proyección.');
  const T = Number(result.totalAnual);
  if (!Number.isFinite(T) || T <= 0) throw new Error('No está disponible la aportación anual de la cotización.');
  const pago = plazoPago('cap', input.plan, edad);
  if (pago === null) throw new Error('No se reconoce el plazo de pago de esta cotización.');
  const tasa10 = Number(rate10);
  if (!Number.isFinite(tasa10)) throw new Error('Define la tasa histórica de 10 años del escenario antes de generar la proyección.');
  const tasa5 = extras?.rate5 === undefined || extras.rate5 === null || extras.rate5 === '' ? NaN : Number(extras.rate5);
  const f = factorLealtad(pago);                   // banda del plazo de pago
  const inflacion = 1 + infl;                      // 1.04 = escenario «(4.0%)»
  const cancelacion = Math.max(0, 65 - edad);      // la suma asegurada se congela a los 65
  const objetivo10 = objetivoCapitaliza(ahorro, inflacion, pago, n, f, tasa10);
  const objetivo5 = objetivoCapitaliza(ahorro, inflacion, pago, n, f, tasa5);
  const adicional = projectSavings(normalizeSavings(extras?.savings), n, tasa5, tasa10);
  const cifra = v => Number.isFinite(v) ? rhu(v) : SIN_CIFRA;
  let aportadoTotal = 0;                           // doble precisión, sin redondeo por paso
  for (let i = 0; i < n; i++) {
    const anio = i + 1, vigente = anio <= pago, growth = inflacion ** i;
    const extra = adicional[i], extra5 = extra.saldo5 ?? NaN;
    const suma = sa * inflacion ** Math.min(i, cancelacion);
    const aportacion = vigente ? T * growth : 0, aportaObjetivo = vigente ? ahorro * growth : 0;
    aportadoTotal += aportacion + extra.aportacion;
    const pagadoObjetivo = geom(ahorro, inflacion, Math.min(anio, pago));
    // Art. 151: la aportación adicional también deduce, hasta el tope de 5 UMA.
    // Desde Nautilus 3.1.11.14 (liberación 175) el tope sigue vigente al terminar el
    // plazo de pago: antes ProyeccionesCapitaliza lo forzaba a 0 cuando año > plazo.
    const tope = TOPE_ART151 * growth;
    const deducible = vigente ? Math.max(aportaObjetivo, Math.min(aportaObjetivo + extra.aportacion, tope)) : Math.min(extra.aportacion, tope);
    const valores = {
      'Año': anio,
      'Edad': edad + i,
      'Aportación Anual': rhu(aportacion),
      'Aportación Anual Acumulada': rhu(geom(T, inflacion, Math.min(anio, pago))),
      'Aportación  Objetivo de Ahorro': rhu(aportaObjetivo),
      'Aportación de Protección': rhu(aportacion - aportaObjetivo),
      'Suma Asegurada': rhu(suma),
      'Monto deducible al Art. 151': rhu(deducible),
      'Aportaciones adicionales': rhu(extra.aportacion),
      'Retiros parciales': rhu(extra.retiro),
      'Aportación Total': rhu(aportacion + extra.aportacion),
      'Aportación Total Acumulada': rhu(aportadoTotal),
    };
    for (const [tasa, o, ahorroExtra] of [[10, objetivo10[i], extra.saldo10], [5, objetivo5[i], extra5]]) {
      const disponible = anio < pago ? o.saldo - o.lealtad : o.saldo;
      const t = `Tasa Histórica de ${tasa} años`;
      valores[`Prem. de Leal. del Obj. de Ahorro/ ${t}`] = cifra(o.lealtad);
      valores[`Proyec. del Obj. de Ahorro/${t}`] = cifra(o.saldo);
      valores[`Saldo Disp. Obj. de Ahorro/ ${t}`] = cifra(disponible);
      valores[`% de Recup. Obj. de Ahorro/ ${t}`] = pagadoObjetivo > 0 ? cifra(100 * disponible / pagadoObjetivo) : SIN_CIFRA;
      valores[`Vto. del Obj. de Ahorro/ ${t}`] = anio === pago ? cifra(disponible) : Number.isFinite(disponible) ? 0 : SIN_CIFRA;
      valores[`Proyección de Aportaciones Adicionales/ ${t}`] = cifra(ahorroExtra);
      valores[`Saldo Total/${t}`] = cifra(o.saldo + ahorroExtra);
      valores[`Saldo Tot. Disp. / ${t}`] = cifra(disponible + ahorroExtra);
      valores[`% de Recup. Total/ ${t}`] = cifra(100 * (disponible + ahorroExtra) / aportadoTotal);
      valores[`Protec. Tot./ ${t}`] = cifra(suma + o.saldo + ahorroExtra);
    }
    rows.push(fila('cap', valores));
  }
  return {columns, rows};
}

// ─────────────────────────────────────────────────────────────────────────
// Cotejo de una tabla importada contra la cotización actual.
//
// El portal no se fía de las columnas nativas que trae el archivo: las
// recalcula desde la cotización y el escenario y exige que coincidan cifra
// por cifra. Una proyección de otra edad, otra protección, otra aportación u
// otro escenario se rechaza en lugar de mezclarse en el documento.
//
// Las columnas actuarias de Trasciende (VEP y % de recuperación) se cotejan
// cuando la proyección generada las incluye; si la serie exacta de factores
// no existe y se omitieron, no hay cifra que cotejar y la tabla conserva la
// suya.

function numero(v) {
  const s = String(v ?? '').trim().replace(/\s/g, '').replace(/^\$/, '');
  if (!s) return NaN;
  const plain = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s;
  return /^-?\d+(?:\.\d+)?$/.test(plain) ? Number(plain) : NaN;
}

// Dos celdas son el mismo resultado si valen lo mismo: el texto con
// separadores de miles o símbolo de moneda se compara como número.
function mismaCelda(traido, esperado) {
  const a = numero(traido), b = numero(esperado);
  if (Number.isFinite(a) && Number.isFinite(b)) return a === b;
  return String(traido ?? '').trim() === String(esperado ?? '').trim();
}

function corta(v) {
  const s = String(v ?? '');
  return s.length > 40 ? s.slice(0, 40) + '…' : s;
}

/**
 * Coteja una tabla importada contra la proyección que la cotización calcula
 * con el escenario dado (inflación en porcentaje).
 *
 * @returns número de columnas nativas cotejadas
 * @throws si algún valor de una columna nativa no corresponde a la cotización
 */
export function verifyNative(table, snapshot, inflation, rate10, extras) {
  const years = table?.rows?.length || 0;
  if (!years) return 0;
  if (snapshot?.input?.product !== table.product)
    throw new Error('La cotización no corresponde al producto de la proyección importada.');
  const generada = generateNative(snapshot, inflation, years, rate10, extras);
  let checked = 0;
  for (const col of generada.columns) {
    const propia = table.columns.find(c => c.label === col.label);
    if (!propia) continue;                    // columna ausente: no hay cifra que cotejar
    checked++;
    for (let i = 0; i < years; i++) {
      const traido = table.rows[i]?.[propia.id];
      if (String(traido ?? '').trim() === '') continue;   // celda vacía: no afirma nada
      const esperado = generada.rows[i][col.id];
      if (mismaCelda(traido, esperado)) continue;
      throw new Error(`La proyección no corresponde a esta cotización: en «${col.label}», fila ${i + 1}, la tabla trae ${corta(traido)} y la cotización calcula ${esperado} con inflación ${Number(inflation).toFixed(2)}%. Revisa la cotización y el escenario, y vuelve a importar la proyección generada con estos datos.`);
    }
  }
  return checked;
}
