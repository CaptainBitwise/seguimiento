// Pure, ephemeral authorization data. Never persist or send this object to an API.
import {FRECUENCIAS} from './config.js';
const text=v=>String(v??'').trim();
export const digits=v=>text(v).replace(/[ -]/g,'');
export function formatExpiryInput(value,{deleting=false}={}){
 const iso=/^(\d{4})-(\d{2})$/.exec(text(value));
 const valueDigits=(iso?iso[2]+iso[1].slice(-2):text(value).replace(/\D/g,'')).slice(0,4);
 if(valueDigits.length<2)return valueDigits;
 return valueDigits.slice(0,2)+(valueDigits.length>2||!deleting?'/':'')+valueDigits.slice(2);
}
export function expiryToIso(value){
 const raw=text(value);
 if(/^\d{4}-\d{2}$/.test(raw))return raw; // Keep existing in-memory/test data compatible.
 const match=/^(\d{2})\/(\d{2})$/.exec(raw);
 return match?`20${match[2]}-${match[1]}`:'';
}
export const paymentRequired=d=>d.movement==='periodicidad'&&text(d.periodicidad).split(' a ')[1]==='mensual';
export const paymentIncluded=d=>paymentRequired(d)||d.domiciliacion?.incluir===true;
export const paymentTitle=kind=>kind==='debito'?'Domiciliación Bancaria':'Cargo a Tarjeta de Crédito';
export function newPayment(){
 return {incluir:false,tarjeta:'',mismoTitular:'si',titular:'',parentesco:'',contacto:'',moneda:'',concepto:'Prima',clabe:'',debito:'',banco:'',credito:'',vencimiento:'',red:'',modalidad:'automatico',frecuencia:''};
}
export function normalizePayment(d){
 const p=d.domiciliacion||{};
 const contractor=[d.contratante?.paterno,d.contratante?.materno,d.contratante?.nombres].map(text).filter(Boolean).join(' ');
 const target=text(d.periodicidad).split(' a ')[1]||'';
 const frequency=d.movement==='periodicidad'?FRECUENCIAS.find(f=>f.toLowerCase()===target)||'':text(p.frecuencia);
 return {...p,contratante:contractor,titular:p.mismoTitular==='si'?contractor:text(p.titular),parentesco:p.mismoTitular==='si'?'Titular':text(p.parentesco),frecuencia:frequency,vencimiento:expiryToIso(p.vencimiento),clabe:digits(p.clabe),debito:digits(p.debito),credito:digits(p.credito)};
}
export function paymentAttachment(d){
 if(!paymentIncluded(d))return '';
 return d.domiciliacion?.tarjeta==='credito'
  ? 'Se adjunta formato de cargo a tarjeta de crédito.'
  : 'Se adjunta formato de domiciliación bancaria.';
}
export function withPaymentAttachment(motive,d){
 const attachment=paymentAttachment(d);
 const base=attachment?text(motive).replace(/Se adjunta formato de (domiciliación bancaria|cargo a tarjeta de crédito)\./gi,'').trim():text(motive);
 return [base,attachment].filter(Boolean).join(' ');
}
export function validLuhn(value){
 if(!/^\d{13,19}$/.test(value)||/^(\d)\1+$/.test(value))return false;
 let sum=0,double=false;
 for(let i=value.length-1;i>=0;i--){let n=Number(value[i]);if(double){n*=2;if(n>9)n-=9;}sum+=n;double=!double;}
 return sum%10===0;
}
export function validClabe(value){
 if(!/^\d{18}$/.test(value)||/^(\d)\1+$/.test(value))return false;
 const sum=[...value.slice(0,17)].reduce((n,v,i)=>n+(Number(v)*[3,7,1][i%3])%10,0);
 return (10-sum%10)%10===Number(value[17]);
}
export function validatePayment(d,{now=new Date(),agent=true}={}){
 if(!paymentIncluded(d))return [];
 const p=normalizePayment(d),errors=[];
 const require=(condition,message)=>{if(!condition)errors.push(message);};
 require(['debito','credito'].includes(p.tarjeta),'Selecciona si la tarjeta es de débito o crédito.');
 require(['si','no'].includes(p.mismoTitular),'Indica si el titular de la tarjeta es el contratante.');
 require(p.contratante&&p.contratante.length<=180,'Revisa el nombre del contratante para el formato de cobro.');
 require(p.titular&&p.titular.length<=180,'Escribe el nombre del titular de la tarjeta.');
 require(p.parentesco&&p.parentesco.length<=60,'Indica el parentesco del titular con el contratante.');
 const contact=text(p.contacto);
 require(contact.length<=100&&(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)||(/^[+\d ()-]+$/.test(contact)&&contact.replace(/\D/g,'').length>=7)),'Indica un teléfono o correo válido del contratante.');
 require(['MN','USD'].includes(p.moneda),'Selecciona la moneda de la póliza.');
 require(['Prima','Aportación'].includes(p.concepto),'Selecciona Prima o Aportación.');
 require(FRECUENCIAS.includes(p.frecuencia),'Selecciona la periodicidad para el formato de cobro.');
 if(agent)require(text(d.agente?.nombre)&&text(d.agente?.clave),'Completa el nombre y la clave del agente.');
 if(p.tarjeta==='debito'){
  require(p.clabe||p.debito,'Captura al menos una CLABE o una tarjeta de débito; puedes indicar ambas.');
  if(p.clabe)require(validClabe(p.clabe),'Revisa la CLABE: debe tener 18 dígitos válidos.');
  if(p.debito)require(/^\d{16}$/.test(p.debito)&&validLuhn(p.debito),'Revisa los 16 dígitos de la tarjeta de débito.');
  require(text(p.banco)&&text(p.banco).length<=80,'Indica el banco de la cuenta o tarjeta de débito.');
 }
 if(p.tarjeta==='credito'){
  require(['visa_mastercard','amex'].includes(p.red),'Selecciona Visa/Mastercard o American Express.');
  const bin=Number(p.credito.slice(0,6));
  const matches=p.red==='amex'?/^3[47]\d{13}$/.test(p.credito):p.red==='visa_mastercard'&&(/^(4\d{15}|5[1-5]\d{14})$/.test(p.credito)||(/^\d{16}$/.test(p.credito)&&bin>=222100&&bin<=272099));
  require(matches&&validLuhn(p.credito),'Revisa el número de tarjeta de crédito y su tipo.');
  const [year,month]=text(p.vencimiento).split('-').map(Number);
  require(/^\d{4}-\d{2}$/.test(text(p.vencimiento))&&month>=1&&month<=12&&year*12+month>=now.getFullYear()*12+now.getMonth()+1,'Indica un vencimiento válido, no anterior al mes actual.');
  require(['automatico','unico'].includes(p.modalidad),'Selecciona el tipo de cargo a la tarjeta de crédito.');
  require(!paymentRequired(d)||p.modalidad==='automatico','Para cambiar a mensual se requiere cargo automático, no cargo único.');
 }
 return errors;
}
