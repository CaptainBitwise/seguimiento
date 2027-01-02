// Errores junto a cada campo, en español y visibles hasta corregirlos. Sustituye el globo
// del navegador, que desaparece solo. No aplica al Cotizador ni al H107: tienen su propia validación.
const EXCLUDED = '.cz-module,#h107Form';

/** Mensaje para un campo no válido. Función pura: recibe `validity` y los datos del control. */
export function fieldMessage(validity, {name = '', type = 'text', minLength = -1, hint = ''} = {}) {
  const campo = name ? `«${name}»` : 'este campo';
  if (validity.valueMissing) {
    if (type === 'checkbox') return 'Marca esta casilla para continuar.';
    if (type === 'file') return 'Elige un archivo.';
    return type === 'select-one' ? `Elige una opción en ${campo}.` : `Completa ${campo}.`;
  }
  if (type === 'email' && validity.typeMismatch) return 'Escribe un correo completo, por ejemplo nombre@dominio.com.';
  if (validity.patternMismatch) return hint || `Revisa el formato de ${campo}.`;
  if (validity.tooShort) return `Escribe al menos ${minLength} caracteres.`;
  return `Revisa ${campo}.`;
}

const labelText = el => {
  const own = [...(el.labels?.[0]?.childNodes || [])].find(n => n.nodeType === 3 && n.textContent.trim());
  return (el.getAttribute('aria-label') || own?.textContent || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
};

function clear(el) {
  const id = el.getAttribute('aria-describedby');
  if (!id?.startsWith('field-error-')) return;
  document.getElementById(id)?.remove();
  el.removeAttribute('aria-describedby');
  el.removeAttribute('aria-invalid');
}

let sequence = 0;
function show(el) {
  clear(el);
  const note = document.createElement('small');
  note.className = 'field-error';
  note.id = `field-error-${++sequence}`;
  note.textContent = fieldMessage(el.validity, {name: labelText(el), type: el.type, minLength: el.minLength, hint: el.title});
  el.setAttribute('aria-invalid', 'true');
  el.setAttribute('aria-describedby', note.id);
  (el.closest('label') || el.parentElement).append(note);
}

export function initFieldErrors(root) {
  // `invalid` no burbujea: se escucha en captura. Se enfoca solo el primer campo con error del envío.
  let focused = false;
  root.addEventListener('invalid', event => {
    const el = event.target;
    if (el.closest(EXCLUDED)) return;
    event.preventDefault();
    show(el);
    if (focused) return;
    focused = true;
    el.focus();
    el.scrollIntoView({block: 'center'});
    setTimeout(() => { focused = false; });
  }, true);
  const recheck = event => { if (event.target.validity?.valid) clear(event.target); };
  root.addEventListener('input', recheck);
  root.addEventListener('change', recheck);
}
