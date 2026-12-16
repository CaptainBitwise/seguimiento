import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('./updates.js',import.meta.url),'utf8');

class EventSource {
  constructor(){this.listeners=new Map();}
  addEventListener(type, listener){
    if(!this.listeners.has(type))this.listeners.set(type,[]);
    this.listeners.get(type).push(listener);
  }
  emit(type){for(const listener of this.listeners.get(type)||[])listener();}
}

async function setup(){
  const banner={hidden:true};
  const button=Object.assign(new EventSource(),{disabled:false,textContent:''});
  const title={textContent:''},detail={textContent:''};
  const els={
    'app-update':banner,'app-update-button':button,
    'app-update-title':title,'app-update-detail':detail
  };
  const document=Object.assign(new EventSource(),{
    hidden:false,getElementById:id=>els[id]
  });
  const registration=Object.assign(new EventSource(),{
    waiting:null,installing:null,update:async()=>{}
  });
  const serviceWorker=Object.assign(new EventSource(),{
    controller:{state:'activated'},register:async()=>registration
  });
  let reloads=0;
  const window=Object.assign(new EventSource(),{
    location:{reload:()=>reloads++}
  });
  const navigator={serviceWorker,onLine:true};
  const ctx={document,navigator,window,console,setInterval:()=>0,setTimeout:()=>1,clearTimeout:()=>{}};
  vm.runInNewContext(source, ctx);
  await new Promise(resolve=>setImmediate(resolve));
  return {button,banner,title,detail,registration,serviceWorker,get reloads(){return reloads;}};
}

test('Mostrar actualización solo cuando el nuevo SW está esperando',async()=>{
  const h=await setup();
  assert.equal(h.banner.hidden,true);
  const sent=[];
  const installing=Object.assign(new EventSource(),{
    state:'installing', postMessage:message=>sent.push(message.type)
  });
  h.registration.installing=installing;
  h.registration.emit('updatefound');
  assert.equal(h.banner.hidden,true);
  h.registration.waiting=installing;
  installing.state='installed';installing.emit('statechange');
  assert.equal(h.banner.hidden,false);
  assert.equal(h.button.textContent,'Actualizar ahora');
  h.button.emit('click');
  assert.deepEqual(sent,['SKIP_WAITING']);
  assert.equal(h.button.disabled,true);
  h.serviceWorker.emit('controllerchange');
  assert.equal(h.reloads,1);
});

test('Otra pestaña puede activar la versión y el aviso ofrece recarga manual',async()=>{
  const h=await setup();
  h.serviceWorker.emit('controllerchange');
  assert.equal(h.banner.hidden,false);
  assert.equal(h.title.textContent,'Actualización lista para usar');
  assert.equal(h.reloads,0);
  h.button.emit('click');
  assert.equal(h.reloads,1);
});
