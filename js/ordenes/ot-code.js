// Nomenclatura de OT: AA M [DD] R NNNN  (26N30V6852 · 26NV8909).
// Espejo de public.ot_parse (SQL). Vectores compartidos en tests/ot-code.vectors.json.
export const MONTHS = {
  E: 'Enero', F: 'Febrero', M: 'Marzo', A: 'Abril', Y: 'Mayo', J: 'Junio',
  L: 'Julio', G: 'Agosto', S: 'Septiembre', O: 'Octubre', N: 'Noviembre', D: 'Diciembre',
};
export const MONTH_CODES = Object.keys(MONTHS);
export const MONTH_NAMES = Object.values(MONTHS);
export const BRANCHES = {V: 'Vida', G: 'Gastos Médicos', D: 'Daños', B: 'Bono'};
const PATTERN = /^([0-9]{2})([EFMAYJLGSOND])([0-9]{2})?([VGDB])([0-9]{4})$/;

export const normalizeOt = value => String(value ?? '').replace(/\s+/g, '').toUpperCase();

export function parseOt(value) {
  const code = normalizeOt(value);
  const match = PATTERN.exec(code);
  if (!match) return null;
  const year = 2000 + Number(match[1]);
  const month = MONTH_CODES.indexOf(match[2]) + 1;
  const day = match[3] === undefined ? null : Number(match[3]);
  if (day !== null && (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate())) return null;
  return {code, year, month, day, branch: match[4], seq: match[5]};
}
