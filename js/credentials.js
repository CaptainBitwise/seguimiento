// Acceso al portal por CUA.
//
// Supabase Auth identifica a cada usuario por un correo. Las cuentas de agentes
// usan su CUA para ingresar; derivamos un identificador sintético y estable a
// partir del CUA. El dominio `.invalid` está reservado por la RFC 2606: el
// proveedor de correo nunca intenta entregar nada a esas direcciones.
//
// El módulo es puro (sin DOM) para poder probarlo con Deno.
export const DOMINIO_SINTETICO = 'cuas.aguilar-asociados.invalid';

// Inyectivo: solo [a-z0-9+-] pasan tal cual; cualquier otro código de unidad se
// codifica como `_hh`. El guion bajo también se codifica, así que dos CUA
// distintos nunca producen el mismo identificador. Se pasa a minúsculas porque
// el CUA se compara sin distinguir mayúsculas, igual que el índice único de
// agent_profiles (lower(cua)).
export function emailDeCua(cua) {
  const base = String(cua ?? '').trim().toLowerCase();
  if (!base) return '';
  const local = base.replace(/[^a-z0-9+-]/g, (ch) => '_' + ch.charCodeAt(0).toString(16).padStart(2, '0'));
  return `${local}@${DOMINIO_SINTETICO}`;
}

// Normaliza un correo de contacto real (no sintético): minúsculas y sin espacios.
// Se usa para guardar el correo del agente en el perfil de forma consistente.
// Devuelve cadena vacía si el valor queda sin contenido.
export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function validateContactEmail(value) {
  const email = normalizeEmail(value);
  if (email && (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(email) || email.endsWith('@' + DOMINIO_SINTETICO))) {
    throw new Error('Captura un correo de contacto válido o deja el campo vacío.');
  }
  return email;
}

// Un valor con `@` ya es un correo: es el caso del administrador, que sí tiene
// correo real y entra con él. Todo lo demás se trata como CUA.
export function esCorreo(valor) {
  return String(valor ?? '').includes('@');
}

// Como esCorreo, pero descarta los identificadores sintéticos que derivan del
// CUA: esos no son correos del agente y no deben mostrarse ni usarse.
export function esCorreoReal(valor) {
  const v = String(valor ?? '').trim().toLowerCase();
  return esCorreo(v) && !v.endsWith('@' + DOMINIO_SINTETICO);
}

// Lo que se escribe en "CUA o correo" -> correo con el que se autentica.
export function identificadorDeAcceso(valor) {
  const v = String(valor ?? '').trim();
  return esCorreo(v) ? v : emailDeCua(v);
}
