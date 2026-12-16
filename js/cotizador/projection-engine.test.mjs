// Verifica que generateNative reproduce, cifra por cifra, las columnas que el
// portal puede calcular por su cuenta. La referencia es el .xlsx que exportó el
// propio Nautilus (proyecciones/*.xlsx), leído aquí directamente: no hay valores
// esperados escritos a mano.
//
// El lector va dentro del test a propósito: js/cotizador/xlsx-import.js usa
// DOMParser, que no existe en Node, y un módulo auxiliar de Node dentro de js/
// podría acabar en el bundle del navegador.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import zlib from 'node:zlib';
import {generateNative, verifyNative, plazoPago, aniosProyeccion, NATIVE_LABELS} from './projection-engine.js';
import {quote} from './engine.js';

/** Primera hoja de un .xlsx, sin dependencias externas. */
function readXlsx(file) {
  const buf = readFileSync(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ZIP sin EOCD');
  const count = buf.readUInt16LE(eocd + 10);
  let ptr = buf.readUInt32LE(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOff = buf.readUInt32LE(ptr + 42);
    const name = buf.slice(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    const start = localOff + 30 + buf.readUInt16LE(localOff + 26) + buf.readUInt16LE(localOff + 28);
    const raw = buf.slice(start, start + compSize);
    files.set(name, method === 0 ? raw : zlib.inflateRawSync(raw));
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  const xml = name => (files.get(name) || Buffer.from('')).toString('utf8');
  const shared = [];
  for (const si of xml('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g))
    shared.push([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''));
  const sheetName = [...files.keys()].find(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  if (!sheetName) throw new Error('sin hoja de cálculo');
  const rows = [];
  for (const rowMatch of xml(sheetName).matchAll(/<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const c of rowMatch[2].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(c[1])?.[1];
      if (!ref) continue;
      const type = /t="([^"]+)"/.exec(c[1])?.[1] || 'n';
      const body = c[2];
      let value = '';
      if (type === 'inlineStr') value = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(m => m[1]).join('');
      else {
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
        value = type === 's' ? (shared[+v] ?? '') : v;
      }
      cells[ref] = value;
    }
    rows.push({n: Number(rowMatch[1]), cells});
  }
  return rows;
}

const FIXTURES = new URL('../../proyecciones/', import.meta.url);

/**
 * Compara la proyección nativa contra el export de Nautilus, columna por
 * columna. Sólo se comparan las etiquetas presentes en el fixture: las
 * columnas que el portal no calcula (p. ej. «Valor en Efectivo») quedan
 * fuera del cotejo. Nautilus exporta los porcentajes como fracción (0.25);
 * el portal los almacena como porcentaje entero (25) y los formatea al
 * imprimir: aquí se convierte la escala, no el valor.
 */
function contraNautilus(snapshot, inflation, archivo, rate10) {
  const fixture = readXlsx(new URL(archivo, FIXTURES));
  const encabezado = fixture[0].cells;
  const nativa = generateNative(snapshot, inflation, fixture.length - 1, rate10);

  assert.equal(nativa.rows.length, fixture.length - 1, 'el número de filas no coincide con el export');
  assert.deepEqual(nativa.columns.map(c => c.label), NATIVE_LABELS[snapshot.input.product]);

  let comparadas = 0;
  for (let i = 0; i < nativa.rows.length; i++) {
    const esperado = fixture[i + 1].cells;
    for (const [id, label] of nativa.columns.map(c => [c.id, c.label])) {
      const letra = Object.keys(encabezado).find(k => encabezado[k] === label);
      if (!letra) continue;                     // columna no exportada por Nautilus
      comparadas++;
      const bruto = esperado[letra];
      const deseado = label.startsWith('%') && Number.isFinite(Number(bruto))
        ? String(Math.round(Number(bruto) * 100))
        : bruto;
      assert.equal(nativa.rows[i][id], deseado,
        `fila ${i + 1}, columna «${label}»: portal=${nativa.rows[i][id]} Nautilus=${bruto}`);
    }
  }
  assert.ok(comparadas > 0, 'no se comparó ninguna columna');
  return comparadas;
}

function snapshotTra() {
  const input = {product: 'tra', genero: '1', edad: '25', plan: '4', plazo: '24', sa: '400000', ahorro: null};
  return {input, result: quote(input)};
}

function snapshotCap() {
  const input = {product: 'cap', genero: '1', edad: '29', plan: '7', plazo: '25', sa: '10000', ahorro: '12000'};
  return {input, result: quote(input)};
}

test('Trasciende: las columnas nativas coinciden con el export de Nautilus', () => {
  const comparadas = contraNautilus(snapshotTra(), 5, 'trasciende.xlsx');
  assert.equal(comparadas, 75 * 7, 'se esperaban 7 columnas comparables en 75 filas');
});

test('Capitaliza: las columnas nativas coinciden con el export de Nautilus', () => {
  const comparadas = contraNautilus(snapshotCap(), 4, 'capitaliza.xlsx', 5.75);
  assert.equal(comparadas, 35 * 6, 'se esperaban 6 columnas comparables en 35 filas');
});

test('Capitaliza con aportaciones adicionales: mismas columnas nativas', () => {
  contraNautilus(snapshotCap(), 4, 'capitzaliza-adicionales.xlsx', 5.75);
});

test('Capitaliza exige la tasa histórica de 10 años del escenario', () => {
  assert.throws(() => generateNative(snapshotCap(), 4, 10), /tasa histórica de 10 años/);
  // Las cifras del primer año del export de referencia (R = 5.75, f = 1.0):
  const {rows} = generateNative(snapshotCap(), 4, 3, 5.75);
  const por = Object.fromEntries(NATIVE_LABELS.cap.map((label, i) => [label, i]));
  assert.equal(rows[0][`c${por['Prem. de Leal. del Obj. de Ahorro/ Tasa Histórica de 10 años']}`], '12539');
  assert.equal(rows[0][`c${por['Saldo Total/Tasa Histórica de 10 años']}`], '19435');
  assert.equal(rows[0][`c${por['Protec. Tot./ Tasa Histórica de 10 años']}`], '29435');
  assert.equal(rows[0][`c${por['Aportación Anual Acumulada']}`], '12884');
  assert.equal(rows[0][`c${por['Monto deducible al Art. 151']}`], '12000');
});

test('la proyección corre hasta el horizonte del plazo', () => {
  assert.equal(aniosProyeccion('cap', 7, 29, 25), 36);   // Temporal → hasta 65 (PDF M29)
  assert.equal(aniosProyeccion('cap', 7, 47), 18);       // sin plazo: manda el plan (PDF M47)
  assert.equal(aniosProyeccion('cap', 4, 50, 24), 50);   // A edad 100 años (PDF IVAN)
  assert.equal(aniosProyeccion('tra', 4, 25, 24), 75);   // plazo 100 años (export Trasciende)
  assert.equal(aniosProyeccion('tra', 4, 41), 59);       // PDF H41
});

test('Temporal proyecta los años de pago del plan, no 65 − edad', () => {
  // PDFs de referencia: H73 P10 TEMPORAL → 10 filas (73→82) y H46 P15 → 15
  // filas (46→60). A los 70+ el plan de 10 años sigue proyectando 10.
  assert.equal(aniosProyeccion('cap', 4, 73, 25), 10);
  assert.equal(aniosProyeccion('cap', 4, 70, 25), 10);
  assert.equal(aniosProyeccion('cap', 5, 46, 25), 15);
});

test('el plazo de pago sigue los planes VPL de Nautilus', () => {
  assert.equal(plazoPago('tra', 4, 25), 10);        // VPL 10
  assert.equal(plazoPago('tra', 3, 25), 5);         // VPL 5
  assert.equal(plazoPago('tra', 8, 25), 1);         // VPL 1
  assert.equal(plazoPago('tra', 7, 25), 40);        // A edad 65: 65 − 25
  assert.equal(plazoPago('cap', 7, 47), 18);        // el PDF de referencia dice «durante 18 años»
  assert.equal(plazoPago('tra', 99, 25), null);     // plan inexistente
});

test('la prima se corta al terminar el plazo de pago', () => {
  const snapshot = snapshotTra();
  const {rows} = generateNative(snapshot, 5, 12);
  const prima = NATIVE_LABELS.tra.indexOf('Prima Anual');
  const acumulada = NATIVE_LABELS.tra.indexOf('Prima Anual Acumulada');
  assert.equal(rows[9][`c${prima}`], '21079', 'año 10 paga');
  assert.equal(rows[10][`c${prima}`], '0', 'año 11 ya no paga');
  assert.equal(rows[11][`c${acumulada}`], rows[9][`c${acumulada}`], 'el acumulado se congela al cortar');
});

test('inflación 0 mantiene primas y acumulados constantes', () => {
  const {rows} = generateNative(snapshotTra(), 0, 12);
  const prima = NATIVE_LABELS.tra.indexOf('Prima Anual');
  const acumulada = NATIVE_LABELS.tra.indexOf('Prima Anual Acumulada');
  assert.equal(rows[0][`c${prima}`], '13588');
  assert.equal(rows[5][`c${prima}`], '13588');
  assert.equal(rows[5][`c${acumulada}`], String(13588 * 6), 'con inflación 0 la suma es exacta');
});

test('rechaza cotizaciones incompletas o fuera de rango', () => {
  assert.throws(() => generateNative({input: {product: 'otro'}, result: {}}, 5, 10), /Capitaliza, Trasciende o Consolida/);
  assert.throws(() => generateNative({input: snapshotTra().input, result: {ok: false}}, 5, 10), /cotización válida/);
  assert.throws(() => generateNative(snapshotTra(), 5, 0), /entre 1 y 200 filas/);
  assert.throws(() => generateNative(snapshotTra(), 5, 201), /entre 1 y 200 filas/);
  assert.throws(() => generateNative({...snapshotTra(), input: {...snapshotTra().input, sa: ''}}, 5, 10), /Protección/);
});

// Tabla con la forma que realzan parseXlsx/parseNautilus: producto, columnas con
// id y etiqueta, y filas que mapean id → texto.
function tablaDe(snapshot, inflation, filas, extra = []) {
  const nativa = generateNative(snapshot, inflation, filas);
  const columns = [...nativa.columns, ...extra.map((label, i) => ({id: `x${i}`, label}))];
  const rows = nativa.rows.map((row, i) => ({
    ...row,
    ...Object.fromEntries(extra.map((label, j) => [`x${j}`, `actuarial ${i + 1}`])),
  }));
  return {product: snapshot.input.product, columns, rows};
}

test('verifyNative acepta la tabla que la propia cotización genera', () => {
  const snapshot = snapshotTra();
  const tabla = tablaDe(snapshot, 5, 75);
  assert.equal(verifyNative(tabla, snapshot, 5), 8, 'las ocho columnas nativas se cotejan (incluye VEP y % de recuperación)');
  // Una columna que el portal no calcula («Valor en Efectivo») no se coteja.
  assert.equal(verifyNative(tablaDe(snapshot, 5, 10, ['Valor en Efectivo']), snapshot, 5), 8);
});

test('verifyNative rechaza una cifra que esta cotización no calcula', () => {
  const snapshot = snapshotTra();
  const tabla = tablaDe(snapshot, 5, 12);
  const prima = tabla.columns.find(c => c.label === 'Prima Anual').id;
  const mala = structuredClone(tabla);
  mala.rows[2][prima] = '99999';                    // el caso del PDF de referencia: 12 884 vs 28 340
  assert.throws(() => verifyNative(mala, snapshot, 5), /no corresponde a esta cotización.*Prima Anual.*fila 3/s);
  // Otra edad, otra protección u otra inflación producen el mismo rechazo.
  assert.throws(() => verifyNative(tabla, {...snapshot, input: {...snapshot.input, edad: '30'}}, 5), /no corresponde/);
  assert.throws(() => verifyNative(tabla, snapshot, 4), /no corresponde/);
  assert.throws(() => verifyNative(tabla, {...snapshot, input: {...snapshot.input, product: 'cap'}}, 5), /producto/);
});

test('verifyNative ignora celdas vacías y acepta el mismo número escrito distinto', () => {
  const snapshot = snapshotTra();
  const tabla = tablaDe(snapshot, 5, 10);
  const prima = tabla.columns.find(c => c.label === 'Prima Anual').id;
  const protegida = structuredClone(tabla);
  protegida.rows[1][prima] = '';                    // una celda vacía no afirma nada
  assert.equal(verifyNative(protegida, snapshot, 5), 8);

  const formateada = structuredClone(tabla);
  const proteccion = formateada.columns.find(c => c.label === 'Protección Contratada').id;
  formateada.rows[0][proteccion] = '$400,000';       // la misma cifra con formato de dinero
  assert.equal(verifyNative(formateada, snapshot, 5), 8);
});
