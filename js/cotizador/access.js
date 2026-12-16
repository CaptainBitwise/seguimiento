// Huella del data.js entregado; regenerar al publicar catálogos nuevos.
export const CATALOG_VERSION = 'c3bcb02c0172176da3d7a38d5060954c49b46cb1c893e020e94cacda6cdaddc1';
const messages = {
 pending_update: 'Cotizador bloqueado: falta registrar la actualización mensual del catálogo en el dashboard.',
 pending_approval: 'Cotizador bloqueado: el administrador debe verificar las cotizaciones y confirmar que funcionan.',
 catalog_mismatch: 'El catálogo de esta página no coincide con el autorizado. Recarga la página o avisa al administrador.',
 permission_denied: 'Tu cuenta tiene permiso limitado: el Cotizador requiere permiso completo. Pídelo al administrador.',
 unavailable: 'No se pudo verificar la autorización del cotizador. Revisa la conexión y vuelve a intentar.',
};

export function validateAccess(data, version = CATALOG_VERSION) {
 const now = Date.parse(data?.server_now), expires = Date.parse(data?.expires_at);
 const valid = data?.allowed === true && data?.reason === 'approved'
  && data.catalog_version === version && Number.isFinite(now) && Number.isFinite(expires)
  && expires > now && expires - now <= 32 * 86400000;
 const reason = valid ? 'approved' : data?.catalog_version && data.catalog_version !== version
  ? 'catalog_mismatch' : messages[data?.reason] ? data.reason : 'unavailable';
 return {...data, allowed: valid, reason, message: valid ? '' : messages[reason],
  // Usa esta duración con performance.now()/temporizador, no con el reloj del usuario.
  expires_in_ms: valid ? expires - now : 0};
}

export async function checkCotizadorAccess(client) {
 try {
  const db = client || (await import('../api.js')).db;
  const started = performance.now();
  const {data, error} = await db.rpc('cotizador_control', {
   action: 'status', payload: {catalog_version: CATALOG_VERSION},
  });
  if (error) throw error;
  const result = validateAccess(data);
  // Descuenta toda la ida/vuelta; una respuesta lenta nunca extiende la vigencia.
  result.expires_in_ms = Math.max(0, result.expires_in_ms - (performance.now() - started));
  return result.allowed && result.expires_in_ms <= 0 ? validateAccess(null) : result;
 } catch {
  return validateAccess(null);
 }
}

export async function assertCotizadorAccess(client) {
 const result = await checkCotizadorAccess(client);
 if (!result.allowed) throw new Error(result.message);
 return result;
}
