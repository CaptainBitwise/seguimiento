// Movement catalog, suggested texts and contact data for the Generador H107.
// UI strings are Spanish (neutral register): this module is agent-facing.
// No personal data lives here. The coordinator number is the one already
// configured in the portal (tel:+522294502492); never invent another one.

export const SUBTITULO =
 'Realiza movimientos de tus pólizas de Vida Individual de manera sencilla. Completa los datos, descarga tu solicitud y envíala a firma digital.';

export const COORDINADOR = {
 phone: '+522294502492',
 wa: '522294502492',
 label: '229 450 2492',
};

export const PASOS = [
 {n: 1, titulo: 'Datos de la póliza'},
 {n: 2, titulo: 'Movimiento solicitado'},
 {n: 3, titulo: 'Revisión y motivo'},
 {n: 4, titulo: 'Tu H107 está listo'},
];

export const FRECUENCIAS=['Anual','Semestral','Trimestral','Mensual'];
export const PERIODICIDADES=FRECUENCIAS.flatMap(de=>FRECUENCIAS.filter(a=>a!==de).map(a=>`${de} a ${a.toLowerCase()}`));

export const MOVIMIENTOS = [
 {
  id: 'periodicidad',
  titulo: 'Cambiar periodicidad',
  desc: 'Solicita modificar la periodicidad de pago de tu póliza.',
  icono: 'periodicidad',
 },
 {
  id: 'rehabilitar',
  titulo: 'Rehabilitar póliza',
  desc: 'Solicita la revisión para rehabilitar una póliza que haya perdido vigencia.',
  icono: 'escudo',
 },
 {
  id: 'beneficiarios',
  titulo: 'Actualizar beneficiarios',
  desc: 'Agrega o modifica beneficiarios y distribuye el porcentaje de suma asegurada.',
  icono: 'personas',
 },
 {
  id: 'cancelacion',
  titulo: 'Cancelar póliza',
  desc: 'Solicita la cancelación y descarga el H107 junto con la carta que firma tu cliente.',
  icono: 'cancelar',
 },
 {
  id: 'otro',
  titulo: 'Otro movimiento',
  desc: 'Describe el cambio que necesitas solicitar.',
  icono: 'documento',
 },
];

export const NOTAS_MOVIMIENTO = {
 periodicidad:
  'El cambio de periodicidad está sujeto a las condiciones y a la autorización de GNP.',
 rehabilitar:
  'La rehabilitación está sujeta a la revisión y autorización de GNP; no implica aprobación automática.',
 beneficiarios:
  'Al continuar, el formato oficial completa el bloque Cambio de Beneficiarios de la página 3.',
 cancelacion:
  'La cancelación se atiende con el H107 y con la carta que firma el contratante: descarga ambos documentos y adjúntalos juntos.',
 otro:
  'El movimiento se describe en el apartado Otros cambios de la página 4 del formato.',
};

// Optional shortcuts inside the "Otro movimiento" card. Only "corregir nombre"
// maps to an official section of the H107, so it is the only one that touches
// a checkbox on page 4; the other two page-4 checkboxes stay untouched.
export const OTROS_TIPOS = [
 {id: '', etiqueta: 'Otro cambio (lo describes en el motivo)'},
 {id: 'corregir_nombre', etiqueta: 'Corregir nombre del Asegurado'},
];

// Guidance for the "Otro movimiento" panel: nudges the agent to state the type of
// movement (add / modify a coverage). The ISE-vs-fallecimiento limit is a GNP
// product rule supplied by the coordinator; it is descriptive, not a hard validation
// (this movement is captured as free text on page 4 of the format).
export const OTRO_MOVIMIENTO_EJEMPLOS = [
 'Añadir una cobertura nueva (por ejemplo, un agregado como el ISE).',
 'Modificar una cobertura existente (aumentar, reducir o cambiar sus condiciones).',
];
export const OTRO_MOVIMIENTO_NOTA_ISE =
 'Si agregas una cobertura como el ISE, su suma asegurada debe ser igual o menor a la cobertura básica por fallecimiento.';

export const PARENTESCO = ['Cónyuge', 'Hijo(a)', 'Padre', 'Madre', 'Hermano(a)', 'Otro'];

// Carta de cancelación: valores iniciales del formulario. El lugar lo ajusta el
// agente (ciudad de la coordinación) y el motivo se adapta a cada cliente; el
// resto de la carta (póliza, nombre, fecha) sale de los datos del H107.
export const CARTA_LUGAR_DEFECTO = 'Tuxtla Gutiérrez';
export const CARTA_MOTIVO_DEFECTO =
 'un ajuste en mi planeación financiera actual, por lo que no me es posible continuar con las aportaciones';

export const MAX_BENEFICIARIOS = 3;

export const PARENTESCO_AVISO =
 'Con más de 3 beneficiarios el formato H107 no tiene renglones disponibles: revisa el anexo o procedimiento aceptado por GNP antes de continuar.';

// Reproduced verbatim from page 2 of the official form (section II. Beneficiarios).
export const NOTA_BENEFICIARIOS =
 'Nota Importante: El Asegurado debe designar beneficiarios en forma clara y precisa, para evitar cualquier incertidumbre. La designación de beneficiarios otorga el derecho de los beneficios del seguro, por lo que no son recomendables las designaciones para que una persona cobre la Suma Asegurada y la entregue a otros.';

export const ADVERTENCIA_MENORES =
 'Advertencia: En caso que desee nombrar beneficiarios a menores de edad, no se debe señalar a un mayor de edad como representante de los menores para efecto de que, en su representación, cobre la indemnización. Lo anterior porque las legislaciones civiles previenen la forma en que debe designarse tutores, albaceas, representantes de herederos u otros cargos similares y no consideran al contrato de seguro como instrumento adecuado para tales designaciones. La designación que se hiciera de un mayor de edad como representante de menores beneficiarios, durante la minoría de edad de ellos, legalmente puede implicar que se nombra beneficiario al mayor de edad, quien en todo caso sólo tendrá una obligación moral, pues la designación que se hace de beneficiarios en un contrato de seguro le concede el derecho incondicionado de disponer de la Suma Asegurada.';

export const MOTIVO_CORREGIR_NOMBRE =
 'Solicito corregir el nombre del Asegurado conforme a la sección Corregir nombre del Asegurado del formato H107.';

// Suggested "Motivo de la solicitud" per movement. `ctx.periodicidad` adapts the
// payment-frequency pair; `ctx.otraPeriodicidad` completes the open option.
export function motivoSugerido(id, ctx = {}) {
 if (id === 'periodicidad') {
  const p = ctx.periodicidad || '';
  if (p === 'Otra periodicidad') {
   const detalle = (ctx.otraPeriodicidad || '').trim();
   return detalle
    ? `Solicito el cambio de forma de pago a la periodicidad ${detalle} para la póliza indicada.`
    : 'Solicito el cambio de forma de pago a la periodicidad indicada para la póliza señalada.';
  }
  const [de, a] = p.split(' a ');
  if (de && a) return `Solicito el cambio de forma de pago de ${de.toLowerCase()} a ${a.toLowerCase()} para la póliza indicada.`;
  return 'Solicito el cambio de forma de pago de la periodicidad indicada para la póliza señalada.';
 }
 if (id === 'rehabilitar') return 'Solicito la rehabilitación de la póliza indicada, sujeto a revisión y autorización de GNP.';
 if (id === 'beneficiarios') return 'Solicito actualizar la designación de beneficiarios conforme al apartado correspondiente.';
 if (id === 'cancelacion') return 'Solicito la cancelación de la póliza indicada; se adjunta la carta firmada por el contratante.';
 return 'Solicito el siguiente movimiento conforme al apartado de Otros cambios del formato H107: ';
}

// Short motive label used by the WhatsApp message ("...seguimiento al movimiento de X").
export function motivoCorto(data) {
 const id = data.movement;
 if (id === 'periodicidad') {
  const p = data.periodicidad || '';
  if (p === 'Otra periodicidad' && (data.otraPeriodicidad || '').trim()) return `cambio de periodicidad ${data.otraPeriodicidad.trim()}`;
  if (p && p !== 'Otra periodicidad') return `cambio de periodicidad ${p.toLowerCase()}`;
  return 'cambio de periodicidad';
 }
 if (id === 'rehabilitar') return 'rehabilitación de póliza';
 if (id === 'beneficiarios') return 'actualización de beneficiarios';
 if (id === 'cancelacion') return 'cancelación de póliza';
 if (data.otro?.tipo === 'corregir_nombre') return 'corrección del nombre del Asegurado';
 return 'otro movimiento';
}

// Exact template required by the product. Only [POLIZA] and [MOTIVO] are replaced.
export function mensajeWhatsApp({poliza, motivo}) {
 return `Hola, buen día. Te comparto el H107 firmado correspondiente a la póliza ${poliza} para dar seguimiento al movimiento de ${motivo}. Quedo atento a cualquier observación. Muchas gracias.`;
}

export function waUrl(text) {
 return `https://wa.me/${COORDINADOR.wa}?text=${encodeURIComponent(text)}`;
}

// Common guidance links to the portal's filling and submission tutorials.
export const GUIA_TITULO = 'Ahora envía tu H107 a firma digital';
export const GUIA_DESC = 'Consulta los videos de Ayuda y Guía para llenar tu H107 y enviarlo a firma digital desde la aplicación de agentes GNP.';
export const PASOS_FIRMA = [
 'Accede a tu aplicación de agentes GNP con tus credenciales.',
 'Sigue el procedimiento del video «Cómo subir el H107 en la App Intermediarios» disponible en Ayuda y Guía.',
 'Captura y revisa los datos del cliente que solicite GNP.',
 'Adjunta el H107 descargado por el canal indicado y revisa la solicitud antes de enviarla a firma.',
];
export const AVISO_FIRMA_DIGITAL = 'Los videos de llenado y envío del H107 están disponibles en Ayuda y Guía.';
export const AVISO_ENVIO =
 'Verifica que el correo electrónico y teléfono de tu cliente sean correctos antes de enviar la solicitud.';

// Share card.
export const COMPARTIR_TITULO = 'Último paso: comparte tu H107 firmado';
export const COMPARTIR_DESC =
 'Cuando tu cliente haya firmado el documento mediante GNP, comparte el H107 firmado con tu coordinador para continuar el seguimiento del movimiento.';

export const AVISO_FIRMA_PORTAL =
 'Este portal no envía ni firma documentos en GNP: la solicitud de firma se realiza directamente en tu aplicación de agentes GNP.';
