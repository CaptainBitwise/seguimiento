// Alcance del portal por agente. Módulo puro: sin DOM, sin red, sin estado,
// para que la matriz de accesos se pueda verificar en tests offline.
//
// Dos ejes independientes:
//   * permission ('completa' | 'limitada') decide SOLO el Cotizador.
//   * can_transfer / can_h107 deciden el Traspaso de cartera y el Generador H107.
//
// Quien se auto-registra en el portal nace con can_transfer y can_h107 en true
// (acceso completo). Los subagentes creados desde el dashboard nacen con ambas
// en false: ven solicitudes, Servicios de Caja y Cotizador según su permiso,
// pero no generan Traspaso de cartera ni H107.
//
// Un perfil ausente (aún sin cargar) no restringe nada, igual que antes.
export function canUse(route, profile) {
  if (!profile) return true;
  if (route === 'cotizador') return profile.permission !== 'limitada';
  if (route === 'transfer') return profile.can_transfer !== false;
  if (route === 'h107') return profile.can_h107 !== false;
  return true;
}
