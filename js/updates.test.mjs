import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const file = relative => readFileSync(new URL(relative, import.meta.url),'utf8');
const html = file('../index.html');
const app = file('./app.js');
const updates = file('./updates.js');
const sw = file('../sw.js');
const styles = file('../styles.css');

test('El aviso de actualización tiene acción visible, accesible y persistente',()=>{
  assert.match(html, /id="app-update"[^>]*hidden/);
  assert.match(html, /id="app-update-button"[^>]*>Actualizar ahora/);
  assert.match(html, /id="app-update-detail"/);
  assert.match(html, /src="\.\/js\/updates\.js"/);
  assert.match(styles, /\.app-update\{/);
  assert.match(updates, /banner\.hidden = false/);
  assert.doesNotMatch(app, /Cierra las pestañas del portal y vuelve a abrirlo/);
});

test('La nueva versión se aplica por mensaje SW y recarga al tomar el control',()=>{
  assert.match(updates, /waiting\.postMessage\(\{type: 'SKIP_WAITING'\}\)/);
  assert.match(sw, /event\.data\?\.type === 'SKIP_WAITING'/);
  assert.match(sw, /event\.waitUntil\(self\.skipWaiting\(\)\)/);
  assert.match(updates, /addEventListener\('controllerchange'/);
  assert.match(updates, /window\.location\.reload\(\)/);
  assert.match(sw, /'\.\/js\/updates\.js'/);
  assert.match(sw, /const CACHE = 'seguimiento-shell-v[0-9]{8}-[a-z0-9-]+'/);
});

test('La detección se activa también al volver a la pestaña y periódicamente',()=>{
  assert.match(updates, /addEventListener\('updatefound'/);
  assert.match(updates, /document\.addEventListener\('visibilitychange'/);
  assert.match(updates, /window\.addEventListener\('focus'/);
  assert.match(updates, /setInterval\(\(\) => void checkForUpdates\(\), 3 \* 60 \* 1000\)/);
  assert.match(updates, /updateViaCache: 'none'/);
});
