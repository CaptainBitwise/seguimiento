// Actualizaciones del portal (PWA). No toca sesión, formularios ni datos privados.
// Subir sw.js AL FINAL en cada publicación y cambiar CACHE en sw.js.
const banner = document.getElementById('app-update');
const button = document.getElementById('app-update-button');
const title = document.getElementById('app-update-title');
const detail = document.getElementById('app-update-detail');

if ('serviceWorker' in navigator && banner && button && title && detail) {
  const serviceWorker = navigator.serviceWorker;
  let wasControlled = Boolean(serviceWorker.controller);
  let registration = null;
  let readyToReload = false;
  let applyingUpdate = false;
  let reloading = false;
  let checking = false;
  let lastCheck = 0;
  let activationTimeout = null;

  function showUpdate(activatedElsewhere = false) {
    if (applyingUpdate || reloading) return;
    readyToReload = activatedElsewhere;
    title.textContent = activatedElsewhere
      ? 'Actualización lista para usar'
      : 'Nueva versión disponible';
    detail.textContent = 'Guarda lo que estés capturando y pulsa el botón para actualizar el portal.';
    button.textContent = 'Actualizar ahora';
    button.disabled = false;
    banner.hidden = false;
  }

  function showWaitingUpdate() {
    if (registration?.waiting && serviceWorker.controller) showUpdate();
  }

  function reloadWithNewWorker() {
    if (reloading) return;
    reloading = true;
    if (activationTimeout !== null) clearTimeout(activationTimeout);
    window.location.reload();
  }

  // La nueva SW toma el control sin que el usuario tenga que hacer Ctrl+F5.
  // En otras pestañas, cuando un compañero activa la nueva SW, mostramos
  // también el botón para que el usuario decida cuándo recargar su formulario.
  serviceWorker.addEventListener('controllerchange', () => {
    const previouslyControlled = wasControlled;
    wasControlled = Boolean(serviceWorker.controller);
    if (applyingUpdate) reloadWithNewWorker();
    else if (previouslyControlled) showUpdate(true);
  });

  button.addEventListener('click', () => {
    if (applyingUpdate || reloading) return;
    if (readyToReload) {
      reloadWithNewWorker();
      return;
    }
    const waiting = registration?.waiting;
    if (!waiting) {
      detail.textContent = 'Comprobando la actualización. Intenta nuevamente en un momento.';
      void checkForUpdates(true);
      return;
    }
    applyingUpdate = true;
    button.disabled = true;
    button.textContent = 'Actualizando…';
    detail.textContent = 'Aplicando la versión nueva. La página se recargará automáticamente.';
    try {
      waiting.postMessage({type: 'SKIP_WAITING'});
      activationTimeout = setTimeout(() => {
        if (reloading) return;
        applyingUpdate = false;
        button.disabled = false;
        button.textContent = 'Reintentar actualización';
        detail.textContent = 'La actualización no respondió. Pulsa para volver a intentarlo.';
      }, 12000);
    } catch {
      applyingUpdate = false;
      button.disabled = false;
      button.textContent = 'Reintentar actualización';
      detail.textContent = 'No fue posible iniciar la actualización. Intenta nuevamente.';
    }
  });

  function observeInstallingWorker() {
    const installing = registration?.installing;
    if (!installing) return;
    const onStateChange = () => {
      if (installing.state === 'installed') {
        showWaitingUpdate();
        // Algunos navegadores exponen registration.waiting al terminar este evento.
        setTimeout(showWaitingUpdate, 0);
      }
    };
    installing.addEventListener('statechange', onStateChange);
    onStateChange();
  }

  async function checkForUpdates(force = false) {
    if (!registration || checking || navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - lastCheck < 30000) return;
    lastCheck = now;
    checking = true;
    try {
      await registration.update();
      showWaitingUpdate();
    } catch {
      // Si hay problemas de red, conservamos la versión funcional en caché.
    } finally {
      checking = false;
    }
  }

  serviceWorker.register('./sw.js', {updateViaCache: 'none'}).then(reg => {
    registration = reg;
    showWaitingUpdate();
    reg.addEventListener('updatefound', observeInstallingWorker);
    observeInstallingWorker();
    void checkForUpdates(true);
    // Un portal abierto durante horas también detecta nuevas publicaciones.
    setInterval(() => void checkForUpdates(), 3 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void checkForUpdates();
    });
    window.addEventListener('focus', () => void checkForUpdates());
    window.addEventListener('online', () => void checkForUpdates(true));
  }).catch(error => {
    console.warn('No fue posible preparar las actualizaciones del portal.', error);
  });
}
