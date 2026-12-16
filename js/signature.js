// Independent optional client/agent signature canvases. Only signed PNG data is submitted.
// Canvas is never persisted in browser storage or transmitted until Preview/Save.
const PREFIX='data:image/png;base64,', MAX_B64=40000,W=720,H=240;
const widgets=new WeakMap();
function normalise(source,sw,sh){
 const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
 const r=Math.min(W/sw,H/sh);ctx.drawImage(source,(W-sw*r)/2,(H-sh*r)/2,sw*r,sh*r);
 const img=ctx.getImageData(0,0,W,H),p=img.data;
 // White (or nearly white) paper becomes transparent.
 for(let i=0;i<p.length;i+=4){const v=p[i]*.299+p[i+1]*.587+p[i+2]*.114,a=Math.min(255,Math.max(0,Math.round((225-v)*6)));p[i]=0;p[i+1]=0;p[i+2]=0;p[i+3]=a;}
 ctx.putImageData(img,0,0);return canvas.toDataURL('image/png');
}
export function initSignature({canvas}={}){
 if(!canvas)return;
 const block=canvas.closest('.signature-block');if(!block)return;
 const input=block.querySelector('input[data-signature-value]');if(!input)return;
 const file=block.querySelector('[data-sign-file]'),error=block.querySelector('[data-sign-error]');
 const dpr=Math.min(3,Math.max(1,devicePixelRatio||1));canvas.width=W*dpr;canvas.height=H*dpr;
 const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.lineWidth=2.8;ctx.strokeStyle='#111';ctx.lineJoin='round';ctx.lineCap='round';
 let drawing=false;
 const fail=msg=>{error.textContent=msg;error.hidden=!msg;};
 const paint=url=>{const img=new Image();img.onload=()=>ctx.drawImage(img,0,0,W,H);img.src=url;};
 const save=url=>{
  if(!url.startsWith(PREFIX)||url.length-PREFIX.length>MAX_B64){fail('La firma excede el tamaño permitido o no es PNG.');return false;}
  input.value=url;fail('');return true;
 };
 const point=ev=>{const r=canvas.getBoundingClientRect();return{x:(ev.clientX-r.left)*W/r.width,y:(ev.clientY-r.top)*H/r.height};};
 canvas.addEventListener('pointerdown',ev=>{if(ev.button!==undefined&&ev.button!==0)return;drawing=true;try{canvas.setPointerCapture(ev.pointerId);}catch{}const p=point(ev);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+.1,p.y+.1);ctx.stroke();ev.preventDefault();});
 canvas.addEventListener('pointermove',ev=>{if(!drawing)return;const p=point(ev);ctx.lineTo(p.x,p.y);ctx.stroke();ev.preventDefault();});
 const end=()=>{if(!drawing)return;drawing=false;ctx.closePath();if(!save(normalise(canvas,W,H)))ctx.clearRect(0,0,W,H);};
 canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
 file?.addEventListener('change',async ev=>{
  const chosen=ev.target.files?.[0];ev.target.value='';if(!chosen)return;
  if(!['image/png','image/jpeg'].includes(chosen.type)){fail('Solo PNG o JPG.');return;}
  if(chosen.size>3_000_000){fail('La imagen supera 3 MB.');return;}
  try{const img=await createImageBitmap(chosen);const value=normalise(img,img.width,img.height);img.close?.();if(save(value)){ctx.clearRect(0,0,W,H);paint(value);}}
  catch{fail('No se pudo cargar la imagen.');}
 });
 if(input.value.startsWith(PREFIX))paint(input.value);
 const clear=()=>{ctx.clearRect(0,0,W,H);input.value='';fail('');};
 widgets.set(block,{clear});return {clear};
}
export function clearSignature(block){widgets.get(block)?.clear();}
