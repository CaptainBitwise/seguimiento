import test from 'node:test';
import assert from 'node:assert/strict';
import {consolidaContributions,consolidaReserves,pendingConsolidaLabels} from './consolida-reserves.js';
import {quote} from './engine.js';
import {generateNative} from './projection-engine.js';

test('additional-saving column is an annual native map, never cumulative or inflated', () => {
  assert.deepEqual(consolidaContributions({product:'con'},4),[0,0,0,0]);
  assert.deepEqual(consolidaContributions({product:'con',ahorrosAdicionales:{1:1000,3:'2500',4:''}},5),
    [1000,0,2500,0,0]);
  assert.deepEqual(consolidaContributions({product:'con',ahorrosAdicionales:{1:-1,2:125.5}},2),[0,126]);
});

test('invalid contribution maps retain pending cells instead of inventing balances', () => {
  for(const savings of ['invalid',[],{1:Infinity},{1:'invalid'},{0:100},{'1.5':100}]) {
    assert.equal(consolidaContributions({product:'con',ahorrosAdicionales:savings},40),null);
  }
  assert.equal(consolidaContributions({product:'cap'},40),null);
  assert.equal(consolidaContributions({product:'con'},1.5),null);
});

test('native Regular no-saving ledgers have zero additional balances and recover projected reserves', () => {
  const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan:1,plazo:22,
    sa:400000,tc:2,seleccion:[1,8,2,7],esquemaPago:4,art185:100};
  const result=quote(input);
  const series=consolidaReserves(input,result,3.5,40,2800);
  const table=generateNative({input,result},3.5,40);
  assert.equal(pendingConsolidaLabels(table).size,0);
  assert.equal(series[0].projectedRecovery,0);
  assert.ok(series.some(row=>row.projectedRecovery>0));
  let insured=input.sa;
  for(let i=0;i<series.length;i++) {
    if(i)insured*=1.035;
    assert.equal(series[i].projectedSaving,0);
    assert.ok(series[i].projectedRecovery>=0);
    // After year 19 CXR is zero: PTP-II = insured + the same projected reserve.
    // Separate printing roundings can differ by at most one peso.
    if(i>=19) assert.ok(Math.abs(series[i].projectedRecovery -
      (series[i].projectedProtection-Math.round(insured)))<=1);
  }
  const changed={...input,ahorrosAdicionales:{1:1000}};
  assert.equal(consolidaReserves(changed,quote(changed),3.5,40,2800),null);
  const pending=pendingConsolidaLabels(generateNative({input:changed,result:quote(changed)},3.5,40));
  assert.ok(!pending.has('Ahorro Adicional'));
  assert.ok(pending.has('Ahorro Adicional Proyectado'));
  assert.ok(pending.has('Recuperación Proyectada'));
});

test('VPL forces native scheme 2 and keeps its distinct additional-fund ledger zero without deposits', () => {
  for(const [plan,years] of [[3,5],[4,10],[5,15],[6,20]]) {
    const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan,plazo:22,
      sa:1000000,tc:2,seleccion:[1,8,2,7],art185:100,esquemaPago:1};
    const result=quote(input);
    assert.ok(result.ok);
    const series=consolidaReserves(input,result,3.5,40,2800);
    assert.equal(pendingConsolidaLabels(generateNative({input,result},3.5,40)).size,0);
    assert.equal(series[0].projectedRecovery,0);
    assert.ok(series.every(row=>row.projectedSaving===0 && row.projectedRecovery>=0));
    // A stale UI scheme must not override Nautilus's forced VPL scheme.
    assert.deepEqual(series,consolidaReserves({...input,esquemaPago:4},result,3.5,40,2800));
    assert.ok(series[years].projectedRecovery>0);
  }
});

test('nonzero annual deposits project at the native rates without changing quoted premiums or guarantees', () => {
  const inflation=3.5, real=3, growth=1+inflation/100;
  const nominal=(1+real/100)*growth-1;
  const annualFundRate=Math.round(nominal*10000)/10000;
  const monthlyFundRate=Math.round(((1+annualFundRate)**(1/12)-1)*1e10)/1e10;
  for(const plan of [1,3,4,5,6])for(const tc of [1,2]) {
    const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan,plazo:22,
      sa:1000000,tc,seleccion:[1,8,2,7],esquemaPago:4,tasaReal:real,art185:100};
    const result=quote(input);
    const base=consolidaReserves(input,result,inflation,40,2800);
    const savings={1:1000,4:2500,25:5000,40:125.5};
    const changed={...input,ahorrosAdicionales:savings};
    const series=consolidaReserves(changed,quote(changed),inflation,40,2800);
    const table=generateNative({input:changed,result:quote(changed)},inflation,40);
    assert.equal(pendingConsolidaLabels(table).size,0);
    assert.equal(quote(changed).totalAnual,result.totalAnual);
    assert.equal(series[0].projectedRecovery,0);
    let depositedFund=0;
    for(let i=0;i<40;i++) {
      for(let month=0;month<12;month++) {
        const deposit=month===0?(savings[i+1]??0):0;
        const before=depositedFund+deposit;
        depositedFund=before+before*monthlyFundRate;
      }
      // An independent annuity sum checks Regular JSON09 at the FULL nominal rate.
      const regular=Object.entries(savings).filter(([year])=>Number(year)<=i+1)
        .reduce((sum,[year,amount])=>sum+amount*(1+nominal)**(i+2-Number(year)),0);
      assert.ok(Math.abs(series[i].projectedSaving-
        Math.round(plan===1?regular:depositedFund))<=1);
      assert.equal(series[i].guaranteedProtection,base[i].guaranteedProtection);
      assert.equal(series[i].guaranteedRecovery,base[i].guaranteedRecovery);
      if(tc===2) {
        // TC II insurance cost is independent of the extra fund.
        assert.ok(Math.abs(series[i].projectedProtection-base[i].projectedProtection-
          Math.round(depositedFund))<=1);
        if(i>0)assert.ok(Math.abs(series[i].projectedRecovery-base[i].projectedRecovery-
          Math.round(depositedFund))<=1);
      }
    }
    const columns=Object.fromEntries(table.columns.map(c=>[c.label,c.id]));
    assert.equal(table.rows[24][columns['Ahorro Adicional']],'5000','Deposits remain editable after VPL payment ends');
    assert.equal(table.rows[39][columns['Ahorro Adicional']],'126');
  }
});

test('large additional savings participate in TC I risk and its native five-percent floor', () => {
  const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan:4,plazo:22,
    sa:1000000,tc:1,seleccion:[1],tasaReal:3,ahorrosAdicionales:{1:1500000}};
  const series=consolidaReserves(input,quote(input),3.5,40,2800);
  const base=consolidaReserves({...input,ahorrosAdicionales:{}},quote(input),3.5,40,2800);
  assert.ok(series[0].projectedProtection>1000000);
  assert.ok(series[1].projectedRecovery>base[1].projectedRecovery);
  assert.equal(series[1].guaranteedRecovery,base[1].guaranteedRecovery);
});

test('a delayed contribution leaves previous years unchanged and missing real rates fail closed', () => {
  const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan:4,plazo:22,
    sa:1000000,tc:2,seleccion:[1],tasaReal:3};
  const base=consolidaReserves(input,quote(input),3.5,40,2800);
  const delayed={...input,ahorrosAdicionales:{15:10000}};
  const series=consolidaReserves(delayed,quote(delayed),3.5,40,2800);
  assert.deepEqual(series.slice(0,14),base.slice(0,14));
  assert.ok(series[14].projectedSaving>10000);
  assert.equal(consolidaReserves({...delayed,tasaReal:undefined},quote(input),3.5,40,2800),null);
  assert.equal(consolidaReserves({...input,ahorrosAdicionales:{41:1000}},quote(input),3.5,40,2800),null);
});

test('Regular JSON09 distinguishes predefined catalog nominal from the personalized full combination',()=>{
  const input={product:'con',edad:25,genero:1,habito:'no_fumador',plan:1,plazo:22,
    sa:1000000,tc:2,seleccion:[1],tasaReal:3,ahorrosAdicionales:{1:10000}};
  const predefined={...input,tasaNominal:6.6};
  const personalized={...input,tasaNominal:((1.03*1.035)-1)*100};
  const a=consolidaReserves(predefined,quote(input),3.5,40,2800);
  const b=consolidaReserves(personalized,quote(input),3.5,40,2800);
  assert.ok(Math.abs(a[39].projectedSaving-Math.round(10000*1.066**40))<=1);
  assert.ok(Math.abs(b[39].projectedSaving-Math.round(10000*(1.03*1.035)**40))<=1);
  assert.ok(b[39].projectedSaving>a[39].projectedSaving);
  assert.equal(a[39].projectedRecovery,b[39].projectedRecovery,'The separate fund uses real plus inflation in both modes');
});

test('cotejo en vivo con Nautilus 3.1.11.14 (2027-01-02): ahorro adicional en los años 1 y 3', () => {
  const input = {product: 'con', edad: 35, genero: 1, habito: 'no_fumador', plan: 1, plazo: 22, tc: 1, sa: 400000,
    art93: 100, art151: 0, art185: 0, esquemaPago: 4, tasaReal: 1, ahorrosAdicionales: {1: 10000, 3: 5000}, seleccion: [1, 8, 2]};
  const result = quote(input);
  assert.deepEqual([...result.rows.map(r => r.prima), result.totalAnual], [11580, 148, 880, 12608]);
  const {columns, rows} = generateNative({input, result}, 0, 30, 1);
  const col = label => { const c = columns.find(x => x.label === label); assert.ok(c, label); return rows.map(r => Number(r[c.id])); };
  // Leído de la pantalla de Proyección, escenario Bajo (1.0 %), esquema Regular.
  assert.deepEqual(col('Aportación Total Acumulada'), [22608, 35216, 52824, 65432, 78040, 90648, 103256, 115864, 128472, 141080, 153688, 166296, 178904, 191512, 204120,
    216728, 229336, 241944, 254552, 267160, 279768, 292376, 304984, 317592, 330200, 342808, 355416, 368024, 380632, 393240]);
  assert.deepEqual(col('Ahorro Adicional Proyectado'), [10100, 10201, 15353, 15507, 15662, 15818, 15976, 16136, 16298, 16461, 16625, 16791, 16959, 17129, 17300,
    17473, 17648, 17824, 18003, 18183, 18364, 18548, 18734, 18921, 19110, 19301, 19494, 19689, 19886, 20085]);
  assert.deepEqual(col('Recuperación Proyectada'), [0, 12333, 24341, 30568, 38866, 46887, 54656, 63171, 72469, 82583, 93553, 105411, 117555, 130546, 144412,
    159198, 174943, 192677, 211605, 237459, 253262, 269631, 286593, 304181, 322428, 341371, 361053, 381518, 402700, 424600]);
  assert.deepEqual(col('Recuperación Garantizada'), [0, 2114, 8956, 15014, 23140, 30985, 38574, 46905, 56016, 65938, 76711, 88366, 100303, 113079, 126725,
    141283, 156793, 174284, 192959, 218552, 234083, 250168, 266834, 284112, 302034, 320638, 339961, 360048, 380949, 402592]);
  assert.deepEqual(col('Protección Total Proyectada'), [...Array(27).fill(400000), 400518, 422753, 445742]);
  assert.deepEqual(col('Protección Total Garantizada'), Array(30).fill(400000));
});
