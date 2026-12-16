// Dependencias entre coberturas de Trasciende, Capitaliza, Consolida y Dotal:
// exclusionCoberturas() del JS de Nautilus 3.1.11.12 (jsCotizacion). Los ids que un
// producto no ofrece no tienen efecto. ids: 2 ISE, 3 DIBA, 4 Cobertura Mujer,
// 7 IMA, 8 BIT, 9 PAM, 10 BIT PAM, 13 ISE PAM, 15 Garantía de Ahorro, 17 Doble Mujer.
const AL_MARCAR = Object.freeze({
  2: {con: [8]}, 3: {sin: [7]}, 7: {sin: [3]}, 4: {sin: [17]}, 17: {sin: [4]},
  10: {con: [9, 8]}, 13: {con: [2, 8, 10, 9]}, 15: {con: [8]},
});
const AL_QUITAR = Object.freeze({2: [13], 8: [2, 13, 10, 15], 9: [10, 13], 10: [13]});
// Fuera de las edades de BIT, la Garantía de Ahorro se contrata sin ella.
const EDAD_BIT = Object.freeze([18, 60]);

/** Nueva selección (ids) al marcar o quitar una cobertura. */
export function toggleCoverage(selected, id, checked, edad) {
  const out = new Set(selected);
  const conBit = Number(edad) >= EDAD_BIT[0] && Number(edad) <= EDAD_BIT[1];
  if (checked) {
    out.add(id);
    for (const x of AL_MARCAR[id]?.con ?? []) if (!(id === 15 && x === 8 && !conBit)) out.add(x);
    for (const x of AL_MARCAR[id]?.sin ?? []) out.delete(x);
  } else {
    out.delete(id);
    for (const x of AL_QUITAR[id] ?? []) if (!(id === 8 && x === 15 && !conBit)) out.delete(x);
  }
  return [...out];
}
