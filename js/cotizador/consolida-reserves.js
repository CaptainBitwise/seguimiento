import DATA from './consolida-reserve-factors.js';

const trunc6 = x => Math.trunc(x * 1e6) / 1e6;
const round6 = x => Number(x.toFixed(6));
const monthlyRate = annual => round6((1 + annual) ** trunc6(1 / 12) - 1);
const PAY = Object.freeze({3:5,4:10,5:15,6:20});

// Native JSON04 reads the current year's map entry, not an accumulated balance
// (0x55e13f, 0x55e153, 0x55e7f1). Missing years do not inherit contributions.
export function consolidaContributions(input, years) {
  const savings = input.ahorrosAdicionales ?? {};
  if (input.product !== 'con' || !Number.isSafeInteger(years) || years < 1 ||
      !savings || typeof savings !== 'object' || Array.isArray(savings) ||
      Object.entries(savings).some(([year,value]) =>
        !/^[1-9]\d*$/.test(year) || !Number.isFinite(Number(value)))) return null;
  return Array.from({length:years},(_,i) => Math.round(Math.max(0,Number(savings[i+1] ?? 0))));
}

// Recover exact product-14 factors by native key dimensions, never by PDF case.
export function consolidaReserves(input, result, inflation, years, fixedCharge) {
  const plan = Number(input.plan), tc = Number(input.tc ?? 1), sa = Number(input.sa);
  const age = Number(input.edad), gender = Number(input.genero);
  const habit = {no_fumador:2,fumador:1}[input.habito ?? 'no_fumador'];
  const pay = plan === 1 ? 65-age : PAY[plan];
  const profile = DATA.profiles[`${age}:${gender}:${habit}:${plan}:${tc}`];
  if (input.product !== 'con' || !result.ok || !profile || Number(input.plazo) !== 22 ||
      !Number.isSafeInteger(sa) || sa <= 0 || !Number.isFinite(inflation) || inflation < 0 ||
      !Number.isSafeInteger(years) || years < 1 || years > 65-age || !pay ||
      !Number.isFinite(fixedCharge) || fixedCharge < 0 ||
      (plan === 1 && Number(input.esquemaPago ?? 4) !== 4)) return null;
  if ((input.riesgo != null && Number(input.riesgo) !== 1) ||
      (input.moneda != null && Number(input.moneda) !== 1)) return null;
  if (result.scope && (result.scope.IdProducto !== 14 || result.scope.IdRiesgo !== 1 ||
      result.scope.IdMoneda !== 1 || result.scope.actualizacion !== 48)) return null;
  const savings = input.ahorrosAdicionales ?? {};
  if (!consolidaContributions(input,years) ||
      Object.entries(savings).some(([year,value]) =>
        Number(value) < 0 || Number(year) > 65-age)) return null;
  if (input.ahorro != null && Number(input.ahorro) !== 0) return null;
  const hasSavings = Object.values(savings).some(value => Number(value) !== 0);
  const real = Number(input.tasaReal ?? (hasSavings ? NaN : 0));
  if (!Number.isFinite(real) || real < 0 || real > 100) return null;
  const basic = result.rows?.find(row => row.id === 1)?.prima;
  if (!Number.isSafeInteger(basic) || basic <= 0) return null;

  const [adminFactors,csp,rescueFactors] = profile.map(index => DATA.vectors[index]);
  const growth = 1 + inflation / 100;
  const guaranteedRate = monthlyRate(0.035);
  // Native sprintf("%.4lf") before pow, then sprintf("%.6lf").
  const projectedRate = monthlyRate(Number(((1.035 * growth) - 1).toFixed(4)));
  // Native extra fund: round annual combined rate to 4 decimals, monthly to 10.
  // Generic Regular JSON09 instead uses the unrounded nominal monthly factor.
  // QML inf_031:1942-1947; assembly 0x55a331-0x55a40a, 0x5597ea-0x559848.
  const combinedNominal = (1 + real / 100) * growth - 1;
  // Predefined scenarios supply their catalog nominal; personalized scenarios
  // supply the full combination (QML inf_031:1128-1146, 1942-1947).
  const nominal = input.tasaNominal == null ? combinedNominal : Number(input.tasaNominal) / 100;
  if(!Number.isFinite(nominal)||nominal<0)return null;
  const fundRate = Math.round(((1 + Math.round(combinedNominal * 1e4) / 1e4) ** (1 / 12) - 1) * 1e10) / 1e10;
  const regularSavingFactor = (1 + nominal) ** (1 / 12);
  let guaranteed = 0, projected = 0, insured = sa, fixed = round6(fixedCharge / 12);
  let extraFund = 0, regularSaving = 0;
  const rows = [];
  for (let i = 0; i < years; i++) {
    if (i > 0) { insured *= growth; fixed *= growth; }
    const paying = i < pay;
    const admin = trunc6(adminFactors[Math.min(i, 2)] / 12);
    const premium = paying ? basic : 0;
    let adjusted = insured;
    for (let month = 1; month <= 12; month++) {
      const before = guaranteed + (month === 1 ? premium : 0) -
        (paying ? round6(fixedCharge / 12) : 0) - admin * sa / 1000;
      const risk = tc === 1 ? Math.max(sa - before, before / 0.95 * 0.05) : sa;
      const cost = trunc6(csp[i] / 12 * risk / 1000);
      guaranteed = trunc6(before - cost) * (1 + guaranteedRate);

      const beforeProjected = projected + (month === 1 ? premium * growth ** i : 0) -
        (paying ? fixed : 0) - admin * insured / 1000;
      const contribution = month === 1 ? Number(savings[i+1] ?? 0) : 0;
      // Native order: old + deposit + (old + deposit - withdrawal)*rate - withdrawal.
      // The portal exposes deposits only; withdrawals and auto-financing are absent.
      const deposited = extraFund + contribution;
      extraFund = deposited + deposited * fundRate;
      // For Regular 4, nonnegative deposits and no withdrawals preserve
      // 0x248 == 0x230, hence D=(0x220-0x218)=0; do not use this for schemes 1/3.
      regularSaving = (regularSaving + contribution) * regularSavingFactor;
      adjusted = tc === 1 ? Math.max(insured, (beforeProjected + extraFund) / 0.95) : insured;
      const projectedRisk = tc === 1 ? adjusted - beforeProjected - extraFund : insured;
      const projectedCost = trunc6(csp[i] / 12 * projectedRisk / 1000);
      projected = trunc6(beforeProjected - projectedCost) * (1 + projectedRate);
    }
    const rescue = (rescueFactors[i] ?? 0) * sa / 1000;
    const projectedNet = projected - (rescueFactors[i] ?? 0) * insured / 1000 + extraFund;
    rows.push({
      guaranteedProtection: tc === 1 ? sa : Math.round(sa + guaranteed),
      // Native month-12 helper returns zero when the net projected recovery is negative.
      projectedProtection: projectedNet < 0 ? 0 : Math.round(tc === 1 ? adjusted : insured + projected + extraFund),
      guaranteedRecovery: i === 0 ? 0 : Math.round(guaranteed - rescue),
      // Regular scheme 4: 0x55a793 -> 0x55e49b. VPL's forced scheme 2:
      // 0x55b912 -> 0x55e430. Both serialize JSON08 with a year-1 zero.
      projectedRecovery: i === 0 ? 0 : Math.round(Math.max(0,projectedNet)),
      // The two native schemes select different additional-saving ledgers.
      projectedSaving: Math.round(plan === 1 ? regularSaving : extraFund),
    });
    if (Object.values(rows[i]).some(value => !Number.isSafeInteger(value))) return null;
  }
  return rows;
}

// Native fiscal allocation: calculaPrimaCoberturaConsolida (0x425e6a),
// CargaVariablesEntrada (0x561600), annual serialization (0x556cd0).
export function consolidaDeductibles(input, base, inflation, years, pay) {
  if (!Number.isFinite(base) || base < 0 || !Number.isFinite(inflation) || inflation < 0 ||
      !Number.isSafeInteger(years) || years < 1 || !Number.isSafeInteger(pay) || pay < 1) return null;
  const explicit = ['art93','art151','art185'].some(key => input[key] != null);
  const shares = explicit ? ['art93','art151','art185'].map(key => Number(input[key] ?? 0)) : [0,100,0];
  if (shares.some(n => !Number.isFinite(n) || n < 0 || n > 100) ||
      Math.abs(shares.reduce((a,b) => a+b,0)-100) > 1e-8) return null;
  const cap185 = 152000;
  let art151 = base * shares[1] / 100, art185 = Math.min(base * shares[2] / 100, cap185);
  return Array.from({length:years},(_,i) => {
    if (i >= pay) {art151=0;art185=0;}
    else if (i > 0) {art151*=1+inflation/100;art185=Math.min(art185*(1+inflation/100),cap185);}
    return {art151:Math.round(art151),art185:Math.round(art185)};
  });
}

// Badges follow actual generated cells, including partial or unsupported series.
export function pendingConsolidaLabels(table) {
  return new Set(table.columns.filter(column => !table.rows.length ||
    table.rows.some(row => !/^-?\d+$/.test(String(row[column.id] ?? '')))).map(column => column.label));
}
