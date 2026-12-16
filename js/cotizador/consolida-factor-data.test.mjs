import test from 'node:test';
import assert from 'node:assert/strict';
import DATA from './consolida-reserve-factors.js';
import {quote} from './engine.js';
import {consolidaReserves} from './consolida-reserves.js';

test('product-14 factor profiles cover every valid catalog combination', () => {
  let valid = 0;
  assert.equal(DATA.source.product, 14);
  assert.equal(DATA.source.update, 48);
  assert.equal(DATA.source.sha256, 'be7b4e14c1a65d31a6cd7a58547b4baf29b9a2caf2166c0407b6850fe0e9660d');
  for (let age=18; age<=60; age++) for (const gender of [1,2])
  for (const habit of [1,2]) for (const plan of [1,3,4,5,6]) for (const tc of [1,2]) {
    const input = {product:'con',edad:age,genero:gender,
      habito:habit===1?'fumador':'no_fumador',plan,plazo:22,sa:400000,tc,seleccion:[1]};
    const result = quote(input);
    if (!result.ok) continue;
    valid++;
    const profile = DATA.profiles[`${age}:${gender}:${habit}:${plan}:${tc}`];
    assert.ok(profile, `Missing native profile: ${JSON.stringify(input)}`);
    const [admin,csp,rescue] = profile.map(index => DATA.vectors[index]);
    assert.equal(admin.length, 3);
    assert.equal(csp.length, 65-age);
    assert.equal(rescue.length, Math.min(19,65-age));
    assert.ok([...admin,...csp,...rescue].every(Number.isFinite));
    const series = consolidaReserves(input,result,3.5,65-age,2800);
    assert.equal(series?.length, 65-age);
    assert.ok(series.every(row => Object.values(row).every(Number.isSafeInteger)));
  }
  assert.equal(valid, 1448);
  assert.equal(Object.keys(DATA.profiles).length, valid);
});
