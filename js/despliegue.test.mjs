import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, resolve, relative, sep} from 'node:path';

const ROOT = new URL('../', import.meta.url);            // raíz del portal
const path = p => fileURLToPath(new URL(p, ROOT));

// Cierre de módulos alcanzable desde index.html (imports estáticos y dinámicos).
function runtimeClosure() {
  const queue = [];
  const html = readFileSync(path('index.html'), 'utf8');
  for (const m of html.matchAll(/<(?:script[^>]*\bsrc|link[^>]*\bhref)=["']([^"']+)["']/gi)) {
    if (!/^(https?:)?\/\//i.test(m[1])) queue.push(m[1].replace(/^\.\//, '').split('?')[0]);
  }
  const seen = new Set();
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const abs = resolve(path('.'), rel);
    assert.ok(existsSync(abs), `Referencia rota desde index.html: ${rel}`);
    if (!/\.(js|mjs|html|css)$/i.test(rel)) continue;
    const src = readFileSync(abs, 'utf8');
    const specs = [];
    for (const m of src.matchAll(/(?:^|[\s;}])(?:import|export)\b[\s\S]*?from\s*["']([^"']+)["']/gm)) specs.push(m[1]);
    for (const m of src.matchAll(/import\s*\(\s*["']([^"']+)["']\s*\)/g)) specs.push(m[1]);
    for (const s of specs) {
      if (!/^[^"'$}]+\.(?:js|mjs|html|css)$/i.test(s)) continue; // sólo módulos
      if (/^(https?:)?\/\//i.test(s)) continue;
      const t = (s.startsWith('./') || s.startsWith('../')
        ? relative(path('.'), resolve(path('.'), dirname(rel), s))
        : s.replace(/^\//, '')).split(sep).join('/').split('?')[0];
      if (t.startsWith('..')) throw new Error(`Import fuera del portal: ${rel} -> ${s}`);
      queue.push(t);
    }
  }
  return [...seen].filter(f => /\.(js|mjs|css)$/i.test(f)).sort();
}

const sw = readFileSync(path('sw.js'), 'utf8');
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'(\.[^']+)'/g)]
  .map(m => m[1].replace(/^\.\//, ''));

test('El service worker precachéa todos los módulos que la página carga', () => {
  const inShell = new Set(shell);
  const faltan = runtimeClosure().filter(f => !inShell.has(f));
  assert.deepEqual(faltan, [], `Sin precache (offline roto): ${faltan.join(', ')}`);
});

test('Toda entrada del SHELL existe: instalar no puede fallar', () => {
  const faltan = shell.filter(f => !existsSync(path(f)));
  assert.deepEqual(faltan, [], `SHELL referencia archivos inexistentes: ${faltan.join(', ')}`);
});

test('El paquete de publicación incluye todos los módulos de runtime', () => {
  // El ZIP lo arma package-followup.ps1; si el script está al alcance, la
  // cobertura se valida también aquí. En una copia suelta del portal se omite.
  const pkgPath = resolve(path('.'), '../aguilar-backend-supabase/scripts/package-followup.ps1');
  if (!existsSync(pkgPath)) return;
  const pkg = readFileSync(pkgPath, 'utf8');
  const allow = new Set([...pkg.match(/\$portalFiles = @\(([\s\S]*?)\)\s*\r?\n/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]));
  const dirs = [...(pkg.match(/\$portalDirs = @\(([\s\S]*?)\)\s*\r?\n/) || [, ''])[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const covered = f => allow.has(f) || dirs.some(d => f === d || f.startsWith(d + '/'));
  const faltan = runtimeClosure().filter(f => !covered(f));
  assert.deepEqual(faltan, [], `Sin entrar al ZIP de publicación: ${faltan.join(', ')}`);
});
