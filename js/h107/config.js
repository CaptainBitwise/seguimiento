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

// Carta de cancelación: el lugar lo ajusta el agente (ciudad de la
// coordinación); el resto de la carta (póliza, nombre, fecha) sale de los datos
// del H107. La carta sigue el formato del coordinador y no lleva la razón.
export const CARTA_LUGAR_DEFECTO = 'Tuxtla Gutiérrez';

// Lo que la carta pide y anexa, para explicarlo al agente antes de generarla.
export const CARTA_RESUMEN =
 'La carta solicita la cancelación, manifiesta que el cliente NO AUTORIZA nuevos cargos o domiciliaciones y pide devolver los valores disponibles a la cuenta del cargo. Tu cliente la firma y anexa su identificación oficial vigente y su estado de cuenta.';

// Razones frecuentes de cancelación. Solo redactan el motivo del H107 (tercera
// persona); son razones del cliente, no requisitos de GNP.
export const RAZONES_CANCELACION = [
 {id: 'financiera', etiqueta: 'Ajuste financiero', h107: 'por ajuste en la planeación financiera del contratante'},
 {id: 'otro_seguro', etiqueta: 'Ya tiene otro seguro', h107: 'porque el contratante ya cuenta con otro seguro de vida'},
 {id: 'necesidades', etiqueta: 'Cambiaron sus necesidades', h107: 'por cambio en las necesidades de protección del contratante'},
 {id: 'laboral', etiqueta: 'Situación laboral', h107: 'por cambio en la situación laboral del contratante'},
 {id: 'otra', etiqueta: 'Otra o prefiere no decirla', h107: 'a petición del contratante'},
];
export const RAZON_CANCELACION_DEFECTO = 'financiera';
export const razonCancelacion = id =>
 RAZONES_CANCELACION.find(r => r.id === id) || RAZONES_CANCELACION.find(r => r.id === 'otra');

export const MAX_BENEFICIARIOS = 3;

export const PARENTESCO_AVISO =
 'Con más de 3 beneficiarios el formato H107 no tiene renglones disponibles: revisa el anexo o procedimiento aceptado por GNP antes de continuar.';

// Reproduced verbatim from page 2 of the official form (section II. Beneficiarios).
export const NOTA_BENEFICIARIOS =
 'Nota Importante: El Asegurado debe designar beneficiarios en forma clara y precisa, para evitar cualquier incertidumbre. La designación de beneficiarios otorga el derecho de los beneficios del seguro, por lo que no son recomendables las designaciones para que una persona cobre la Suma Asegurada y la entregue a otros.';

export const ADVERTENCIA_MENORES =
 'Advertencia: En caso que desee nombrar beneficiarios a menores de edad, no se debe señalar a un mayor de edad como representante de los menores para efecto de que, en su representación, cobre la indemnización. Lo anterior porque las legislaciones civiles previenen la forma en que debe designarse tutores, albaceas, representantes de herederos u otros cargos similares y no consideran al contrato de seguro como instrumento adecuado para tales designaciones. La designación que se hiciera de un mayor de edad como representante de menores beneficiarios, durante la minoría de edad de ellos, legalmente puede implicar que se nombra beneficiario al mayor de edad, quien en todo caso sólo tendrá una obligación moral, pues la designación que se hace de beneficiarios en un contrato de seguro le concede el derecho incondicionado de disponer de la Suma Asegurada.';

const limpio = v => String(v ?? '').trim().replace(/\s+/g, ' ');
const conPunto = t => (!t || /[.!?:;]$/.test(t) ? t : `${t}.`);

/**
 * Suggested "Motivo de la solicitud" texts, richest first. Page 4 only has two
 * lines (~200 characters, and a payment-form note may be appended), so every
 * movement offers a detailed version and shorter fallbacks; `motivoSugerido`
 * picks the first one that fits. Texts state what the client requests and
 * never promise a GNP outcome or invent a requirement.
 * ctx: {periodicidad, otraPeriodicidad, beneficiarios, nombreCorregido,
 *       otroTexto, otroTipo, razonCancelacion}
 */
export function opcionesMotivo(id, ctx = {}) {
 if (id === 'periodicidad') {
  const p = ctx.periodicidad || '';
  const [de, a] = p.split(' a ');
  const detalle = limpio(ctx.otraPeriodicidad);
  const cambio = p === 'Otra periodicidad'
   ? (detalle ? `a la periodicidad ${detalle}` : 'a la periodicidad indicada')
   : de && a ? `de ${de.toLowerCase()} a ${a.toLowerCase()}` : 'a la periodicidad indicada';
  return [
   `Solicito cambiar la forma de pago de la póliza ${cambio}, conservando las coberturas y sumas aseguradas vigentes.`,
   `Solicito cambiar la forma de pago de la póliza ${cambio}, sin modificar coberturas.`,
   `Solicito cambiar la forma de pago ${cambio}.`,
  ];
 }
 if (id === 'rehabilitar') {
  return [
   'Solicito la rehabilitación de la póliza para restablecer su vigencia con las mismas coberturas; cubriré las primas pendientes y los requisitos que GNP indique.',
   'Solicito la rehabilitación de la póliza; cubriré las primas pendientes y los requisitos que GNP indique.',
   'Solicito la rehabilitación de la póliza, sujeta a la revisión de GNP.',
  ];
 }
 if (id === 'beneficiarios') {
  const n = Number(ctx.beneficiarios) || 0;
  const quienes = n > 1 ? `a las ${n} personas indicadas` : 'a la persona indicada';
  return [
   `Revoco la designación de beneficiarios anterior y designo ${quienes} en el apartado Cambio de Beneficiarios, con el 100% de la suma asegurada.`,
   `Revoco la designación anterior y designo como beneficiarios ${quienes} en el apartado Cambio de Beneficiarios.`,
   'Solicito actualizar los beneficiarios conforme al apartado Cambio de Beneficiarios.',
  ];
 }
 if (id === 'cancelacion') {
  const razon = razonCancelacion(ctx.razonCancelacion).h107;
  // Mirrors the letter: no new charges, refund to the charged account, and its
  // three attachments.
  return [
   `Solicito la cancelación de la póliza ${razon}, sin nuevos cargos, y la devolución de valores disponibles a la cuenta del cargo. Se adjunta carta firmada.`,
   `Solicito la cancelación de la póliza ${razon}. Se adjunta carta firmada, identificación oficial y estado de cuenta.`,
   `Solicito la cancelación de la póliza ${razon}. Se adjunta carta de cancelación firmada.`,
   'Solicito la cancelación de la póliza. Se adjunta carta firmada, identificación oficial y estado de cuenta.',
  ];
 }
 if (ctx.otroTipo === 'corregir_nombre') {
  const nombre = limpio(ctx.nombreCorregido);
  return [
   ...(nombre ? [`Solicito corregir el nombre del Asegurado para que coincida con su identificación oficial; el nombre correcto es ${conPunto(nombre)}`] : []),
   'Solicito corregir el nombre del Asegurado para que coincida con su identificación oficial, conforme a la sección Corregir nombre del Asegurado.',
   'Solicito corregir el nombre del Asegurado conforme a su identificación oficial.',
  ];
 }
 // Otro movimiento: the agent's own description is the motive. A short lead-in
 // keeps almost the whole budget for it.
 const detalle = limpio(ctx.otroTexto);
 if (!detalle) return ['Solicito el siguiente movimiento en la póliza: '];
 const frase = conPunto(detalle.charAt(0).toLowerCase() + detalle.slice(1));
 return [`Solicito el siguiente movimiento en la póliza: ${frase}`, `Solicito: ${frase}`];
}

/** First suggestion that `cabe(text)` accepts; the shortest one otherwise. */
export function motivoSugerido(id, ctx = {}, cabe = () => true) {
 const opciones = opcionesMotivo(id, ctx);
 return opciones.find(t => cabe(t)) || opciones.at(-1);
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
// A cancellation is not signed digitally: the client signs the letter, so the
// message names both documents instead of a "signed H107".
export function mensajeWhatsApp({poliza, motivo, cancelacion = false}) {
 if (cancelacion) {
  return `Hola, buen día. Te comparto el H107 y la carta de cancelación firmada por el contratante de la póliza ${poliza} para dar seguimiento a su cancelación. Quedo atento a cualquier observación. Muchas gracias.`;
 }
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
