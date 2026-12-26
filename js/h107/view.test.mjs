// The generated H107 must reach the device even where `<a download>` on a
// blob URL is unreliable (Safari iOS): share sheet first, download second.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const view = readFileSync(new URL('./view.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');

test('La descarga ofrece primero la hoja de compartir y conserva el respaldo clásico', () => {
  assert.match(view, /async function descargar\(payment=false\)/);
  assert.match(view, /navigator\.canShare\(\{files: \[file\]\}\)/, 'Safari iOS recibe el PDF como archivo');
  assert.match(view, /await navigator\.share\(\{files: \[file\]/);
  assert.match(view, /err\?\.name === 'AbortError'/, 'cancelar la hoja no es un error');
  assert.match(view, /'download' in a/, 'sin download se abre en otra pestaña');
  // La descarga clásica sigue disponible para escritorio.
  assert.match(view, /a\.download = nombre/);
});

test('La generación sigue midiendo el motivo y nombrando el archivo con pdf.js', () => {
  assert.match(view, /validateH107\(snapshot, \{measure\}\)/);
  assert.match(view, /safeFileName\(s\.poliza\)/);
  assert.match(sw, /'\.\/js\/h107\/pdf\.js'/, 'el módulo validador vive en el shell');
  assert.match(sw, /const CACHE = 'seguimiento-shell-v[0-9]{8}-[a-z0-9-]+'/);
});

test('En iPhone la hoja de compartir abre directo desde el toque', () => {
  const compartir = view.slice(view.indexOf('async function compartir()'), view.indexOf('function actualizarSugerencia()'));
  assert.ok(!/confirm\(/.test(compartir), 'sin confirm() antes de navigator.share: Safari pierde el gesto del usuario');
  assert.match(compartir, /s\.waRespaldo = url/, 'si falla, se ofrece un enlace de WhatsApp que el agente toca');
  assert.match(view, /navigator\.share\(\{files: \[file\], title: texto \|\| nombre\}\)/,
    'la descarga comparte solo el PDF, sin un .txt extra al guardar en Archivos');
});
