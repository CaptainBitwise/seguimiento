// Trasciende Menores (necesidad 7, producto 7, enfoque 2). Catálogo: data-trasciende-menores.js.
//
// Reglas de Nautilus 3.1.11.14 (catálogo y JS de captura):
//   · El solicitante es el menor: 0 a 17 años (RestriccionEdad de Fallecimiento).
//   · Contratante obligatorio salvo con pago único (isRequiredContratante en la captura):
//     su edad activa la Muerte Accidental del Contratante (18), aceptada de 18 a 90 años.
//   · Fallecimiento (5)  = redondeo_half_up((CuotaBase(menor) − DescuentoPorVolumen) × SA / 1000 + RecargoFijo del plan)
//                          con las cuotas de Trasciende (KTPT3BT, producto 7).
//   · MAC (18)           = redondeo_half_up(CuotaBase(plan, edad del contratante) × 100,000 / 1000).
//   · Protección de $400,000 a $10,000,000 (RestriccionSA).
import {descuentoVolumen, cuota, habitIdOf, formatMoney} from './engine.js';
import {SCOPE} from './data.js';
import {SCOPE_FUMADOR} from './data-fumador.js';
import {PRODUCT_TRM, CUOTAS_MAC_TRM} from './data-trasciende-menores.js';

export {PRODUCT_TRM};
export const esMenores = key => key === 'trm';

const FALLECIMIENTO = 5, MAC = 18, PLAZO = 24, PAGO_UNICO = 8;
const MILL = 10_000_000n;
const round = (num, den) => Number((num + den / 2n) / den);
const int = v => (v === '' || v === null || v === undefined ? null : Number(v));
const rango = (list, cob, plan) => list.find(r => r[0] === cob && r[1] === Number(plan));

/** Edad aceptada del menor para el plan (o la del catálogo si aún no hay plan). */
export function rangoMenorTrm(plan) {
  const r = rango(PRODUCT_TRM.restriccionEdad, FALLECIMIENTO, plan) ?? rango(PRODUCT_TRM.restriccionEdad, FALLECIMIENTO, PRODUCT_TRM.planes[0].id);
  return [r[3], r[4]];
}

/** Edad aceptada del contratante (RestriccionEdad de la cobertura 18). */
export function rangoContratanteTrm(plan) {
  const r = rango(PRODUCT_TRM.restriccionEdad, MAC, plan) ?? rango(PRODUCT_TRM.restriccionEdad, MAC, PRODUCT_TRM.planes[0].id);
  return [r[3], r[4]];
}

export function rangoSaTrm(plan) {
  const r = PRODUCT_TRM.restriccionSA.find(x => x[0] === FALLECIMIENTO && x[1] === Number(plan)) ?? PRODUCT_TRM.restriccionSA.find(x => x[0] === FALLECIMIENTO);
  return [r[2], r[3]];
}

export const contratanteObligatorio = plan => Number(plan) !== PAGO_UNICO;

/** Años de pago del plan (VPL n). */
export function pagosTrm(plan) {
  return PRODUCT_TRM.planes.find(p => p.id === Number(plan))?.pagos ?? null;
}

function cuotaMac(plan, edad) {
  const serie = CUOTAS_MAC_TRM[String(plan)];
  if (!serie) return null;
  const v = serie[1][edad - serie[0]];
  return v === undefined ? null : v;
}

function recargo(plan) {
  return PRODUCT_TRM.recargos.find(r => r[0] === Number(plan))?.[2] ?? null;
}

/**
 * Cotiza Trasciende Menores. input: {product:'trm', edad (menor), genero, habito, plan,
 * plazo, sa, contratante (edad), seleccion}. Devuelve la misma forma que engine.quote().
 */
export function quoteTrasciendeMenores(input) {
  const errors = [];
  const habitoId = habitIdOf(input.habito);
  const vacio = {ok: false, errors, coverages: [], rows: [], suma: 0, primaSeguro: null, primaAhorro: 0, totalAnual: null, bounds: null, scope: null};
  if (!habitoId) { errors.push({field: 'habito', message: 'Hábito no reconocido. Selecciona un hábito válido.'}); return vacio; }
  const plan = Number(input.plan), genero = Number(input.genero);
  const edad = int(input.edad), contratante = int(input.contratante), sa = int(input.sa);
  const planOk = PRODUCT_TRM.planes.some(p => p.id === plan);
  const plazoOk = Number(input.plazo || PLAZO) === PLAZO;
  if (!planOk) errors.push({field: 'plan', message: 'Selecciona el plazo de pago.'});
  if (!plazoOk) errors.push({field: 'plazo', message: 'Selecciona un plazo válido.'});
  if (genero !== 1 && genero !== 2) errors.push({field: 'genero', message: 'Selecciona el sexo del menor.'});
  const [mmin, mmax] = rangoMenorTrm(plan);
  if (!Number.isSafeInteger(edad) || edad < mmin || edad > mmax)
    errors.push({field: 'edad', message: `La edad del menor debe estar entre ${mmin} y ${mmax} años.`});
  const [cmin, cmax] = rangoContratanteTrm(plan);
  if (contratante === null) {
    if (planOk && contratanteObligatorio(plan)) errors.push({field: 'contratante', message: 'Captura la edad del contratante: es obligatoria salvo con pago único.'});
  } else if (!Number.isSafeInteger(contratante) || contratante < cmin || contratante > cmax) {
    errors.push({field: 'contratante', message: `La edad del contratante debe estar entre ${cmin} y ${cmax} años.`});
  }
  const [smin, smax] = rangoSaTrm(plan);
  if (!Number.isSafeInteger(sa) || sa <= 0) errors.push({field: 'sa', message: 'Captura la Protección (suma asegurada).'});
  else if (sa < smin || sa > smax) errors.push({field: 'sa', message: `La Protección debe estar entre ${formatMoney(smin)} y ${formatMoney(smax)} MXN.`});

  const datosOk = planOk && plazoOk && (genero === 1 || genero === 2) && Number.isSafeInteger(edad) && edad >= mmin && edad <= mmax;
  const saOk = Number.isSafeInteger(sa) && sa >= smin && sa <= smax;
  const coverages = [];
  for (const meta of PRODUCT_TRM.coberturas) {
    const row = {id: meta.id, nombre: meta.nombre, orden: meta.orden, obligatoria: true, seleccionada: true, disponible: true, motivo: '', sa: null, prima: null, sinSa: false};
    if (meta.id === MAC) {
      row.sa = PRODUCT_TRM.restriccionSA.find(x => x[0] === MAC && x[1] === plan)?.[2] ?? 100000;
      // Nautilus la agrega sólo cuando se captura la edad del contratante (no se elige aparte).
      if (contratante === null) { row.seleccionada = false; row.disponible = false; row.motivo = 'Se agrega al capturar la edad del contratante.'; }
      else if (!planOk || contratante < cmin || contratante > cmax) { row.disponible = false; row.motivo = `Contratante de ${cmin} a ${cmax} años.`; }
      else {
        const c = cuotaMac(plan, contratante);
        if (c === null) { row.disponible = false; row.motivo = 'Sin cuota para estos datos.'; }
        else row.prima = round(BigInt(c) * BigInt(row.sa), MILL);
      }
    } else if (!datosOk) {
      row.disponible = false; row.motivo = 'Completa los datos generales.';
    } else {
      const c = cuota('tra', FALLECIMIENTO, edad, plan, genero, PLAZO, habitoId);
      const r = recargo(plan);
      if (c === null || r === null) { row.disponible = false; row.motivo = 'Sin cuota para estos datos.'; }
      else if (saOk) { row.sa = sa; row.prima = round(BigInt(c - descuentoVolumen('tra', plan, PLAZO, edad, genero, habitoId, sa)) * BigInt(sa) + BigInt(r) * MILL, MILL); }
    }
    coverages.push(row);
  }
  const rows = coverages.filter(c => c.seleccionada && c.disponible && c.prima !== null);
  const primaSeguro = rows.reduce((t, r) => t + r.prima, 0);
  const ok = errors.length === 0 && rows.some(r => r.id === FALLECIMIENTO);
  return {ok, errors, bounds: {min: mmin, max: mmax}, coverages, rows, suma: primaSeguro, primaSeguro, primaAhorro: 0,
    totalAnual: ok ? primaSeguro : null, scope: habitoId === 1 ? SCOPE_FUMADOR : SCOPE};
}

/**
 * Marcadores del Formato Flexible propios de Menores (format-model.js los aplica sobre los
 * generales). Nautilus (jsFormatos): |EDADSOL| con la edad tal cual (también 0),
 * |EDADMENORDESCRIPCION| «año»/«años», el contratante sólo si se capturó su edad
 * (aplicaContrante) y |PRODUCTO| = Productos.Descripcion del producto 7.
 */
export function menoresPlaceholders(document, base) {
  const input = document?.snapshot?.input || {};
  const edad = int(input.edad), contratante = int(input.contratante);
  return {
    ...base,
    '|PRODUCTO|': 'Trasciende',
    '|EDADSOL|': edad === null ? '' : String(edad),
    '|EDADEQUIVALENTE|': edad === null ? '' : `${edad} ${edad === 1 ? 'año' : 'años'}`,
    '|EDADMENORDESCRIPCION|': edad === 1 ? 'año' : 'años',
    '|EXTRA_CONTRATANTE|': contratante === null ? 'none' : 'block',
    '|EDADCONTRATANTE|': contratante === null ? '' : String(contratante),
  };
}
