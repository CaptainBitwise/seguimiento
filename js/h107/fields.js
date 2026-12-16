// Verified field map for the official GNP H107 template.
// Source: backend plantillas/h107/h107-formato-original.pdf, served from private Supabase Storage.
// Coordinates/sizes are in PDF points, measured with pdf-lib; budgets were
// computed with Helvetica metrics (mixed-case reference string) as
//   maxChars      -> length that fits at the preferred font size (warning)
//   hardMaxChars  -> length that still fits at the minimum font size (error)
// Nothing is ever truncated: pdf.js refuses to write a value that does not fit.

export const H107_FIELDS = {
 // --- Page 1: Datos del Contratante persona física -------------------------
 poliza: {
  name: 'Text87', page: 1, type: 'Tx', w: 79.1, h: 29.2,
  fontSize: 12, minFontSize: 9, maxChars: 11, hardMaxChars: 15,
  meaning: 'Número de póliza',
 },
 fecha: {
  name: 'Text88', page: 1, type: 'Tx', w: 91.7, h: 18.4,
  fontSize: 12, minFontSize: 9, maxChars: 13, hardMaxChars: 17,
  meaning: 'Fecha de solicitud (DDMMAAAA)',
 },
 contratanteNombre: {
  name: 'Apellido paterno Apellido materno Nombres', page: 1, type: 'Tx', w: 350.7, h: 19.9,
  fontSize: 13, minFontSize: 9, maxChars: 47, hardMaxChars: 68,
  meaning: 'Nombre del contratante',
 },
 sexoF: {name: 'Check Box37', page: 1, type: 'Btn', w: 8.9, h: 7.9, meaning: 'Sexo al nacer: F (casilla superior)'},
 sexoM: {name: 'Check Box38', page: 1, type: 'Btn', w: 9.4, h: 8.9, meaning: 'Sexo al nacer: M (casilla inferior)'},
 gobiernoSi: {name: 'Check Box39', page: 1, type: 'Btn', w: 8.4, h: 9.4, meaning: 'Cargo gubernamental: Sí (casilla izquierda)'},
 gobiernoNo: {name: 'Check Box40', page: 1, type: 'Btn', w: 9.9, h: 9.4, meaning: 'Cargo gubernamental: No (casilla derecha)'},
 cargoDependencia: {
  name: 'Text89', page: 1, type: 'Tx', w: 351.4, h: 19.7,
  fontSize: 12, minFontSize: 9, maxChars: 51, hardMaxChars: 68,
  meaning: 'Cargo y dependencia gubernamental',
 },

 // --- Page 3: Cambio de Beneficiarios (3 renglones) -----------------------
 benNombre: [
  {name: 'Text98', page: 3, type: 'Tx', w: 316.4, h: 18.1, fontSize: 12, minFontSize: 9, maxChars: 46, hardMaxChars: 61, meaning: 'Beneficiario 1: nombre'},
  {name: 'Text99', page: 3, type: 'Tx', w: 316.3, h: 16.0, fontSize: 12, minFontSize: 9, maxChars: 45, hardMaxChars: 61, meaning: 'Beneficiario 2: nombre'},
  {name: 'Text100', page: 3, type: 'Tx', w: 315.9, h: 18.3, fontSize: 12, minFontSize: 9, maxChars: 45, hardMaxChars: 61, meaning: 'Beneficiario 3: nombre'},
 ],
 benParentesco: [
  {name: 'Parentesco1', page: 3, type: 'Tx', w: 77.9, h: 18.5, fontSize: 12, minFontSize: 9, maxChars: 11, hardMaxChars: 14, meaning: 'Beneficiario 1: parentesco'},
  {name: 'Parentesco2', page: 3, type: 'Tx', w: 77.9, h: 16.1, fontSize: 12, minFontSize: 9, maxChars: 11, hardMaxChars: 14, meaning: 'Beneficiario 2: parentesco'},
  {name: 'Parentesco3', page: 3, type: 'Tx', w: 78.4, h: 18.0, fontSize: 12, minFontSize: 9, maxChars: 11, hardMaxChars: 14, meaning: 'Beneficiario 3: parentesco'},
 ],
 benPorcentaje: [
  {name: 'Text101', page: 3, type: 'Tx', w: 60.5, h: 17.9, fontSize: 12, minFontSize: 9, maxChars: 8, hardMaxChars: 11, meaning: 'Beneficiario 1: porcentaje'},
  {name: 'Text102', page: 3, type: 'Tx', w: 60.0, h: 16.2, fontSize: 12, minFontSize: 9, maxChars: 8, hardMaxChars: 11, meaning: 'Beneficiario 2: porcentaje'},
  {name: 'Text103', page: 3, type: 'Tx', w: 60.2, h: 17.8, fontSize: 12, minFontSize: 9, maxChars: 8, hardMaxChars: 11, meaning: 'Beneficiario 3: porcentaje'},
 ],
 benFecha: [
  {name: 'Texto58', page: 3, type: 'Tx', w: 85.5, h: 12.7, fontSize: 12, minFontSize: 8, maxChars: 12, hardMaxChars: 18, meaning: 'Beneficiario 1: fecha de nacimiento'},
  {name: 'Texto59', page: 3, type: 'Tx', w: 85.5, h: 10.0, fontSize: 12, minFontSize: 8, maxChars: 12, hardMaxChars: 18, meaning: 'Beneficiario 2: fecha de nacimiento'},
  {name: 'Texto60', page: 3, type: 'Tx', w: 86.8, h: 10.5, fontSize: 12, minFontSize: 8, maxChars: 12, hardMaxChars: 18, meaning: 'Beneficiario 3: fecha de nacimiento'},
 ],
 // Domicilio de los Beneficiarios (Text107/108/109) stays empty by design.

 // --- Page 4: IV. Otros cambios -------------------------------------------
 motivo1: {
  name: 'Otros cambios 1', page: 4, type: 'Tx', w: 546.8, h: 13.8,
  fontSize: 9, minFontSize: 9, maxChars: 106, hardMaxChars: 106,
  meaning: 'Motivo de la solicitud (renglón 1)',
 },
 motivo2: {
  name: 'Otros cambios 2', page: 4, type: 'Tx', w: 546.8, h: 14.8,
  fontSize: 10, minFontSize: 10, maxChars: 95, hardMaxChars: 95,
  meaning: 'Motivo de la solicitud (renglón 2)',
 },
 corregirNombreCheck: {name: 'Corregir nombre del Asegurado El nombre es', page: 4, type: 'Btn', w: 9.4, h: 9.4, meaning: 'Corregir nombre del Asegurado'},
 corregirNombreLinea: {
  name: 'undefined_37', page: 4, type: 'Tx', w: 345.3, h: 13.0,
  fontSize: 8, minFontSize: 7, maxChars: 75, hardMaxChars: 86,
  meaning: 'Nombre corregido del Asegurado',
 },
 // toggle_1 (Comprobación de edad) y Reconsideración de extraprima no se marcan.

 // --- Page 5: Datos del Agente --------------------------------------------
 agenteClave: {
  name: 'Text124', page: 5, type: 'Tx', w: 76.8, h: 23.1,
  fontSize: 12, minFontSize: 9, maxChars: 10, hardMaxChars: 14,
  meaning: 'Clave del agente',
 },
 agenteZona: {
  name: 'Text123', page: 5, type: 'Tx', w: 85.2, h: 24.4,
  fontSize: 12, minFontSize: 9, maxChars: 12, hardMaxChars: 16,
  meaning: 'Zona del agente',
 },
 agenteNombre: {
  name: 'Text122', page: 5, type: 'Tx', w: 267.4, h: 23.9,
  fontSize: 12, minFontSize: 9, maxChars: 38, hardMaxChars: 51,
  meaning: 'Nombre completo del agente',
 },
};

// The two real "Otros cambios" lines. pdf.js measures with these budgets; the
// view measures with canvas measureText using the same widths and sizes.
// width = field width - padding (1pt per side) as used by pdf-lib's layout.
export const MOTIVO_LINEAS = [
 {key: 'motivo1', name: 'Otros cambios 1', width: H107_FIELDS.motivo1.w - 2, size: H107_FIELDS.motivo1.fontSize},
 {key: 'motivo2', name: 'Otros cambios 2', width: H107_FIELDS.motivo2.w - 2, size: H107_FIELDS.motivo2.fontSize},
];

// Combined approximate budget used only for early warnings in validateH107();
// the authoritative check is the exact measurement of splitTwoLines().
export const MOTIVO_MAX_CHARS = H107_FIELDS.motivo1.maxChars + H107_FIELDS.motivo2.maxChars;

// Signature fields: never touched, never flattened, never regenerated.
export const SIGNATURE_FIELDS = ['Signature117', 'Signature118', 'Signature119', 'Signature120', 'Signature121'];

// Every field this module is allowed to write (documentation + assertions).
export const WRITABLE_FIELDS = [
 H107_FIELDS.poliza.name,
 H107_FIELDS.fecha.name,
 H107_FIELDS.contratanteNombre.name,
 H107_FIELDS.sexoF.name,
 H107_FIELDS.sexoM.name,
 H107_FIELDS.gobiernoSi.name,
 H107_FIELDS.gobiernoNo.name,
 H107_FIELDS.cargoDependencia.name,
 ...H107_FIELDS.benNombre.map(f => f.name),
 ...H107_FIELDS.benParentesco.map(f => f.name),
 ...H107_FIELDS.benPorcentaje.map(f => f.name),
 ...H107_FIELDS.benFecha.map(f => f.name),
 H107_FIELDS.motivo1.name,
 H107_FIELDS.motivo2.name,
 H107_FIELDS.corregirNombreCheck.name,
 H107_FIELDS.corregirNombreLinea.name,
 H107_FIELDS.agenteClave.name,
 H107_FIELDS.agenteZona.name,
 H107_FIELDS.agenteNombre.name,
];
