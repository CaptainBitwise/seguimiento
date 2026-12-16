// Motor de Profesional (12) y Profesional Abuelos (20), necesidad Educación.
//
// Catálogo: data-profesional.js (Nautilus_CPL.mdb). Reglas de captura tomadas del
// JS de Nautilus 3.1.11.14 (validaPlazoMinimo, descartarPlazos,
// obtenerMinMaxPlazosProducto, obtenerEdadesAceptacionPersonaRelacionada,
// heredarSumasAseguradas, calculaAhorroGarantizado). Ver docs/PROFESIONAL.md.
//
//   prima de cobertura      = redondeo_half_up(CuotaBase * SA / 1000)
//   Fallecimiento (cob 5)   = prima + RecargoFijo del plan
//   Ahorro Garantizado (6)  = CuotaBase(plan, plazo) * ahorro / 1000
//   SA de Ahorro, BEF y BEI = ahorro garantizado
//   SA de ISE, IMA, DIBA    = protección (Abuelos: ahorro), topada al máximo del catálogo
//   Abuelos no tiene Fallecimiento: el RecargoFijo se suma al Ahorro Garantizado
//   Exención (BIT) sobre la protección; MAC en Abuelos siempre incluida ($100,000)
//
// PRIMAS_COTEJADAS: cotejo al peso el 2026-12-15 contra Nautilus 3.1.11.14 en vivo
// (cinco escenarios de Profesional y Abuelos, fijados en profesional.test.mjs).
import {printableColumns} from './projection-model.js';
import {PRODUCT_PRO, PRODUCT_PAB, LIBERACION_PROFESIONAL} from './data-profesional.js';
import {columnasProyeccion} from './profesional-columnas.js';

export {columnasProyeccion, catalogoColumnas} from './profesional-columnas.js';

export const PRIMAS_COTEJADAS = true;
export const PROFESIONAL = Object.freeze({pro: PRODUCT_PRO, pab: PRODUCT_PAB});
export const LIBERACION = LIBERACION_PROFESIONAL;
export const esProfesional = key => key === 'pro' || key === 'pab';

const AG = 6, FALLECIMIENTO = 5, MAC = 18;
const SOLO_MUJER = new Set([4, 17]);
const SA_DEL_AHORRO = new Set([AG, 11, 16]);
const HABITO = Object.freeze({no_fumador: 2, fumador: 1});
// Plazo mínimo con pagos limitados, MXN (validaPlazoMinimo / descartarPlazos).
const PLAZO_MIN_LIMITADO = Object.freeze({pro: {8: 10, 3: 18, 4: 11}, pab: {8: 10, 3: 18, 4: 15}});
const MILL = 10_000_000n;

const round = (num, den) => Number((num + den / 2n) / den);
const prima = (cuota, sa) => round(BigInt(cuota) * BigInt(sa), MILL);
const int = v => (v === '' || v === null || v === undefined ? null : Number(v));

/** Quién paga en cada enfoque, en palabras del agente. */
export const QUIEN_PAGA = Object.freeze({
  pro: {titulo: 'Mamá, papá o tutor', corto: 'mamá o papá', edad: 'Edad de mamá o papá'},
  pab: {titulo: 'Abuelo o abuela', corto: 'abuelo o abuela', edad: 'Edad del abuelo o abuela'},
});

export function planesDe(key) {
  return PROFESIONAL[key]?.planes ?? [];
}

const plazoPorId = (key, id) => PROFESIONAL[key]?.plazos.find(p => p.id === Number(id)) ?? null;
export const valorPlazo = (key, id) => plazoPorId(key, id)?.valor ?? null;

/** Edad aceptada del asegurado: con pagos limitados Profesional sube el máximo a 80. */
export function rangoAsegurado(key, plan) {
  const p = PROFESIONAL[key];
  if (!p) return null;
  const [min, max] = p.personas.asegurado;
  return [min, key === 'pro' && Number(plan) !== 1 && plan !== '' && plan != null ? 80 : max];
}

export function rangoMenor(key) {
  return PROFESIONAL[key]?.personas.menor ?? [0, 23];
}

/** Plazos que admite la forma de pago y la edad del menor (máximo = 30 − edad del menor). */
export function plazosDisponibles(key, plan, menor) {
  const p = PROFESIONAL[key];
  if (!p || plan === '' || plan == null) return [];
  const ultimo = p.plazos.at(-1).valor;
  const min = Number(plan) === 1 ? p.plazos[0].valor : PLAZO_MIN_LIMITADO[key][Number(plan)];
  const max = ultimo - (int(menor) ?? 0);
  return p.plazos.filter(z => z.valor >= min && z.valor <= max);
}

/** Por qué no hay plazos, en una frase. */
export function motivoSinPlazos(key, plan, menor) {
  const p = PROFESIONAL[key];
  if (!p || plan === '' || plan == null) return 'Elige primero los años de pago.';
  const min = Number(plan) === 1 ? p.plazos[0].valor : PLAZO_MIN_LIMITADO[key][Number(plan)];
  const max = p.plazos.at(-1).valor - (int(menor) ?? 0);
  return `Con esta forma de pago el plazo mínimo es ${min} años y, con ${int(menor) ?? 0} años, el menor admite hasta ${max}. Elige otra forma de pago.`;
}

function rangoEdadCob(key, cob, plan, plazo) {
  return PROFESIONAL[key].restriccionEdad[`${cob}|${plan}|${plazo}`] ?? null;
}

function cuota(key, cob, edad, plan, genero, habitoId, plazo) {
  const p = PROFESIONAL[key];
  if (cob === AG) return p.ahorro[`${plan}|${plazo}`] ?? null;
  const serie = p.cuotas[`${cob}|${plan}|${genero}|${habitoId}|${plazo}`];
  // Regulares: IMA y DIBA cotizan con su cuota genérica única cuando no hay fila por edad.
  if (!serie) return plan === 1 ? p.genericasRegulares[String(cob)] ?? null : null;
  const v = serie[edad - serie[0] + 1];
  return v === undefined ? null : v;
}

// Coberturas con cuota en cada plan (las genéricas IMA y DIBA cuentan en Regulares).
const COBERTURA_PLAN = new Map();
function cubreEnPlan(key, cob, plan) {
  const id = `${key}|${plan}`;
  if (!COBERTURA_PLAN.has(id)) {
    const p = PROFESIONAL[key], set = new Set();
    for (const k of Object.keys(p.cuotas)) { const [c, pl] = k.split('|'); if (Number(pl) === plan) set.add(Number(c)); }
    for (const k of Object.keys(p.ahorro)) if (Number(k.split('|')[0]) === plan) set.add(AG);
    if (plan === 1) for (const c of Object.keys(p.genericasRegulares)) set.add(Number(c));
    COBERTURA_PLAN.set(id, set);
  }
  return COBERTURA_PLAN.get(id).has(cob);
}

function rangoSa(key, cob, plan) {
  return PROFESIONAL[key].restriccionSA[`${cob}|${plan}`] ?? null;
}

/**
 * Cotiza Profesional o Profesional Abuelos.
 * input: {product, edad, genero, habito, menor, plan, plazo, sa (protección), ahorro, seleccion}
 * Devuelve la misma forma que engine.quote().
 */
export function quoteProfesional(input) {
  const key = input.product;
  const p = PROFESIONAL[key];
  const errors = [];
  const vacio = {ok: false, errors, coverages: [], rows: [], suma: 0, primaSeguro: null, primaAhorro: 0, totalAnual: null, bounds: null};
  if (!p) { errors.push({field: 'product', message: 'Producto no soportado.'}); return vacio; }
  const habitoId = HABITO[input.habito ?? 'no_fumador'];
  if (!habitoId) { errors.push({field: 'habito', message: 'Hábito no reconocido. Selecciona un hábito válido.'}); return vacio; }

  const edad = int(input.edad), menor = int(input.menor), genero = Number(input.genero);
  const plan = Number(input.plan), plazo = Number(input.plazo);
  const ahorro = int(input.ahorro);
  const proteccion = key === 'pab' ? ahorro : (int(input.sa) ?? ahorro);
  const [mmin, mmax] = rangoMenor(key);
  const bounds = rangoAsegurado(key, input.plan);

  const planOk = p.planes.some(x => x.id === plan);
  const plazoOk = planOk && plazosDisponibles(key, plan, menor).some(z => z.id === plazo);
  if (genero !== 1 && genero !== 2) errors.push({field: 'genero', message: 'Selecciona el sexo del solicitante.'});
  if (!Number.isSafeInteger(menor) || menor < mmin || menor > mmax)
    errors.push({field: 'menor', message: `La edad del menor está fuera del rango de aceptación: ${mmin} a ${mmax} años.`});
  if (!Number.isSafeInteger(edad) || edad < bounds[0] || edad > bounds[1])
    errors.push({field: 'edad', message: `La edad de ${QUIEN_PAGA[key].corto} está fuera del rango de aceptación: ${bounds[0]} a ${bounds[1]} años.`});
  if (!planOk) errors.push({field: 'plan', message: 'Elige los años de pago.'});
  else if (!plazoOk) errors.push({field: 'plazo', message: plazosDisponibles(key, plan, menor).length ? 'Selecciona el plazo del ahorro.' : motivoSinPlazos(key, plan, menor)});

  const rAg = planOk ? rangoSa(key, AG, plan) : null;
  const topeAhorro = key === 'pro' && Number.isSafeInteger(proteccion) ? Math.min(proteccion, rAg?.[1] ?? Infinity) : rAg?.[1];
  if (!Number.isSafeInteger(ahorro) || ahorro <= 0) errors.push({field: 'ahorro', message: 'Captura el ahorro garantizado.'});
  else if (rAg && (ahorro < rAg[0] || ahorro > topeAhorro))
    errors.push({field: 'ahorro', message: `El ahorro garantizado está fuera del rango de aceptación: $${rAg[0].toLocaleString('es-MX')} a $${topeAhorro.toLocaleString('es-MX')}.`});
  if (key === 'pro' && planOk) {
    const rF = rangoSa(key, FALLECIMIENTO, plan);
    if (!Number.isSafeInteger(proteccion) || proteccion <= 0) errors.push({field: 'sa', message: 'Captura la protección por fallecimiento.'});
    else if (rF && (proteccion < rF[0] || proteccion > rF[1]))
      errors.push({field: 'sa', message: `La protección por fallecimiento mínima es $${rF[0].toLocaleString('es-MX')}.`});
  }

  const datosOk = planOk && plazoOk && (genero === 1 || genero === 2) && Number.isSafeInteger(edad) && edad >= bounds[0] && edad <= bounds[1];
  const sumasOk = Number.isSafeInteger(ahorro) && ahorro > 0 && Number.isSafeInteger(proteccion) && proteccion > 0;
  const explicit = Array.isArray(input.seleccion);
  const chosen = new Set(explicit ? input.seleccion.map(Number) : []);
  const coverages = [];
  for (const meta of p.coberturas) {
    // Nautilus no muestra las coberturas que la forma de pago no ofrece (p. ej. BIT,
    // BEF y BEI con pago único): no son un error, simplemente no existen ahí.
    if (planOk && !cubreEnPlan(key, meta.id, plan)) continue;
    // Abuelos: Nautilus incluye siempre Muerte Accidental del Contratante ($100,000), cotejo 2026-12-15.
    const obligatoria = (meta.seleccionada === 1 && meta.habilitada === 0) || (key === 'pab' && meta.id === MAC);
    const seleccionada = obligatoria || (explicit ? chosen.has(meta.id) : meta.seleccionada === 1);
    const row = {id: meta.id, nombre: meta.nombre, orden: meta.orden, obligatoria, seleccionada, disponible: true, motivo: '', sa: null, prima: null};
    const rSa = planOk ? rangoSa(key, meta.id, plan) : null;
    if (rSa && rSa[0] === rSa[1]) row.sa = rSa[0];
    else if (sumasOk) {
      const base = SA_DEL_AHORRO.has(meta.id) ? ahorro : proteccion;
      row.sa = rSa ? Math.min(base, rSa[1]) : base;
    }
    if (!datosOk) {
      row.disponible = false; row.motivo = 'Completa los datos generales.';
    } else if (genero === 1 && SOLO_MUJER.has(meta.id)) {
      row.disponible = false; row.motivo = 'Sólo disponible para mujeres.';
    } else {
      const rango = rangoEdadCob(key, meta.id, plan, plazo);
      const c = cuota(key, meta.id, edad, plan, genero, habitoId, plazo);
      if (!rango) { row.disponible = false; row.motivo = 'No aplica con esta forma de pago.'; }
      else if (edad < rango[0] || edad > rango[1]) { row.disponible = false; row.motivo = `Edad fuera del rango ${rango[0]}–${rango[1]}.`; }
      else if (c === null) { row.disponible = false; row.motivo = 'No aplica con esta forma de pago.'; }
      else if (row.sa !== null) {
        // También se tarifa la opcional no elegida: el formato la ofrece con su aportación
        // («Complementa tu protección»: DIBA $1,815 y Doble Mujer $8,725 en el caso D).
        row.prima = prima(c, row.sa);
        if (meta.id === FALLECIMIENTO || (key === 'pab' && meta.id === AG)) row.prima += p.recargoFijo[String(plan)] ?? 0;
      }
    }
    if (obligatoria && !row.disponible && datosOk)
      errors.push({field: 'edad', message: `«${meta.nombre}» no está disponible: ${row.motivo}`});
    coverages.push(row);
  }
  const rows = coverages.filter(c => c.seleccionada && c.disponible && c.prima !== null);
  const primaSeguro = rows.reduce((t, r) => t + r.prima, 0);
  const ok = errors.length === 0 && rows.length > 0;
  return {ok, errors, bounds: {min: bounds[0], max: bounds[1]}, coverages, rows, suma: primaSeguro, primaSeguro, primaAhorro: 0, totalAnual: ok ? primaSeguro : null};
}

/**
 * Marcadores del Formato Flexible propios de Profesional (format-model.js los aplica
 * sobre los generales). Cotejado con el PDF de Nautilus 3.1.11.14 de Abuelos
 * (_ux-work/profesional/referencia): «Plazo de pago: 10 años», Contratante y Menor
 * con su edad. |INFLACION| y |TasaInteres| salen del escenario elegido (format-model.js);
 * ProyeccionEscenarioFinancieroPredefinidoTasas de 12 y 20 son las de Trasciende: 0/1, 3.5/4.535, 5/6.05 %.
 */
export function profesionalPlaceholders(document, base) {
  const input = document?.snapshot?.input || {};
  const key = input.product;
  const p = PROFESIONAL[key];
  if (!p) return base;
  const plan = Number(input.plan);
  const plazo = valorPlazo(key, input.plazo);
  const pagos = plan === 1 ? plazo : p.planes.find(x => x.id === plan)?.pagos ?? null;
  const anios = n => (n == null ? '' : `${n} ${n === 1 ? 'año' : 'años'}`);
  const menor = int(input.menor);
  return {
    ...base,
    '|PLAZOSELECCIONADO|': anios(plazo),
    '|PLAZOPAGOSELECCIONADO|': plan === 1 || pagos == null ? '' : `Plazo de pago: ${anios(pagos)}`,
    '|PLAZO_REAL_SIN_PREFIJO|': anios(pagos),
    '|EXTRA_VC|': 'none',
    // Abuelos: el abuelo es también el contratante; Profesional no captura contratante.
    '|EXTRA_CONTRATANTE|': key === 'pab' ? 'block' : 'none',
    '|EDADCONTRATANTE|': key === 'pab' && input.edad !== '' && input.edad != null ? String(input.edad) : '',
    '|EXTRA_MENOR|': menor == null ? 'none' : 'block',
    '|EDADMENOR|': menor == null ? '' : String(menor),
    '|MENOR_YEARTAG|': menor === 1 ? 'año' : 'años',
    // Glosario con los tooltips de ColumnaProducto, sólo de las columnas impresas.
    '|DescripcionProyeccion|': glosarioProyeccion(key, document?.projection, document?.layout),
  };
}

function glosarioProyeccion(key, projection, layout) {
  if (!projection?.columns?.length) return '';
  const tooltips = new Map(PROFESIONAL[key].columnas.map(c => [c.descripcion, c.tooltip]));
  return printableColumns(projection, layout)
    .filter(c => tooltips.get(c.label)).map(c => `• ${c.label}:${tooltips.get(c.label)}`).join('\n');
}

// ── Proyección (valores en efectivo) ─────────────────────────────────────────
// Reglas observadas en Nautilus 3.1.11.14 (cotejo 2026-12-15, casos A, A con ahorro
// $123,457 y D; _ux-work/profesional/referencia):
//  · Valor en efectivo = redondeo(Factor × Ahorro / 1000). Llave del factor:
//    plazo + moneda(1) + año, y + pagos con pagos limitados (FactorValoresGarantizados*).
//  · Una cobertura se paga mientras año ≤ pagos y la edad alcanzada < su edad de cancelación.
//  · Prima básica: Fallecimiento, Ahorro Garantizado, BIT, BEF y BEI.
//  · Los acumulados suman las primas sin redondear y se redondean al mostrarse
//    (D: 54,190.5 por año → $108,381 en el año 2).
//  · Los % de recuperación: cociente redondeado a 3 decimales y ×100 en punto flotante.
//  · Escenario (REA de Nautilus 3.1.11.14, ProyeccionProfesional::CalculaFondoProyeccionProfesional
//    0x4fe270 y su auxiliar 0x4f8860): con g = (1 + inflación)^(año − 1),
//      prima de cada cobertura vigente × g (los acumulados suman esas primas sin redondear),
//      Suma Asegurada × g y Ahorro Garantizado × g mientras año ≤ plazo,
//      Valor en Efectivo Proyectado = round(Factor × Ahorro × g / 1000) y los % de
//      recuperación se calculan sobre él. El Valor en Efectivo (garantizado) no crece.
//    Con inflación 0.00 % (escenario Bajo) el valor proyectado es el garantizado.
//  · Sin aportaciones adicionales, retiros ni fondo: esas columnas valen 0.
//  · «Prorrogado» (años, meses, efectivo) usa tablas de mortalidad: no se ofrece.
const BASICA = new Set([FALLECIMIENTO, AG, 8, 11, 16]);
// redondearNumero de Nautilus: round() de MSVCR120, mitad hacia afuera.
const rhu = x => (x >= 0 ? Math.floor(x + 0.5) : Math.ceil(x - 0.5));

/** Años que dura la proyección (el plazo del ahorro) y años de pago. */
export function aniosProfesional(key, plazo) {
  return valorPlazo(key, plazo);
}
export function pagosProfesional(key, plan, plazo) {
  const p = PROFESIONAL[key];
  if (!p) return null;
  const meta = p.planes.find(x => x.id === Number(plan));
  if (!meta) return null;
  return meta.id === 1 ? valorPlazo(key, plazo) : meta.pagos ?? null;
}

export function proyeccionProfesional(input, inflacion = 0) {
  const key = input?.product;
  const p = PROFESIONAL[key];
  if (!p) throw new Error('Producto no reconocido.');
  const result = quoteProfesional(input);
  if (!result.ok) throw new Error('Completa una cotización válida antes de proyectar.');
  const plan = Number(input.plan), edad = Number(input.edad), genero = Number(input.genero);
  const habitoId = HABITO[input.habito ?? 'no_fumador'];
  const plazo = valorPlazo(key, input.plazo);
  const pagos = plan === 1 ? plazo : p.planes.find(x => x.id === plan).pagos;
  const ahorro = int(input.ahorro);
  // Prima exacta ×10^7: cuota × suma (+ recargo fijo en Fallecimiento / AG de Abuelos).
  const filas = result.rows.map(row => {
    let exacta = BigInt(cuota(key, row.id, edad, plan, genero, habitoId, input.plazo)) * BigInt(row.sa);
    if (row.id === FALLECIMIENTO || (key === 'pab' && row.id === AG)) exacta += BigInt(p.recargoFijo[String(plan)] ?? 0) * MILL;
    return {...row, exacta, cancela: p.edadesCancelacion[String(row.id)] ?? Infinity};
  });
  const proteccion = result.rows.find(r => r.id === FALLECIMIENTO)?.sa ?? 0;
  const tabla = plan === 1 ? p.valoresGarantizados : p.valoresGarantizadosLimitados;
  const columnas = columnasProyeccion(key).map((c, i) => ({id: `c${i}`, label: c.descripcion, col: c.id}));
  const infl = Number(inflacion) / 100;
  if (!Number.isFinite(infl) || infl < 0) throw new Error('Captura una inflación válida para la proyección.');
  const rows = [];
  // Sin inflación se conserva la aritmética exacta (×10^7) cotejada al peso con Nautilus.
  let anualAcum = 0n, basicaAcum = 0n, totalAcum = 0, anualReal = 0, basicaReal = 0;
  // Como Nautilus, en punto flotante: cociente a 3 decimales y luego ×100 al entero
  // (0.285 × 100 = 28.4999… → 28 %; 0.815 × 100 = 81.5 → 82 %).
  const pct = (ve, den) => den === 0 ? 0 : Math.round(Math.round(ve / den * 1000) / 1000 * 100);
  for (let anio = 1; anio <= plazo; anio++) {
    const alcanzada = edad + anio - 1;
    const g = (1 + infl) ** (anio - 1);
    const activas = anio <= pagos ? filas.filter(f => alcanzada < f.cancela) : [];
    const basicas = activas.filter(f => BASICA.has(f.id));
    const real = list => list.reduce((t, f) => t + Number(f.exacta) / 1e7 * g, 0);
    const primaAnual = infl === 0 ? activas.reduce((t, f) => t + f.prima, 0) : rhu(real(activas));
    anualAcum += activas.reduce((t, f) => t + f.exacta, 0n);
    basicaAcum += basicas.reduce((t, f) => t + f.exacta, 0n);
    anualReal += real(activas); basicaReal += real(basicas);
    totalAcum += primaAnual;
    const llave = plan === 1 ? `${plazo}1${anio}` : `${plazo}1${anio}${pagos}`;
    const factor = tabla[llave];
    if (factor === undefined) throw new Error(`Nautilus no tiene valor garantizado para el año ${anio} de este plan.`);
    const ve = round(BigInt(factor) * BigInt(ahorro), 100000n);
    // Los factores se guardan ×100 (dos decimales de la tabla de Nautilus).
    const vep = infl === 0 ? ve : rhu(factor / 100 * ahorro * g / 1000);
    const anualDen = infl === 0 ? Number(anualAcum) / 1e7 : anualReal;
    const basicaDen = infl === 0 ? Number(basicaAcum) / 1e7 : basicaReal;
    const crece = v => (infl === 0 ? v : rhu(v * g));
    const valores = {1: anio, 2: alcanzada, 3: primaAnual, 4: 0, 5: 0, 6: primaAnual, 7: ve, 8: vep, 9: 0,
      13: pct(vep, basicaDen), 14: crece(proteccion), 15: pct(vep, anualDen),
      19: infl === 0 ? round(basicaAcum, MILL) : rhu(basicaReal), 20: infl === 0 ? round(anualAcum, MILL) : rhu(anualReal),
      22: crece(proteccion), 32: totalAcum, 33: crece(ahorro)};
    rows.push(Object.fromEntries(columnas.map(c => [c.id, String(valores[c.col])])));
  }
  return {columns: columnas.map(({id, label}) => ({id, label})), rows, product: key,
    source: `Valores garantizados de Nautilus, liberación ${LIBERACION}`, notes: ''};
}

/** Columnas impresas por omisión: las de Nautilus más las de valores en efectivo. */
export function columnasPorOmision(key) {
  const quiero = new Set(['Año', 'Edad', 'Prima Anual', 'Valor en Efectivo', '% Recuperación sobre Prima Total', 'Prima Anual Acumulada', 'Ahorro Garantizado']);
  return columnasProyeccion(key).filter(c => c.seleccionada || quiero.has(c.descripcion)).map(c => c.descripcion);
}
