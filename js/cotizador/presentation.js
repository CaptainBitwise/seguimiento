// Presentación de la propuesta a pantalla completa, sobre el propio portal.
// Un iframe o una pestaña blob heredan la política de seguridad del sitio, que no
// permite los scripts incrustados del HTML; aquí el comportamiento es un módulo.
import {enhanceProposal, proposalData} from './commercial-html.js';

export function openPresentation(html, model) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const host = document.createElement('dialog');
  host.className = 'cz-present';
  host.setAttribute('aria-label', `Propuesta para ${model.client}`);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'cz-present-close';
  close.textContent = 'Cerrar presentación';
  const bar = document.createElement('div');
  bar.className = 'cz-present-bar';
  bar.appendChild(close);
  const stage = document.createElement('div');
  const shadow = stage.attachShadow({mode: 'open'});
  shadow.append(...[doc.querySelector('style'), doc.querySelector('.proposal')].map(node => document.importNode(node, true)));
  host.append(bar, stage);
  document.body.appendChild(host);
  close.addEventListener('click', () => host.close());
  let release;
  host.addEventListener('close', () => { release?.(); host.remove(); });
  host.showModal();
  release = enhanceProposal(shadow, proposalData(model));
  return host;
}
