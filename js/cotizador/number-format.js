// Formato compartido de la tabla de proyección (solo presentación; nunca
// altera el valor financiero). Criterio único usado por el PDF
// (projection-pdf.js) y por la vista previa (projections.js):
//   - importes en pesos: "$15,096" (es-MX, sin decimales, ceros como "$0")
//   - enteros (Año, Edad, Prorrogado): sin separadores ni símbolos
//   - porcentajes con etiqueta "%": entero con "%", p. ej. "26%"
const money = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const ENTEROS = new Set(['año', 'años', 'edad', 'prorrogado']);

function texto(v) {
  return String(v ?? '').trim();
}

// Número estricto: sólo cifras con símbolo opcional, separadores de miles y
// % opcional. Texto que no es cifra («—», etiquetas, valores sintéticos) pasa
// sin cambios: el formato nunca reescribe lo que no reconoce.
function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = texto(v);
  if (s.endsWith('%')) s = s.slice(0, -1);
  if (s.startsWith('$')) s = s.slice(1);
  if (!/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^-?\d+(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/**
 * Formatea una celda de la tabla de proyección según su etiqueta de columna.
 * Los valores no numéricos (texto vacío, encabezados) pasan sin cambios.
 */
export function formatProjectionCell(label, value) {
  const l = texto(label).toLowerCase();
  const n = num(value);
  if (n === null) return texto(value);
  if (l.startsWith('%')) return `${Math.round(n)}%`;
  if (ENTEROS.has(l)) return String(Math.round(n));
  return money.format(n);
}
