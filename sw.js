// Solo archivos públicos enumerados. Subir sw.js al final de cada versión.
const CACHE = 'seguimiento-shell-v20270102-nautilus175';
const SHELL = [
  './index.html', './offline.html', './cotizador-offline.html', './styles.css', './design-system.css', './manifest.webmanifest',
  './assets/icon-192.png', './assets/icon-512.png', './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png', './assets/aguilar-logo.png', './assets/aguilar.ico',
  './js/ui-scale.js', './js/app.js', './js/guide-videos.js', './js/guide-videos.css', './js/updates.js', './js/api.js', './js/vendor/supabase-js-2.106.1.js', './js/vendor/pdf-lib-1.17.1.esm.min.js', './js/config.js', './js/credentials.js',
  './js/domain.js', './js/field-errors.js', './js/portal-access.js', './js/caja.js', './js/signature.js',
  './js/ordenes/view.js', './js/ordenes/render.js', './js/ordenes/ot-code.js', './js/ordenes/styles.css',
  './js/cotizaciones/model.js', './js/cotizaciones/import-nautilus.js',
  './js/cotizaciones/pdf.js', './js/cotizaciones/storage.js',
  './js/h107/view.js', './js/h107/pdf.js', './js/h107/fields.js',
  './js/h107/config.js', './js/h107/styles.css',
  './js/h107/payment.js', './js/h107/payment-pdf.js', './js/h107/payment-view.js',
  './js/h107/carta-cancelacion.js',
  './js/cotizador/offline-access.js', './js/cotizador/offline-entry.js',
  './js/cotizador/view.js', './js/cotizador/consolida-ui.js', './js/cotizador/quote-ui.js', './js/cotizador/capitaliza-ahorro.js',
  './js/cotizador/products.js', './js/cotizador/coverage-rules.js', './js/cotizador/data-dotal.js', './js/cotizador/data-descuentos.js',
  './js/cotizador/profesional.js', './js/cotizador/profesional-columnas.js', './js/cotizador/trasciende-menores.js', './js/cotizador/trasciende-menores-ui.js', './js/cotizador/data-trasciende-menores.js', './js/cotizador/profesional-ui.js', './js/cotizador/data-profesional.js', './js/cotizador/profesional-format.js',
  './js/cotizador/dotal-vg-factors.js', './js/cotizador/dotal-format.js', './js/cotizador/engine.js', './js/cotizador/data.js',
  './js/cotizador/data-fumador.js', './js/cotizador/data-consolida.js', './js/cotizador/payment-forms.js',
  './js/cotizador/styles.css', './js/cotizador/access.js',
  './js/cotizador/projections.js', './js/cotizador/commercial-model.js',
  './js/cotizador/commercial-html.js', './js/cotizador/presentation.js', './js/cotizador/commercial-pdf.js',
  './js/cotizador/commercial-assets.js', './js/cotizador/projection-model.js',
  './js/cotizador/projection-catalog.js', './js/cotizador/scenario-catalog.js',
  './js/cotizador/projection-engine.js', './js/cotizador/number-format.js',
  './js/cotizador/consolida-reserves.js', './js/cotizador/consolida-reserve-factors.js',
  './js/cotizador/trasciende-vg-factors.js',
  './js/cotizador/trasciende-vg-factors-fumador.js',
  './js/cotizador/projection-pdf.js', './js/cotizador/xlsx-import.js',
  './js/cotizador/format-model.js', './js/cotizador/format-sections.js',
  './js/cotizador/con-native-format.js',
  './assets/nautilus/gnplogo.png', './assets/nautilus/proyeccion.png',
  './assets/nautilus/title-original.png', './assets/nautilus/ticket-info-original.png',
  './assets/nautilus/benefit-gradient-original.png',
  './assets/nautilus/consolida/producto14.png',
  './assets/nautilus/producto7.png', './assets/nautilus/producto10.png', './assets/nautilus/producto12.png', './assets/nautilus/producto20.png', './assets/nautilus/producto17.png',
];
const base = new URL('./', self.location.href);
// Local preview must serve files as edited; production retains its update flow.
const localPreview = ['127.0.0.1','localhost','[::1]'].includes(base.hostname);
const allowed = new Set(SHELL.map(path => new URL(path, base).href));
const index = new URL('./index.html', base).href;
const offline = new URL('./offline.html', base).href;
const offlineCotizador = new URL('./cotizador-offline.html', base).href;
function cacheable(response) {
  return response.ok && response.type === 'basic' && !response.redirected &&
    !/no-store|private/i.test(response.headers.get('Cache-Control') || '');
}
self.addEventListener('install', event => {
  // Si falta un archivo, la versión anterior permanece activa.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all([...allowed].map(async url => {
      const response = await fetch(url, {credentials:'omit', cache:'reload'});
      if (!cacheable(response)) throw new Error('Recurso público no disponible');
      await cache.put(url, response);
    }));
    // Espera la confirmación del usuario para no interrumpir formularios abiertos.
  })());
});
// El botón «Actualizar ahora» solicita la activación cuando el usuario esté listo.
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith('seguimiento-shell-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== base.origin || url.search || request.headers.has('Authorization') || request.headers.has('Range')) return;
  const target = url.href === base.href ? index : url.href;
  if (!allowed.has(target)) return;
  if (localPreview) {
    event.respondWith(fetch(request, {cache:'no-store'}).catch(async () => {
      const cached=await caches.open(CACHE);
      return request.mode==='navigate'
        ? (await cached.match(offlineCotizador)) || (await cached.match(offline)) || Response.error()
        : (await cached.match(target)) || Response.error();
    }));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Sin red, sólo se abre el Cotizador offline. Nunca se hace fallback a
    // solicitudes, perfiles o documentos privados del servidor.
    if (request.mode === 'navigate') {
      try { await fetch(request, {cache:'no-store', credentials:'omit'}); }
      catch { return (await cache.match(offlineCotizador)) || (await cache.match(offline)) || Response.error(); }
    }
    return (await cache.match(target)) || fetch(request, {credentials:'omit'});
  })());
});
