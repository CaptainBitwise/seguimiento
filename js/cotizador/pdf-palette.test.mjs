import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Paleta medida en los PDF de Nautilus de referencia (Descargas):
// TRASCIENDE H41 P100 PL10.pdf y SANDRA-TRASCIENDE-P100-PL10.pdf.
// Todo color fuera de este conjunto es un color propio y rompe la fidelidad.
const NAUTILUS = new Set([
  '#000000', '#FFFFFF', '#333333', '#F5F5F5', '#BDBDBD',
  '#004681', '#FE7007', '#CCCCCC', '#A6A6A6',
]);

const BUILDERS = ['./projection-pdf.js', '../cotizaciones/pdf.js'];

const toHex = (r, g, b) => '#' + [r, g, b]
  .map(v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0').toUpperCase())
  .join('');

async function source(file) {
  return readFile(new URL(file, import.meta.url), 'utf8');
}

for (const file of BUILDERS) {
  test(`los colores de ${file} pertenecen sólo a la paleta de Nautilus`, async () => {
    const code = await source(file);
    const found = [...code.matchAll(/rgb\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/g)]
      .map(m => toHex(+m[1], +m[2], +m[3]));
    assert.ok(found.length > 0, 'el generador debe declarar sus colores con rgb()');
    const foreign = [...new Set(found.filter(h => !NAUTILUS.has(h)))];
    assert.deepEqual(foreign, [], `colores ajenos a Nautilus: ${foreign.join(', ')}`);
  });

  test(`${file} no imprime la marca de la empresa en la hoja`, async () => {
    const code = await source(file);
    assert.equal(/drawText\('AGUILAR/.test(code), false,
      'Nautilus no lleva banda de encabezado con el nombre de la empresa');
  });
}
