import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote} from './engine.js';
import {generateNative, aniosProyeccion} from './projection-engine.js';

// PDF tables are test oracles only; production still calculates from catalog factors.
const series = JSON.parse(readFileSync(new URL('./consolida-art185-series.json',import.meta.url),'utf8'));
const labels = [
  'Año','Edad','Prima Anual','Prima Total  Acumulada',
  'Protección Total Garantizada','Protección Total Proyectada',
  'Recuperación Garantizada','Monto Deducible al Art. 185',
];

test('Art. 185 corpus retains source metadata and 120 rows of eight numeric columns', () => {
  assert.equal(series.source.version,'3.1.11.12');
  assert.equal(series.source.product,14);
  assert.equal(series.source.update,48);
  assert.equal(series.source.inflation,3.5);
  assert.deepEqual(series.source.fiscalAllocation,{art93:0,art151:0,art185:100});
  assert.deepEqual(series.source.columns,labels);
  assert.equal(series.cases.length,3);
  assert.deepEqual(series.cases.map(c => [c.plan,c.tc,c.sa,c.total]),
    [[1,1,400000,8816],[1,2,400000,9796],[4,2,1000000,55400]]);
  assert.equal(series.cases.reduce((sum,c) => sum+c.rows.length,0),120);
  for (const c of series.cases) {
    assert.ok(c.file.endsWith('.pdf'));
    assert.match(c.sha256,/^[a-f0-9]{64}$/);
    assert.equal(c.age,25);
    assert.equal(c.rows.length,40,c.file);
    for (const row of c.rows) {
      assert.equal(row.length,8,c.file);
      assert.ok(row.every(Number.isSafeInteger),c.file);
    }
  }
});

for (const c of series.cases) {
  test(`Art. 185 matches all 320 PDF cells and keeps Art. 151 zero: ${c.file}`, () => {
    const input = {
      product:'con',edad:c.age,genero:series.source.gender,habito:series.source.habit,
      plan:c.plan,plazo:22,sa:c.sa,tc:c.tc,seleccion:c.selection,
      moneda:series.source.currency,riesgo:series.source.risk,
      inflacion:series.source.inflation,...series.source.fiscalAllocation,
    };
    const result = quote(input);
    assert.equal(result.ok,true,JSON.stringify(result.errors));
    assert.equal(result.totalAnual,c.total);
    assert.equal(result.rows.find(row => row.id === 1)?.prima,c.basic);
    assert.deepEqual(result.rows.map(row => row.id).sort((a,b) => a-b),
      [...c.selection].sort((a,b) => a-b));
    const years = aniosProyeccion('con',c.plan,c.age,22);
    assert.equal(years,65-c.age);
    const table = generateNative({input,result},series.source.inflation,years);
    assert.equal(table.rows.length,c.rows.length);
    const columns = Object.fromEntries(table.columns.map(column => [column.label,column.id]));
    for (let i=0;i<c.rows.length;i++) {
      for (let j=0;j<labels.length;j++) {
        assert.equal(table.rows[i][columns[labels[j]]],String(c.rows[i][j]),
          `${c.file}: year ${i+1}, ${labels[j]}`);
      }
      assert.equal(table.rows[i][columns['Monto Deducible al Art. 151 (PPR)']],'0',
        `${c.file}: year ${i+1}, Art. 151`);
    }
  });
}
