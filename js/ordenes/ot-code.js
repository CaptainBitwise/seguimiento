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
// Daños (workflowdanios de GNP): AAMMDD + D + 3 dígitos.
const DANOS = /^([0-9]{2})(0[1-9]|1[0-2])([0-9]{2})(D)([0-9]{3})$/;

export const normalizeOt = value => String(value ?? '').replace(/\s+/g, '').toUpperCase();

export function parseOt(value) {
  const code = normalizeOt(value);
  const match = PATTERN.exec(code) || DANOS.exec(code);
  if (!match) return null;
  const year = 2000 + Number(match[1]);
  const monthCode = match[2]; // letra, o dos dígitos en Daños
  const month = MONTH_CODES.indexOf(monthCode) + 1 || Number(monthCode);
  const day = match[3] === undefined ? null : Number(match[3]);
  if (day !== null && (day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate())) return null;
  return {code, year, month, monthCode, day, branch: match[4], seq: match[5]};
}
