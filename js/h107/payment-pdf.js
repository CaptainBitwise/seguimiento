import {normalizePayment,validatePayment,paymentIncluded} from './payment.js';
import {formatFecha} from './pdf.js';
const PDF_LIB='../vendor/pdf-lib-1.17.1.esm.min.js'; // servida por el portal, sin CDN

// Field names and rectangles verified against the two user-supplied originals.
export const PAYMENT_FIELDS={
 debito:{
  poliza:'No de Pólizas sólo en caso de que ya haya sido emitida',
  contratante:'Nombre del contratanteasegurado como se registra en la solicitud',
  titular:'Nombre del cuentahabiente en caso de ser diferente al contratanteasegurado',
  parentesco:'Parentesco con el Asegurado',agente:'Texto2',
 },
 credito:{
  poliza:'No de póliza En caso de que la póliza haya sido emitida',
  contratante:'Nombre del contratanteasegurado',
  titular:'Nombre del tarjetahabiente en caso de ser diferente al contratanteasegurado',
  parentesco:'Relación con el contratanteasegurado',agente:'Nombre del agente',
 },
};
export async function buildPaymentPdf({templateBytes,data}){
 const errors=validatePayment(data);
 if(!paymentIncluded(data)||errors.length)throw new Error(errors[0]||'No se solicitó un formato de cobro.');
 if(!formatFecha(data.fecha)||!String(data.poliza||'').trim())throw new Error('Revisa la fecha y la póliza del formato de cobro.');
 const p=normalizePayment(data),map=PAYMENT_FIELDS[p.tarjeta];
 const {PDFDocument,StandardFonts}=await import(PDF_LIB);
 const pdf=await PDFDocument.load(templateBytes);
 if(pdf.getPageCount()!==1)throw new Error('La plantilla de cobro debe tener una página.');
 const form=pdf.getForm(),font=await pdf.embedFont(StandardFonts.Helvetica);
 const set=(name,value)=>{
  const f=form.getTextField(name),v=String(value??'').trim();
  f.disableRichFormatting();
  const {width,height}=f.acroField.getWidgets()[0].getRectangle();
  let size=Math.min(11,height-3);
  try{
   while(size>=7&&font.widthOfTextAtSize(v,size)>(f.isCombed()?width/ f.getMaxLength()*Math.max(1,v.length):width)-3)size-=.5;
  }catch{throw new Error('Un dato del formato de cobro contiene caracteres no admitidos.');}
  if(size<7)throw new Error(`El dato no cabe en el campo "${name}". Acórtalo sin perder información.`);
  f.setText(v);f.setFontSize(size);f.defaultUpdateAppearances(font);
 };
 const check=name=>{
  const f=form.getCheckBox(name);
  // These original widgets do not align with the printed Prima/Vida boxes.
  if(p.tarjeta==='credito'&&name==='Prima'){
   const widget=f.acroField.getWidgets()[0];
   widget.setRectangle({...widget.getRectangle(),x:434.2});
  }
  if(p.tarjeta==='credito'&&name==='Vida'){
   const widget=f.acroField.getWidgets()[0];
   widget.setRectangle({...widget.getRectangle(),x:473.8,y:463.4});
  }
  f.check();f.defaultUpdateAppearances();
 };
 set('Fecha de Solicitud',formatFecha(data.fecha));
 set(map.poliza,data.poliza);set(map.contratante,p.contratante);
 set('Teléfono o email',p.contacto);set(map.titular,p.titular);set(map.parentesco,p.parentesco);
 set(map.agente,data.agente.nombre);set('Clave del agente',data.agente.clave);
 check(p.moneda);check(p.concepto);
 if(p.tarjeta==='debito'){
  if(p.clabe)set('CLABE 18 dígitos dato indispensable',p.clabe);
  if(p.debito)set('No tarjeta de débito',p.debito);
  set('Banco de la tarjeta de débito',p.banco);
  check(p.frecuencia);
 }else{
  check('Vida'); // H107 is the Vida Individual workflow.
  set('Tarjeta de Crédito No',p.credito);
  const [year,month]=p.vencimiento.split('-');
  set('Fecha de vencimiento',`${month}/${year.slice(-2)}`);
  check(p.red==='amex'?'American Express':'VISAMaster Card Banco');
  if(p.modalidad==='automatico'){check('Aceptación de Cargo Automático a Tarjeta de crédito  CAT');check(p.frecuencia);}
  else check('undefined_2'); // Printed CUT checkbox, not the CAT option.
 }
 // Excluded: ID, amounts, Código ID/CVV, secondary card, signatures.
 return pdf.save({updateFieldAppearances:false});
}
