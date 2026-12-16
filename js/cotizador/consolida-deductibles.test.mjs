import test from 'node:test';
import assert from 'node:assert/strict';
import {consolidaDeductibles} from './consolida-reserves.js';

test('fiscal allocation uses captured percentages rather than assigning everything to 151', () => {
  assert.deepEqual(consolidaDeductibles({art93:100,art151:0,art185:0},37080,3.5,2,10),
    [{art151:0,art185:0},{art151:0,art185:0}]);
  assert.deepEqual(consolidaDeductibles({art93:25,art151:25,art185:50},40000,3.5,2,10),
    [{art151:10000,art185:20000},{art151:10350,art185:20700}]);
  // Legacy snapshots without fiscal fields retain their original 151 allocation.
  assert.deepEqual(consolidaDeductibles({},37080,3.5,1,10),[{art151:37080,art185:0}]);
});

test('Art185 native 152000 ceiling persists after annual growth and contributions stop at term', () => {
  const series=consolidaDeductibles({art185:100},150000,3.5,4,3);
  assert.deepEqual(series,[{art151:0,art185:150000},{art151:0,art185:152000},
    {art151:0,art185:152000},{art151:0,art185:0}]);
  assert.equal(consolidaDeductibles({art185:100},200000,0,1,1)[0].art185,152000);
  assert.equal(consolidaDeductibles({art151:100},200000,0,1,1)[0].art151,200000);
});

test('invalid fiscal allocation or series parameters never generate numeric deductions', () => {
  for(const input of [{art93:0},{art151:60,art185:60},{art185:-1,art93:101},
    {art185:'invalid'},{art185:Infinity}]) {
    assert.equal(consolidaDeductibles(input,37080,3.5,40,10),null);
  }
  for(const args of [[NaN,3.5,40,10],[-1,3.5,40,10],[37080,Infinity,40,10],
    [37080,-1,40,10],[37080,3.5,1.5,10],[37080,3.5,40,0]]) {
    assert.equal(consolidaDeductibles({art185:100},...args),null);
  }
});
