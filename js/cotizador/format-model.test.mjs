import test from 'node:test';
import assert from 'node:assert/strict';
import {quote} from './engine.js';
import {FORMAT_SECTIONS} from './format-sections.js';
import {sectionOptions, defaultSectionState, forcedSections, normalizeSections, buildPlaceholders, resolveBlock, buildFormatBlocks} from './format-model.js';
import {paymentForms} from './payment-forms.js';

const capQuote = quote({product: 'cap', edad: 35, genero: 1, plan: 4, plazo: 25, sa: 500000, ahorro: 60000, seleccion: [5, 2]});
const traQuote = quote({product: 'tra', edad: 63, genero: 2, plan: 6, plazo: 24, ahorro: null, sa: 400000, seleccion: [5, 8, 2]});

const projection = {
  product: 'cap',
  source: 'Excel de Nautilus',
  notes: '',
  columns: [{id: 'c1', label: 'Año'}, {id: 'c2', label: 'Saldo Total'}, {id: 'c3', label: 'Prem. de Leal.'}],
  rows: [
    {c1: '1', c2: '61,234.56', c3: '600.00'},
    {c1: '10', c2: '999,888.77', c3: '1,234.50'},
  ],
};

function documentOf(overrides = {}) {
  const input = {product: 'cap', edad: 35, genero: 1, plan: 4, plazo: 25, sa: 500000, ahorro: 60000, seleccion: [5, 2]};
  return {snapshot: {input, result: capQuote}, client: 'Juan Pérez', projection, format: 'proyeccion',
    sections: normalizeSections('cap', {43: true, 47: true, 46: true}, 'proyeccion'), ...overrides};
}

test('El formato usa la modalidad elegida y el descuento mensual, no una prima anual rotulada como mensual', () => {
  const snapshot={input:{product:'tra',edad:41,genero:1,plan:4,plazo:24,sa:400000},result:traQuote};
  const monthly=paymentForms('tra',traQuote.totalAnual,4).find(p=>p.id===4);
  const values=buildPlaceholders({snapshot,paymentFormId:4});
  assert.equal(values['|PERIODICIDAD|'],'mensuales');
  assert.equal(values['|PRIMA|'], '$'+monthly.prima.toLocaleString('en-US'));
  assert.equal(values['|APORTACION|'], values['|PRIMA|']);
  assert.equal(values['|MENSAJEMENSUAL|'],'inline');
  assert.equal(buildPlaceholders({snapshot})['|MENSAJEMENSUAL|'],'none');
});

test('Las secciones seleccionables y fijas coinciden con el catálogo de Nautilus', () => {
  const cap = sectionOptions('cap');
  assert.deepEqual(cap.filter(s => s.locked).map(s => s.id), [53, 18, 20, 33, 52]);
  assert.deepEqual(cap.filter(s => !s.locked).map(s => s.id), [16, 41, 19, 44, 43, 47, 46, 29]);
  assert.ok(cap.filter(s => !s.locked).every(s => s.selected === false));
  const tra = sectionOptions('tra');
  assert.deepEqual(tra.filter(s => s.locked).map(s => s.id), [53, 18, 20, 33]);
  assert.deepEqual(tra.filter(s => !s.locked).map(s => s.id), [16, 41, 19, 44, 43, 47, 46, 29]);
  assert.deepEqual(defaultSectionState('cap'), {16: false, 41: false, 19: false, 44: false, 43: false, 47: false, 46: false, 29: false});
  assert.deepEqual(sectionOptions('xx'), []);
});

test('normalizeSections conserva las fijas, aplica el estado y fuerza la proyección', () => {
  assert.deepEqual(normalizeSections('cap', {}, 'ficha'), [53, 18, 20, 33, 52]);
  assert.deepEqual(forcedSections('ficha'), []);
  assert.deepEqual(forcedSections('proyeccion'), [44]);
  assert.deepEqual(normalizeSections('cap', {44: true, 47: true}, 'ficha'), [53, 18, 20, 33, 52, 44, 47]);
  // El formato de proyección incluye la sección 44 aunque esté desmarcada.
  assert.deepEqual(normalizeSections('cap', {}, 'proyeccion'), [53, 18, 20, 33, 52, 44]);
  // Una lista de ids ya activos también se normaliza y se le agregan las fijas.
  assert.deepEqual(normalizeSections('cap', [47], 'ficha'), [53, 18, 20, 33, 52, 47]);
  assert.deepEqual(normalizeSections('cap', [999, 4], 'ficha'), [53, 18, 20, 33, 52]);
  assert.deepEqual(normalizeSections('xx', {}, 'ficha'), []);
});

test('Los placeholders cubren plazos, primas y marcas de visibilidad', () => {
  const cap = buildPlaceholders(documentOf());
  assert.equal(cap['|PROTECCION|'], '$500,000');
  // Capitaliza: Nautilus etiqueta el plazo "Edad 65" (Temporal y A edad 65) y
  // conserva "A edad 100 años" para el plazo completo.
  assert.equal(cap['|PLAZOSELECCIONADO|'], 'Edad 65');
  const capPleno = buildPlaceholders(documentOf({snapshot: {input: {product: 'cap', edad: 35, genero: 1, plan: 4, plazo: 24, sa: 500000, ahorro: 60000}, result: capQuote}}));
  assert.equal(capPleno['|PLAZOSELECCIONADO|'], 'A edad 100 años');
  // |PLAZO_AO1| imprime el plazo de pago del objetivo: "A edad 65" se imprime "65 años".
  const capEdad = buildPlaceholders(documentOf({snapshot: {input: {product: 'cap', edad: 47, genero: 1, plan: 7, plazo: 25, sa: 10000, ahorro: 28340}, result: capQuote}}));
  assert.equal(capEdad['|PLAZO_AO1|'], '65 años');
  assert.equal(capEdad['|ANIOVENCIMIENTO_AO1|'], String(new Date().getFullYear() + 18));
  assert.equal(cap['|PLAZO_REAL_SIN_PREFIJO|'], '10 años');
  assert.equal(cap['|PRIMA|'], '$62,650');
  assert.equal(cap['|AportacionMensualAhorro|'], '$60,000');
  assert.equal(cap['|AHORROTOTAL10|'], '999,888.77');
  assert.equal(cap['|PREMIOLEALTAD10|'], '1,234.50');
  assert.equal(cap['|APORTACIONANUALINICIAL_AO1|'], '$60,000');
  assert.equal(cap['|AHORROTOTAL5|'], '—');
  assert.equal(cap['|EXTRA_PERSONAS|'], 'none');
  assert.equal(cap['|LEYENDA-PRIMAA-ADELANTADA1|'], 'inline');
  assert.equal(cap['|LEYENDA-PRIMAA-ADELANTADA2|'], 'none');
  assert.equal(cap['|APLICA_AO2|'], 'none');
  // Capitaliza: la inflación del escenario (4.0%) y las tasas históricas ponderadas.
  assert.equal(cap['|INFLACION|'], '4.00');
  assert.equal(cap['|MONEDA|'], 'Nacional');
  assert.equal(cap['|PERIODICIDAD|'], 'anuales');
  assert.equal(cap['|PERIODICIDADPLURAL|'], 'Anual');
  assert.equal(cap['|AOTOTAL|'], '1');
  assert.equal(cap['|TASA5PONDERADA|'], '11%');
  assert.equal(cap['|TASA10PONDERADA|'], '11%');
  assert.equal(cap['|MuestraTasaInteres|'], 'none');
  assert.equal(cap['|TasaInteres|'], '');
  // Leyenda del encabezado de proyección distinta para Capitaliza.
  assert.ok(cap['|LEYENDAENCABEZADOPROYECCION|'].endsWith('condiciones reales de los mercados financieros.'));
  assert.equal(cap['|ACLARACIONESPROTECCIONCONTRATADA|'], '¡Tu protección no pierde valor con el tiempo, ya que se actualiza en moneda nacional con base en la inflación y en dólares de acuerdo al tipo de cambio!');
  // Sin objetivo de ahorro nombrado la celda queda vacía, como en Nautilus.
  assert.equal(cap['|OBJETIVOAHORRO|'], '');
  // Glosario de columnas: sólo las etiquetas que existen en el catálogo.
  assert.equal(cap['|DescripcionProyeccion|'], '• Año:Años del plazo de pago');
  const traInput = {product: 'tra', edad: 63, genero: 2, plan: 6, plazo: 24, ahorro: null, sa: 400000, seleccion: [5, 8, 2]};
  const tra = buildPlaceholders({snapshot: {input: traInput, result: traQuote}, client: 'María López', format: 'ficha'});
  // Nautilus llena |PROTECCION| con la suma asegurada (toMoney(sumаAsegurada)).
  assert.equal(tra['|PROTECCION|'], '$400,000');
  assert.equal(tra['|SEXOSOL|'], 'Mujer');
  assert.equal(tra['|MONEDA|'], 'Nacional');
  assert.equal(tra['|LABELEDADDESCUENTO|'], 'Edad del solicitante');
  assert.equal(tra['|EDADEQUIVALENTE|'], '63 años');
  assert.equal(tra['|PERIODICIDAD|'], 'anuales');
  assert.equal(tra['|PERIODICIDADPLURAL|'], 'anuales');
  // Escenario Bajo por defecto: inflación 0.00 y tasa nominal 1.00 (H41 usa Alto).
  assert.equal(tra['|INFLACION|'], '0.00');
  assert.equal(tra['|TasaInteres|'], '1.00');
  assert.equal(tra['|MuestraTasaInteres|'], 'inline-block');
  assert.equal(tra['|PLAZOSELECCIONADO|'], '100 años');
  assert.ok(tra['|LEYENDAENCABEZADOPROYECCION|'].endsWith('condiciones reales del plan al final del plazo.'));
  assert.equal(tra['|DescripcionProyeccion|'], '');
  assert.equal(tra['|PLAZOPAGOSELECCIONADO|'], 'Plazo de pago: 20 años');
  assert.equal(tra['|NOMBRE|'], 'María López');
  assert.equal(tra['|PRODUCTO|'], 'Trasciende');
  // Sin proyección importada no hay saldo ni premio de lealtad.
  const bare = buildPlaceholders(documentOf({projection: undefined}));
  assert.equal(bare['|AHORROTOTAL10|'], '—');
});

test('El escenario elegido alimenta inflación, tasa nominal y tasas históricas', () => {
  const traInput = {product: 'tra', edad: 41, genero: 1, plan: 4, plazo: 24, ahorro: null, sa: 400000, seleccion: [5]};
  const doc = {snapshot: {input: traInput, result: traQuote}, client: 'TEST', format: 'ficha', sections: normalizeSections('tra', {}, 'ficha')};
  const alto = buildPlaceholders({...doc, scenario: {type: 'predefinido', scenarioId: 3}});
  assert.equal(alto['|INFLACION|'], '5.00');
  assert.equal(alto['|TasaInteres|'], '6.05');
  const medio = buildPlaceholders({...doc, scenario: {type: 'predefinido', scenarioId: 2}});
  assert.equal(medio['|INFLACION|'], '3.50');
  assert.equal(medio['|TasaInteres|'], '4.54');
  const personalizado = buildPlaceholders({...doc, scenario: {type: 'personalizado', inflation: 2.5, nominal: 7, real: 4.4}});
  assert.equal(personalizado['|INFLACION|'], '2.50');
  assert.equal(personalizado['|TasaInteres|'], '7.00');

  const cap = buildPlaceholders(documentOf({scenario: {inflationId: 8}}));
  assert.equal(cap['|INFLACION|'], '0.00');
  assert.equal(cap['|TASA5PONDERADA|'], '11%');
  // Con tasas personalizadas apagadas manda el promedio de la distribución.
  const computed = buildPlaceholders(documentOf({scenario: {customRates: false}}));
  assert.equal(computed['|TASA5PONDERADA|'], '4.42%');
  assert.equal(computed['|TASA10PONDERADA|'], '6.17%'); // 6.16 con el redondeo de Nautilus (redondearNumero)
  // Una distribución desconocida vuelve al default de Vida Activa 2040 al 100%.
  const broken = buildPlaceholders(documentOf({scenario: {customRates: false, distribution: {99: 50}}}));
  assert.equal(broken['|TASA5PONDERADA|'], '4.42%');
});

test('resolveBlock descarta condiciones colapsadas y conserva el contenido válido', () => {
  const ph = buildPlaceholders(documentOf());
  assert.equal(resolveBlock({kind: 'line', text: 'oculto', when: '|EXTRA_PERSONAS|'}, ph), null);
  assert.ok(resolveBlock({kind: 'line', text: 'aplica', when: '|LEYENDA-PRIMAA-ADELANTADA1|'}, ph));
  assert.equal(resolveBlock({kind: 'pair', label: 'Cobertura:', value: '|COBERTURA|'}, ph), null);
  // La inflación del escenario ya tiene valor, así que el par se conserva.
  assert.deepEqual(resolveBlock({kind: 'pair', label: 'Inflación:', value: '|INFLACION|%'}, ph), {kind: 'pair', label: 'Inflación:', value: '4.00%'});
  assert.deepEqual(resolveBlock({kind: 'pair', label: 'Edad:', value: '|EDADSOL| años'}, ph), {kind: 'pair', label: 'Edad:', value: '35 años'});
  // Una línea que sólo termina en dos puntos sin valor se descarta…
  assert.equal(resolveBlock({kind: 'line', text: 'Aportación |PERIODICIDADPLURAL| del Ahorro:|AportacionMensualAhorro|'}, buildPlaceholders(documentOf({snapshot: {input: {product: 'cap', edad: 35, genero: 1, plan: 4, plazo: 25}, result: {primaAhorro: null}}}))), null);
  // …pero una introducción de lista que termina en dos puntos se conserva.
  assert.ok(resolveBlock({kind: 'line', text: 'Entre los principales se encuentran:'}, ph));
  const table = resolveBlock({kind: 'table', headers: ['A', 'B'], rows: [
    {cells: ['|OBJETIVOAHORRO|', '|AHORROTOTAL10|']},
    {cells: ['|OBJETIVOAHORRO2|', '|AHORROTOTAL_AO2_10|'], when: '|APLICA_AO2|'},
    {cells: ['—', '—']},
  ]}, ph);
  assert.deepEqual(table.rows.map(r => r.cells), [['', '999,888.77']]);
  assert.equal(resolveBlock({kind: 'table', headers: ['A'], rows: [{cells: ['—']}]}, ph), null);
});

test('Sin nombre capturado el documento dice sólo «Apreciable»', () => {
  const empty = documentOf({client: ''});
  const ph = buildPlaceholders(empty);
  assert.equal(ph['|NOMBRE|'], '');
  assert.equal(resolveBlock({kind: 'line', text: 'Apreciable: |NOMBRE|'}, ph), null);
  assert.deepEqual(buildFormatBlocks(empty).find(s => s.id === 53)?.blocks, [{kind: 'line', text: 'Apreciable'}]);
  assert.ok(buildFormatBlocks(documentOf()).some(s => s.id === 53), 'con nombre sí se imprime');
});

test('buildFormatBlocks arma el documento completo sin marcadores pendientes', () => {
  const sections = buildFormatBlocks(documentOf());
  const ids = sections.map(s => s.id);
  assert.deepEqual(ids, [53, 18, 20, 33, 52, 44, 43, 47, 46]);
  assert.ok(!ids.includes(4) && !ids.includes(7), 'las secciones estructurales no se renderizan');
  assert.ok(!ids.includes(29), 'sin comentarios la sección 29 se omite');
  assert.ok(ids.includes(44), 'el formato de proyección fuerza la sección 44');

  const greeting = sections[0];
  assert.ok(!greeting.blocks.some(b => b.kind === 'title'), '53 no tiene head');
  assert.deepEqual(greeting.blocks, [{kind: 'line', text: 'Apreciable: Juan Pérez'}]);

  const datos = sections.find(s => s.id === 20);
  assert.equal(datos.blocks[0].kind, 'title', 'la sección 20 tiene bloque head');
  assert.equal(datos.blocks[0].text, 'Datos de cotización');
  assert.equal(datos.blocks.filter(b => b.kind === 'title').length, 1, 'el head sólo se imprime como título');
  const pairs = datos.blocks.filter(b => b.kind === 'pair').map(b => `${b.label} ${b.value}`);
  assert.ok(pairs.includes('Protección: $500,000'));
  assert.ok(pairs.includes('Plazo: Edad 65'));
  assert.ok(pairs.includes('Edad: 35 años'));
  assert.ok(pairs.includes('Inflación: 4.00%'));
  assert.ok(!datos.blocks.some(b => b.text === 'Solicitante 2: Vidas Conjuntas'));

  const proteccion = sections.find(s => s.id === 33);
  assert.ok(proteccion.blocks.some(b => b.kind === 'dynamic' && b.name === 'coverages'));
  assert.ok(proteccion.blocks.some(b => (b.text || '').includes('durante 10 años obtienes')));
  assert.ok(!proteccion.blocks.some(b => (b.text || '').includes('mes gratis')));
  assert.ok(!proteccion.blocks.some(b => (b.text || '').includes('Tope de Ley')));

  const ahorro = sections.find(s => s.id === 52);
  const tables = ahorro.blocks.filter(b => b.kind === 'table');
  assert.equal(tables.length, 2);
  assert.equal(tables[0].rows.length, 1, 'las filas AO2/AO3 se descartan');
  assert.deepEqual(tables[0].rows[0].cells.slice(3), ['1,234.50', '999,888.77', '$60,000']);

  const beneficios = sections.find(s => s.id === 46);
  assert.equal(beneficios.blocks.length, 1, '46 sólo lleva su título: el arte original va en el PDF');
  assert.equal(beneficios.blocks[0].kind, 'title');

  const proyeccion = sections.find(s => s.id === 44);
  assert.ok(proyeccion.blocks.some(b => b.kind === 'dynamic' && b.name === 'projection'));
  assert.ok(proyeccion.blocks.some(b => b.kind === 'bullet' && b.text.includes('vigencia de 15 días')));

  // Sólo se titulan las secciones con bloque `head`: 16, 41 y 19 no lo tienen.
  const opcionales = buildFormatBlocks(documentOf({sections: normalizeSections('cap', {16: true, 41: true, 19: true, 44: true}, 'proyeccion')}));
  assert.deepEqual(opcionales.filter(s => s.blocks.some(b => b.kind === 'title')).map(s => s.id), [20, 33, 52, 44]);

  const raw = JSON.stringify(sections);
  assert.ok(!/\|[\w-]+\|/.test(raw), 'no quedan marcadores sin resolver: ' + (raw.match(/\|[\w-]+\|/g) || []).join(', '));
});

test('buildFormatBlocks para Trasciende usa el plazo y omite el ahorro', () => {
  const traInput = {product: 'tra', edad: 63, genero: 2, plan: 6, plazo: 24, ahorro: null, sa: 400000, seleccion: [5, 8, 2]};
  const doc = {snapshot: {input: traInput, result: traQuote}, client: 'María López', projection: undefined, format: 'ficha', sections: normalizeSections('tra', {44: true, 43: true, 47: true, 46: true}, 'ficha')};
  const sections = buildFormatBlocks(doc);
  const ids = sections.map(s => s.id);
  assert.deepEqual(ids, [53, 18, 20, 33, 44, 43, 47, 46]);
  const datos = sections.find(s => s.id === 20);
  const pairs = datos.blocks.filter(b => b.kind === 'pair').map(b => `${b.label} ${b.value}`);
  assert.ok(pairs.includes('Plazo: 100 años'));
  // Nautilus muestra "Protección: $400,000" (|PROTECCION| = suma asegurada).
  assert.ok(pairs.includes('Protección: $400,000'));
  assert.ok(datos.blocks.some(b => b.kind === 'line' && b.text === 'Plazo de pago: 20 años'));
  assert.ok(!FORMAT_SECTIONS.tra.some(s => s.id === 52));
  const raw = JSON.stringify(sections);
  assert.ok(!/\|[\w-]+\|/.test(raw));
});
