// Libraries are served by the portal (no CDN) and the CSP only allows 'self'
// scripts. These tests pin the vendored bytes, keep the <meta> policy and the
// .htaccess header identical, and prove pdf-lib really loads from js/vendor/.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = p => readFileSync(join(root, p), 'utf8');
const sha256 = p => createHash('sha256').update(readFileSync(join(root, p))).digest('hex');

test('Las librerías locales coinciden con la huella registrada', () => {
  const readme = read('js/vendor/README.md');
  for (const file of ['supabase-js-2.106.1.js', 'pdf-lib-1.17.1.esm.min.js']) {
    const row = readme.split('\n').find(l => l.includes(`\`${file}\``));
    assert.ok(row, `${file} está documentado`);
    assert.ok(row.includes(sha256(`js/vendor/${file}`)), `${file}: la huella del README coincide con el archivo`);
    const src = read(`js/vendor/${file}`);
    assert.ok(!/\beval\(|new Function/.test(src), `${file}: sin eval (la CSP lo bloquea)`);
    assert.ok(!/sourceMappingURL/.test(src), `${file}: sin mapas que no se publican`);
  }
});

const walk = dir => readdirSync(join(root, dir)).flatMap(name => {
  const rel = `${dir}/${name}`;
  if (['.git', 'node_modules', 'vendor'].includes(name)) return [];
  return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
});

test('Ningún script del portal se carga desde un CDN', () => {
  const sources = walk('js').filter(f => /\.(m?js)$/.test(f) && !f.endsWith('.test.mjs'));
  for (const file of [...sources, 'index.html', 'cotizador-offline.html', 'offline.html', 'sw.js']) {
    assert.ok(!/https:\/\/(esm\.sh|cdn\.|unpkg|jsdelivr)/.test(read(file)), `${file} no importa de un CDN`);
  }
  assert.match(read('js/api.js'), /from '\.\/vendor\/supabase-js-2\.106\.1\.js'/);
  assert.match(read('sw.js'), /'\.\/js\/vendor\/supabase-js-2\.106\.1\.js'/, 'el SDK queda en el shell, igual que api.js');
});

const metaCsp = file => read(file).match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];

test('La CSP de las páginas HTML es la misma que la cabecera de .htaccess', () => {
  const header = read('.htaccess').match(/Content-Security-Policy "([^"]+)"/)[1];
  for (const file of ['index.html', 'cotizador-offline.html', 'offline.html']) {
    const meta = metaCsp(file);
    assert.ok(meta, `${file} declara la CSP en <meta>`);
    assert.equal(`${meta}; frame-ancestors 'none'`, header, `${file}: misma política que .htaccess`);
    assert.ok(read(file).indexOf('Content-Security-Policy') < read(file).search(/<(script|link|style)\b/),
      `${file}: la meta va antes de cualquier recurso`);
  }
  const policy = metaCsp('index.html');
  assert.match(policy, /script-src 'self';/, 'solo scripts del portal');
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /base-uri 'self'/);
});

test('La carta de cancelación se genera con la pdf-lib local', async () => {
  const {buildCarta} = await import('../h107/carta-cancelacion.js');
  const bytes = await buildCarta({data: {poliza: '1234567890', fecha: '2026-12-26', cartaLugar: 'Tuxtla Gutiérrez',
    contratante: {nombres: 'Ana', paterno: 'Prueba', materno: 'Ficticia'}}});
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 5)), '%PDF-');
  const {PDFDocument} = await import('./pdf-lib-1.17.1.esm.min.js');
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1, 'la carta ocupa una sola hoja');
});
