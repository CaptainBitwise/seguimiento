// Reglas de Profesional (12) y Profesional Abuelos (20) contra el catálogo de Nautilus.
// Reglas de captura, aritmética sobre las cuotas del catálogo y cotejo al peso contra
// Nautilus 3.1.11.14 en vivo (2026-12-15, cifras leídas en su pantalla de coberturas).
import test from 'node:test';
import assert from 'node:assert/strict';
import {PROFESIONAL, PRIMAS_COTEJADAS, quoteProfesional, plazosDisponibles, rangoAsegurado, motivoSinPlazos, proyeccionProfesional, columnasPorOmision} from './profesional.js';
import {normalizeLayout} from './projection-model.js';
import {paymentForms} from './payment-forms.js';
import {createRequire} from 'node:module';
import {buildFormatBlocks, normalizeSections, defaultSectionState} from './format-model.js';
import {FORMAT_SECTIONS} from './format-sections.js';
import {productName} from './projection-model.js';

const plazoId = (key, valor) => PROFESIONAL[key].plazos.find(z => z.valor === valor).id;
const valores = (key, plan, menor) => plazosDisponibles(key, plan, menor).map(z => z.valor);
const base = {product: 'pro', edad: 35, genero: 1, habito: 'no_fumador', menor: 5, plan: 1, plazo: plazoId('pro', 18), sa: 1000000, ahorro: 500000};

test('el catálogo trae los dos enfoques de Educación', () => {
  assert.equal(PROFESIONAL.pro.id, 12);
  assert.equal(PROFESIONAL.pro.enfoque, 1);
  assert.equal(PROFESIONAL.pab.id, 20);
  assert.equal(PROFESIONAL.pab.enfoque, 2);
  assert.deepEqual(PROFESIONAL.pro.planes.map(p => p.id), [1, 8, 3, 4]);
  assert.deepEqual(PROFESIONAL.pab.planes.map(p => p.id), [8, 3, 4], 'Abuelos no tiene pagos regulares');
  assert.ok(!PROFESIONAL.pab.coberturas.some(c => c.id === 5), 'Abuelos no tiene Protección por Fallecimiento');
  assert.equal(PRIMAS_COTEJADAS, true);
});

test('plazos: mínimo por forma de pago y máximo 30 menos la edad del menor', () => {
  assert.deepEqual([valores('pro', 1, 5)[0], valores('pro', 1, 5).at(-1)], [7, 25]);
  assert.equal(valores('pro', 8, 0)[0], 10);
  assert.equal(valores('pro', 3, 0)[0], 18);
  assert.equal(valores('pro', 4, 0)[0], 11);
  assert.equal(valores('pab', 4, 0)[0], 15, 'Abuelos a 10 años exige plazo de 15 o más');
  assert.deepEqual(valores('pab', 3, 10), [18, 19, 20]);
  assert.deepEqual(valores('pab', 3, 15), []);
  assert.match(motivoSinPlazos('pab', 3, 15), /mínimo es 18 años.*hasta 15/);
});

test('edad del asegurado: Profesional sube a 80 con pagos limitados; Abuelos 50 a 99', () => {
  assert.deepEqual(rangoAsegurado('pro', 1), [18, 70]);
  assert.deepEqual(rangoAsegurado('pro', 3), [18, 80]);
  assert.deepEqual(rangoAsegurado('pab', 3), [50, 99]);
});

test('Profesional: prima = cuota × suma / 1000 y el ahorro hereda a BEF y BEI', () => {
  const r = quoteProfesional(base);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const cob = id => r.coverages.find(c => c.id === id);
  // Ahorro Garantizado, plan regular, plazo 18: CuotaBase 39.59 al millar.
  assert.equal(cob(6).sa, 500000);
  assert.equal(cob(6).prima, 19795);
  assert.equal(cob(11).sa, 500000);
  assert.equal(cob(16).sa, 500000);
  // Fallecimiento sobre la protección más el recargo fijo de $2,800.
  assert.equal(cob(5).sa, 1000000);
  assert.equal(cob(5).prima, 3000 + 2800);
  // Regulares: IMA y DIBA con su cuota genérica (1.2 y 2.5 al millar), opcionales.
  const conIma = quoteProfesional({...base, seleccion: [...r.rows.map(x => x.id), 7, 3]});
  assert.equal(conIma.coverages.find(c => c.id === 7).prima, 1200);
  assert.equal(conIma.coverages.find(c => c.id === 3).prima, 2500);
  assert.equal(r.totalAnual, r.rows.reduce((t, x) => t + x.prima, 0));
});

test('Profesional: el ahorro no puede superar la protección', () => {
  const r = quoteProfesional({...base, sa: 400000});
  assert.equal(r.ok, false);
  assert.match(r.errors.find(e => e.field === 'ahorro').message, /\$60,000 a \$400,000/);
});

test('Abuelos: sin protección; ISE e IMA toman el ahorro y la edad limita coberturas', () => {
  const r = quoteProfesional({product: 'pab', edad: 62, genero: 2, habito: 'no_fumador', menor: 5, plan: 3, plazo: plazoId('pab', 18), ahorro: 500000});
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const cob = id => r.coverages.find(c => c.id === id);
  assert.equal(cob(5), undefined);
  assert.equal(cob(7).sa, 500000);
  assert.equal(cob(2).disponible, false, 'ISE solo hasta 55 años');
  assert.equal(cob(16).disponible, false, 'BEI solo hasta 55 años');
  assert.equal(cob(11).disponible, true, 'BEF hasta 80 años');
});

test('validaciones con los mensajes de Nautilus', () => {
  const menor = quoteProfesional({...base, menor: 24});
  assert.match(menor.errors.find(e => e.field === 'menor').message, /fuera del rango de aceptación: 0 a 23/);
  const edad = quoteProfesional({...base, product: 'pab', plan: 3, edad: 40});
  assert.match(edad.errors.find(e => e.field === 'edad').message, /50 a 99/);
  const sinPlazo = quoteProfesional({...base, product: 'pab', plan: 3, menor: 15, edad: 60});
  assert.match(sinPlazo.errors.find(e => e.field === 'plazo').message, /Elige otra forma de pago/);
});

test('formas de pago con los recargos del catálogo (0, 4, 6.3 y 8 %)', () => {
  const r = quoteProfesional(base);
  const formas = paymentForms('pro', r.totalAnual, base.plan);
  assert.deepEqual(formas.map(f => f.recargo), [0, 4, 6.3, 8]);
  assert.equal(formas[3].pagos, 12);
});

// Cotejo en vivo con Nautilus 3.1.11.14 (liberación 175), 2026-12-15. Menor de 5 años,
// no fumador. Cada fila: cobertura -> prima anual que mostró Nautilus.
const COTEJO = [
  {caso: 'A · Profesional regular, hombre 35, plazo 13, ahorro 500k, protección 1M, con DIBA',
    input: {product: 'pro', edad: 35, genero: 1, plan: 1, plazo: 13, sa: 1000000, ahorro: 500000, seleccion: [5, 6, 8, 2, 11, 16, 3]},
    primas: {5: 5740, 6: 31955, 8: 30, 2: 880, 11: 625, 16: 140, 3: 2500}, total: 41870},
  {caso: 'B1 · Profesional pago único, plazo 10',
    input: {product: 'pro', edad: 35, genero: 1, plan: 8, plazo: 10, sa: 1000000, ahorro: 500000},
    primas: {5: 30800, 6: 444115, 2: 6780}, total: 481695},
  {caso: 'B2 · Profesional pagos a 10 años, plazo 13',
    input: {product: 'pro', edad: 35, genero: 1, plan: 4, plazo: 13, sa: 1000000, ahorro: 500000},
    primas: {5: 4870, 6: 42285, 8: 50, 2: 1120, 11: 880, 16: 195}, total: 49400},
  {caso: 'C · Abuelos pagos a 5 años, hombre 62, plazo 18',
    input: {product: 'pab', edad: 62, genero: 1, plan: 3, plazo: 18, ahorro: 500000},
    primas: {6: 73385, 11: 12775, 18: 662}, total: 86822},
  {caso: 'D · Abuelos pagos a 10 años, mujer 52, plazo 15, con IMA y Cobertura Mujer',
    input: {product: 'pab', edad: 52, genero: 2, plan: 4, plazo: 15, ahorro: 500000, seleccion: [6, 2, 11, 16, 7, 4, 18]},
    primas: {6: 42325, 2: 2880, 11: 3010, 16: 575, 7: 870, 4: 4363, 18: 168}, total: 54191},
];

for (const {caso, input, primas, total} of COTEJO) {
  test(`cotejo Nautilus: ${caso}`, () => {
    const r = quoteProfesional({...input, menor: 5, habito: 'no_fumador', plazo: plazoId(input.product, input.plazo)});
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.deepEqual(Object.fromEntries(r.rows.map(x => [x.id, x.prima])), primas);
    assert.equal(r.totalAnual, total);
  });
}

test('pago único: BIT, BEF y BEI no se ofrecen (Nautilus no las muestra)', () => {
  const r = quoteProfesional({...base, plan: 8, plazo: plazoId('pro', 10)});
  assert.equal(r.ok, true);
  for (const id of [8, 11, 16]) assert.equal(r.coverages.find(c => c.id === id), undefined);
});

// ── Formato tradicional (Formato Flexible de Nautilus) ─────────────────────
// Referencia: PDF impresos por Nautilus 3.1.11.14 el 2026-12-15, casos A y D
// (_ux-work/profesional/referencia). Sin Proyección (44) ni Beneficios (46).
const plazoDe = (k, v) => PROFESIONAL[k].plazos.find(p => p.valor === v).id;
function documento(key, base) {
  const input = {...base, menor: 5, habito: 'no_fumador', plazo: plazoDe(key, base.plazo)};
  const result = quoteProfesional(input);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const all = Object.fromEntries(Object.keys(defaultSectionState(key)).map(k => [k, true]));
  return {snapshot: {input, result}, client: 'Solicitante', format: 'ficha', sections: normalizeSections(key, {...all, 44: false}, 'ficha'),
    projection: {columns: [], rows: [], product: key}, layout: {order: [], hidden: [], groups: []}};
}
const CASO_A = {product: 'pro', edad: 35, genero: 1, plan: 1, plazo: 13, sa: 1000000, ahorro: 500000, seleccion: [5, 6, 8, 2, 11, 16, 3]};
const CASO_D = {product: 'pab', edad: 52, genero: 2, plan: 4, plazo: 15, ahorro: 500000, sa: 500000, seleccion: [6, 2, 11, 16, 7, 4, 18]};
const textos = doc => buildFormatBlocks(doc).flatMap(s => [s.name, ...s.blocks.map(b => b.kind === 'pair' ? `${b.label} ${b.value}` : b.text || '')]);

test('formato: Profesional y Abuelos tienen las 14 secciones de Nautilus, con Beneficios opcional', () => {
  assert.equal(productName('pro'), 'Profesional');
  assert.equal(productName('pab'), 'Profesional Abuelos');
  for (const key of ['pro', 'pab']) {
    const ids = FORMAT_SECTIONS[key].map(s => s.id);
    assert.deepEqual(ids, [4, 53, 16, 18, 41, 19, 20, 33, 44, 43, 47, 46, 29, 7]);
    assert.equal(FORMAT_SECTIONS[key].find(s => s.id === 46).selected, false);
  }
});

test('formato Abuelos (caso D): textos, plazo de pago, contratante y menor como Nautilus', () => {
  const t = textos(documento('pab', CASO_D)).join('\n');
  assert.match(t, /la mejor herencia que tus nietos pueden recibir/);
  assert.match(t, /Contar con varias opciones para entregar el ahorro a tus nietos/);
  assert.match(t, /En México sólo 1 de cada 10/);
  assert.match(t, /Plazo de pago: 10 años/);
  assert.match(t, /Contratante/);
  assert.match(t, /Edad: 5 años/);
  assert.match(t, /aportación de \$54,191 pesos anuales, durante 10 años/);
  assert.doesNotMatch(t, /Vidas Conjuntas/);
});

test('formato Profesional (caso A): pagos regulares sin «Plazo de pago», durante el plazo', () => {
  const t = textos(documento('pro', CASO_A)).join('\n');
  assert.match(t, /la mejor herencia que un hijo puede recibir/);
  assert.match(t, /podrás renovar en otro plan con la misma o menor suma asegurada/);
  assert.match(t, /Plazo: 13 años/);
  assert.doesNotMatch(t, /Plazo de pago/);
  assert.doesNotMatch(t, /Contratante/);
  assert.match(t, /aportación de \$41,870 pesos anuales, durante 13 años/);
});

test('opcionales no elegidas se tarifan para «Complementa tu protección» sin sumar al total', () => {
  const d = quoteProfesional({...CASO_D, menor: 5, habito: 'no_fumador', plazo: plazoDe('pab', 15)});
  const opc = Object.fromEntries(d.coverages.filter(c => !c.seleccionada).map(c => [c.id, c.prima]));
  assert.deepEqual(opc, {3: 1815, 17: 8725}, 'DIBA y Doble Mujer del PDF de Nautilus');
  assert.equal(d.totalAnual, 54191);
  const a = quoteProfesional({...CASO_A, menor: 5, habito: 'no_fumador', plazo: plazoDe('pro', 13)});
  assert.equal(a.coverages.find(c => c.id === 7).prima, 1200, 'IMA regular: tarifa genérica 1.2 ‰');
  assert.equal(a.totalAnual, 41870);
});

let pdfLib;
for (const m of ['pdf-lib', process.env.PDF_LIB_MODULE].filter(Boolean)) { try { pdfLib = createRequire(import.meta.url)(m); break; } catch {} }
test('PDF tradicional de Profesional y Abuelos se construye', {skip: !pdfLib ? 'pdf-lib no disponible' : false}, async () => {
  const {buildProjectionPdf} = await import('./projection-pdf.js');
  for (const [key, base] of [['pro', CASO_A], ['pab', CASO_D]]) {
    const bytes = await buildProjectionPdf({...documento(key, base), profile: {full_name: 'Asesor de prueba'}}, pdfLib);
    const pdf = await pdfLib.PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(), 2, key);
    assert.match(pdf.getTitle(), key === 'pab' ? /^Profesional Abuelos - / : /^Profesional - /);
  }
});

// ── Proyección: valores en efectivo cotejados con la tabla de Nautilus 3.1.11.14 ──
// (pestaña Proyección, «Seleccionar todas las columnas», 2026-12-15).
const col = (t, label) => t.rows.map(r => Number(r[t.columns.find(c => c.label === label).id]));
const proyeccion = (key, base) => proyeccionProfesional({...base, menor: 5, habito: 'no_fumador', plazo: plazoDe(key, base.plazo)});

test('proyección Abuelos D: primas por año, valores en efectivo, acumulados y % como Nautilus', () => {
  const t = proyeccion('pab', CASO_D);
  assert.equal(t.rows.length, 15);
  assert.deepEqual(col(t, 'Prima Anual'), [...Array(8).fill(54191), 50736, 50736, 0, 0, 0, 0, 0], 'ISE y BEI terminan a los 60');
  assert.deepEqual(col(t, 'Valor en Efectivo'), [0, 0, 41285, 75625, 119735, 174115, 239295, 315830, 367545, 421105, 435795, 451010, 466770, 483090, 500000]);
  assert.deepEqual(col(t, 'Valor en Efectivo Proyectado'), col(t, 'Valor en Efectivo'));
  assert.deepEqual(col(t, 'Prima Anual Acumulada'), [54191, 108381, 162572, 216762, 270953, 325143, 379334, 433524, 484260, ...Array(6).fill(534995)]);
  assert.deepEqual(col(t, 'Aportación Total Acumulada'), [54191, 108382, 162573, 216764, 270955, 325146, 379337, 433528, 484264, ...Array(6).fill(535000)]);
  assert.deepEqual(col(t, 'Prima Básica Acumulada'), [45910, 91820, 137730, 183640, 229550, 275460, 321370, 367280, 412615, ...Array(6).fill(457950)]);
  assert.deepEqual(col(t, '% Recuperación sobre Prima Básica'), [0, 0, 30, 41, 52, 63, 75, 86, 89, 92, 95, 99, 102, 106, 109]);
  assert.deepEqual(col(t, '% Recuperación sobre Prima Total'), [0, 0, 25, 35, 44, 54, 63, 73, 76, 79, 82, 84, 87, 90, 94]);
  assert.ok(!t.columns.some(c => c.label.startsWith('Prorrogado')));
});

test('proyección Profesional A: básica con Fallecimiento, AG, BIT, BEF y BEI; protección y ahorro', () => {
  const t = proyeccion('pro', CASO_A);
  assert.deepEqual(col(t, 'Valor en Efectivo'), [0, 0, 34770, 58390, 86455, 119180, 156810, 199580, 247750, 301590, 361375, 427410, 500000]);
  assert.deepEqual(col(t, 'Prima Básica Acumulada').slice(0, 3), [38490, 76980, 115470]);
  assert.equal(col(t, 'Prima Básica Acumulada')[12], 500370);
  assert.deepEqual(col(t, '% Recuperación sobre Prima Básica'), [0, 0, 30, 38, 45, 52, 58, 65, 72, 78, 85, 93, 100]);
  assert.deepEqual(col(t, '% Recuperación sobre Prima Total'), [0, 0, 28, 35, 41, 47, 54, 60, 66, 72, 79, 85, 92]);
  assert.deepEqual(new Set(col(t, 'Protección Contratada')), new Set([1000000]));
  assert.deepEqual(new Set(col(t, 'Protección Total')), new Set([1000000]));
  assert.deepEqual(new Set(col(t, 'Ahorro Garantizado')), new Set([500000]));
});

test('proyección Profesional A con ahorro $123,457: redondeo de valores y de porcentajes', () => {
  const t = proyeccion('pro', {...CASO_A, ahorro: 123457});
  assert.deepEqual(col(t, 'Prima Anual'), Array(13).fill(17229));
  assert.deepEqual(col(t, 'Valor en Efectivo'), [0, 0, 8585, 14417, 21347, 29427, 38719, 49279, 61173, 74467, 89229, 105534, 123457]);
  assert.deepEqual(col(t, '% Recuperación sobre Prima Básica'), [0, 0, 21, 26, 31, 35, 40, 45, 49, 54, 59, 64, 69]);
  assert.deepEqual(col(t, '% Recuperación sobre Prima Total'), [0, 0, 17, 21, 25, 28, 32, 36, 40, 43, 47, 51, 55], '0.285 × 100 = 28.4999… → 28');
  assert.equal(col(t, 'Prima Anual Acumulada')[12], 223977);
  assert.equal(col(t, 'Prima Básica Acumulada')[12], 180037);
});

test('proyección: pago único paga un año; columnas por omisión caben en el PDF', () => {
  const t = proyeccion('pro', {product: 'pro', edad: 35, genero: 1, plan: 8, plazo: 10, sa: 1000000, ahorro: 500000});
  assert.deepEqual(col(t, 'Prima Anual'), [481695, ...Array(9).fill(0)]);
  assert.equal(col(t, 'Valor en Efectivo')[9], 500000);
  for (const key of ['pro', 'pab']) {
    const cols = columnasPorOmision(key);
    assert.ok(cols.length <= 8 && cols[0] === 'Año', key);
  }
});

test('PDF con la sección Proyección suma su hoja y el glosario de las columnas impresas', {skip: !pdfLib ? 'pdf-lib no disponible' : false}, async () => {
  const {buildProjectionPdf} = await import('./projection-pdf.js');
  const {buildPlaceholders} = await import('./format-model.js');
  for (const [key, base] of [['pro', CASO_A], ['pab', CASO_D]]) {
    const doc = documento(key, base);
    const projection = proyeccion(key, base);
    const quiero = new Set(columnasPorOmision(key));
    const layout = normalizeLayout(projection.columns, {order: projection.columns.map(c => c.id), hidden: projection.columns.filter(c => !quiero.has(c.label)).map(c => c.id)});
    const full = {...doc, format: 'proyeccion', sections: normalizeSections(key, Object.fromEntries(FORMAT_SECTIONS[key].map(s => [s.id, true])), 'proyeccion'), projection, layout, profile: {full_name: 'Asesor de prueba'}};
    const glosario = buildPlaceholders(full)['|DescripcionProyeccion|'];
    assert.match(glosario, /^• Año:Número de primas anuales pagadas durante el plazo del seguro/);
    assert.match(glosario, /• Valor en Efectivo:Cantidad que el cliente puede disponer en caso de no continuar con el pago de primas/);
    const pdf = await pdfLib.PDFDocument.load(await buildProjectionPdf(full, pdfLib));
    assert.equal(pdf.getPageCount(), 3, key);
  }
});

// ── Escenario financiero (REA: ProyeccionProfesional 0x4fe270 / 0x4f8860) ──
// Cotejo celda por celda contra la pestaña Proyección de Nautilus 3.1.11.14 en vivo
// (2026-12-16): Abuelos, hombre de 50, menor de 10, pagos a 5 años, plazo 18,
// ahorro $300,000 con AG, ISE, BEF, BEI y MAC (prima $52,163). Datos ficticios.
const CASO_E = {product: 'pab', edad: 50, genero: 1, habito: 'no_fumador', menor: 10, plan: 3, plazo: plazoId('pab', 18), ahorro: 300000, sa: 300000, seleccion: [6, 2, 11, 16, 18]};
const NAUTILUS_E = {
  // Prima Anual, Valor en Efectivo Proyectado, % s/Prima Básica, % s/Prima Total,
  // Prima Básica Acumulada, Prima Anual Acumulada, Aportación Total Acumulada, Ahorro Garantizado
  5: [[52163, 54771, 57510, 60385, 63404, ...Array(13).fill(0)],
    [0, 0, 51114, 87402, 132339, 152250, 174617, 199714, 227850, 259362, 294628, 334060, 378121, 427314, 482204, 543411, 611628, 687605],
    [0, 0, 33, 42, 49, 56, 65, 74, 85, 96, 109, 124, 140, 158, 179, 201, 227, 255],
    [0, 0, 31, 39, 46, 53, 61, 69, 79, 90, 102, 116, 131, 148, 167, 189, 212, 239],
    [48823, 100087, 153915, 210433, ...Array(14).fill(269778)],
    [52163, 106934, 164444, 224829, ...Array(14).fill(288234)],
    [52163, 106934, 164444, 224829, ...Array(14).fill(288233)],
    [300000, 315000, 330750, 347288, 364652, 382884, 402029, 422130, 443237, 465398, 488668, 513102, 538757, 565695, 593979, 623678, 654862, 687605]],
  3.5: [[52163, 53989, 55878, 57834, 59858, ...Array(13).fill(0)],
    [0, 0, 49664, 83709, 124938, 141681, 160174, 180578, 203076, 227859, 255143, 285158, 318159, 354414, 394227, 437919, 485852, 538403],
    [0, 0, 33, 41, 48, 54, 61, 69, 78, 87, 98, 109, 122, 135, 151, 167, 186, 206],
    [0, 0, 31, 38, 45, 51, 57, 65, 73, 82, 91, 102, 114, 127, 141, 157, 174, 193],
    [48823, 99355, 151655, 205786, ...Array(14).fill(261812)],
    [52163, 106152, 162030, 219864, ...Array(14).fill(279722)],
    [52163, 106152, 162030, 219864, ...Array(14).fill(279722)],
    [300000, 310500, 321367, 332615, 344257, 356306, 368777, 381684, 395043, 408869, 423180, 437991, 453321, 469187, 485608, 502605, 520196, 538403]],
};
const COLUMNAS_E = ['Prima Anual', 'Valor en Efectivo Proyectado', '% Recuperación sobre Prima Básica', '% Recuperación sobre Prima Total',
  'Prima Básica Acumulada', 'Prima Anual Acumulada', 'Aportación Total Acumulada', 'Ahorro Garantizado'];

for (const [inflacion, esperado] of Object.entries(NAUTILUS_E)) {
  test(`escenario con inflación ${inflacion} %: proyección Abuelos E igual a Nautilus`, () => {
    assert.equal(quoteProfesional(CASO_E).totalAnual, 52163);
    const t = proyeccionProfesional(CASO_E, Number(inflacion));
    COLUMNAS_E.forEach((label, i) => assert.deepEqual(col(t, label), esperado[i], label));
    // El valor en efectivo garantizado no cambia con el escenario.
    assert.deepEqual(col(t, 'Valor en Efectivo'), col(proyeccionProfesional(CASO_E), 'Valor en Efectivo'));
  });
}

test('escenario Bajo (0 %) conserva la proyección cotejada y el motor común la entrega igual', async () => {
  const {generateNative, aniosProyeccion, plazoPago} = await import('./projection-engine.js');
  for (const [key, b] of [['pro', CASO_A], ['pab', CASO_D]]) {
    const input = {...b, menor: 5, habito: 'no_fumador', plazo: plazoDe(key, b.plazo)};
    const t = proyeccionProfesional(input);
    assert.deepEqual(proyeccionProfesional(input, 0), t, key);
    assert.deepEqual(col(t, 'Valor en Efectivo Proyectado'), col(t, 'Valor en Efectivo'), key);
    const anios = aniosProyeccion(key, input.plan, input.edad, input.plazo);
    assert.equal(anios, t.rows.length, key);
    assert.ok(plazoPago(key, input.plan, input.edad, input.plazo) <= anios, key);
    const nativa = generateNative({input, result: quoteProfesional(input)}, 0, anios);
    assert.deepEqual(nativa, {columns: t.columns, rows: t.rows}, key);
  }
});

test('escenario: la protección y el ahorro crecen con la inflación mientras dura el plazo', () => {
  const input = {...CASO_A, menor: 5, habito: 'no_fumador', plazo: plazoDe('pro', CASO_A.plazo)};
  const t = proyeccionProfesional(input, 5);
  const g = i => 1.05 ** i;
  assert.deepEqual(col(t, 'Protección Contratada'), t.rows.map((_, i) => Math.round(1000000 * g(i))));
  assert.deepEqual(col(t, 'Protección Total'), col(t, 'Protección Contratada'));
  assert.deepEqual(col(t, 'Ahorro Garantizado'), t.rows.map((_, i) => Math.round(500000 * g(i))));
});
