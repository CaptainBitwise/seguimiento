// Documento HTML autónomo, sin scripts externos ni fuentes remotas.
// El bloque de datos se escapa antes de insertarse; no expone todo el snapshot.
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const mx=n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:0}).format(n);
const amount=n=>n===null||n===undefined?'—':mx(n);
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const longDate=iso=>{const [y,m,d]=String(iso).split('-').map(Number);return MONTHS[m-1]?`${d} de ${MONTHS[m-1]} de ${y}`:String(iso);};

// Comportamiento de la propuesta. Es autónoma (no usa nada de fuera) porque se copia
// tal cual dentro del HTML descargable y, en el portal, corre sobre la vista de presentación:
// la política de seguridad del sitio no permite scripts incrustados.
// Devuelve una función que libera temporizadores y observadores al cerrar la presentación.
export function enhanceProposal(root, data) {
  const $ = q => root.querySelector(q), $$ = q => [...root.querySelectorAll(q)];
  const money = v => v === null || v === undefined ? '—' : new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN', maximumFractionDigits: 0}).format(v);
  const short = v => v >= 1e6 ? '$' + Number((v / 1e6).toFixed(1)) + ' M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + ' mil' : '$' + Math.round(v);
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const cleanups = [];
  const dispose = () => { while (cleanups.length) cleanups.pop()(); };
  $('.proposal')?.classList.add('is-live');

  // Navegación por secciones. Sin JavaScript los enlaces funcionan solos; dentro del
  // portal no deben cambiar la dirección de la página.
  $$('[data-goto]').forEach(a => a.addEventListener('click', event => {
    event.preventDefault();
    const target = $('#' + a.dataset.goto);
    target?.scrollIntoView({behavior: calm ? 'auto' : 'smooth', block: 'start'});
    target?.focus({preventScroll: true});
  }));

  // Formas de pago
  const pay = id => {
    const p = data.payments.find(x => x.id === id) || data.payments[0];
    $$('[data-pay]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.pay) === p.id)));
    $('[data-pay-name]').textContent = p.descripcion;
    $('[data-pay-amount]').textContent = money(p.prima);
    $('[data-pay-count]').textContent = p.pagos + ' ' + (p.pagos === 1 ? 'pago' : 'pagos') + ' al año';
    $('[data-pay-total]').textContent = money(p.anualizada);
    $('[data-hero-name]').textContent = p.descripcion.toLowerCase();
    $('[data-hero-amount]').textContent = money(p.prima);
    $('[data-hero-count]').textContent = p.pagos + ' ' + (p.pagos === 1 ? 'pago' : 'pagos') + ' al año · Total anualizado ' + money(p.anualizada);
  };
  $$('[data-pay]').forEach(b => b.addEventListener('click', () => pay(Number(b.dataset.pay))));

  // Al imprimir se abre la tabla de respaldo.
  const openTables = () => $$('details').forEach(d => { d.open = true; });
  $('[data-print]')?.addEventListener('click', () => { openTables(); globalThis.print(); });
  if (globalThis.addEventListener) {
    globalThis.addEventListener('beforeprint', openTables);
    cleanups.push(() => globalThis.removeEventListener('beforeprint', openTables));
  }

  const t = data.timeline, box = $('[data-life]');
  if (!t || !box) return dispose;
  // Con JavaScript la gráfica es la vista principal y la tabla queda plegada.
  $$('details[data-table]').forEach(d => { d.open = false; });
  let W = 720;
  const H = 300, L = 62, R = 14, T = 14, B = 30;
  const shortEnd = t.toAge > 65 && t.fromAge < 60
    ? Math.max(t.points.findIndex(p => p.age >= 65), Math.min(t.points.length - 1, t.payingYears + 4)) : t.points.length - 1;
  let end = shortEnd, rate = 10, index = Math.min(end, Math.max(0, t.payingYears - 1)), playing = 0;
  const value = (p, key) => rate === 5 && p[key + '5'] != null ? p[key + '5'] : p[key];
  const svg = box.querySelector('svg'), range = box.querySelector('[data-range]'), play = box.querySelector('[data-play]');
  let scale;

  function draw() {
    // El lienzo mide lo mismo que se ve, para que las etiquetas no se encojan en celular.
    W = Math.max(260, Math.round(svg.getBoundingClientRect().width) || 720);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const points = t.points.slice(0, end + 1);
    // Eje con cortes redondos: cuatro intervalos iguales sobre una potencia de diez.
    const peak = Math.max(4, ...points.map(p => Math.max(value(p, 'protection'), p.paid || 0, t.hasCash ? value(p, 'cash') : 0)));
    const unit = 10 ** Math.floor(Math.log10(peak / 4)), top = 4 * unit * [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(f => 4 * unit * f >= peak);
    const x = i => L + (W - L - R) * (points.length === 1 ? 0 : i / (points.length - 1));
    const y = v => T + (H - T - B) * (1 - v / top);
    scale = {x, y, count: points.length};
    // Un dato ausente corta la línea; no se dibuja como cero.
    const path = get => { let pen = 'M'; return points.map((p, i) => { const v = get(p); if (v === null || v === undefined) { pen = 'M'; return ''; } const step = pen + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = 'L'; return step; }).join(' '); };
    const grid = [0, .25, .5, .75, 1].map(f => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(top * f)}" y2="${y(top * f)}"/><text class="axis" x="${L - 8}" y="${y(top * f) + 4}" text-anchor="end">${short(top * f)}</text>`).join('');
    const every = Math.max(1, Math.ceil(points.length / (W < 500 ? 4 : 8)));
    const ages = points.map((p, i) => i % every ? '' : `<text class="axis" x="${x(i)}" y="${H - 8}" text-anchor="middle">${p.age}</text>`).join('');
    const cash = t.hasCash ? `<path class="area" d="${path(p => value(p, 'cash'))} L${x(points.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z"/><path class="line cash" d="${path(p => value(p, 'cash'))}"/>` : '';
    svg.innerHTML = `${grid}${ages}${cash}<path class="line paid" d="${path(p => p.paid)}"/><path class="line protection" d="${path(p => value(p, 'protection'))}"/>` +
      `<line class="cursor" y1="${T}" y2="${H - B}"/><circle class="dot protection" r="6"/><rect class="dot paid" width="9" height="9"/>${t.hasCash ? '<circle class="dot cash" r="5"/>' : ''}`;
    range.max = points.length - 1;
    select(Math.min(index, points.length - 1));
  }

  function select(i) {
    index = i;
    const p = t.points[i];
    range.value = i;
    range.setAttribute('aria-valuetext', `A los ${p.age} años`);
    box.querySelector('[data-age]').textContent = p.age;
    box.querySelector('[data-year]').textContent = `Año ${p.year} del plan`;
    const amounts = {protection: value(p, 'protection'), paid: p.paid, cash: t.hasCash ? value(p, 'cash') : null};
    const cx = scale.x(i), cursor = svg.querySelector('.cursor');
    cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx);
    for (const [key, figure] of Object.entries(amounts)) {
      const out = box.querySelector(`[data-stat="${key}"] strong`);
      if (out) out.textContent = money(figure);
      const dot = svg.querySelector(`.dot.${key}`);
      if (!dot) continue;
      const known = figure !== null && figure !== undefined;
      dot.style.display = known ? '' : 'none';
      if (!known) continue;
      if (key === 'paid') { dot.setAttribute('x', cx - 4.5); dot.setAttribute('y', scale.y(figure) - 4.5); }
      else { dot.setAttribute('cx', cx); dot.setAttribute('cy', scale.y(figure)); }
    }
    box.querySelectorAll('[data-mark]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.mark) === i)));
  }

  const stop = () => { clearInterval(playing); playing = 0; play.textContent = 'Recorrer los años'; };
  cleanups.push(stop);
  play.addEventListener('click', () => {
    if (playing) return stop();
    if (calm) return select(end);
    select(0);
    play.textContent = 'Pausar';
    playing = setInterval(() => { if (index >= end || !box.isConnected) return stop(); select(index + 1); }, Math.max(60, Math.round(7000 / (end + 1))));
  });
  range.addEventListener('input', () => { stop(); select(Number(range.value)); });
  const point = event => {
    const rect = svg.getBoundingClientRect();
    const rel = ((event.clientX - rect.left) / rect.width * W - L) / (W - L - R);
    stop(); select(Math.round(Math.min(1, Math.max(0, rel)) * (scale.count - 1)));
  };
  svg.addEventListener('pointerdown', point);
  svg.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) point(e); });
  box.querySelectorAll('[data-mark]').forEach(b => b.addEventListener('click', () => {
    stop();
    const target = Number(b.dataset.mark);
    if (target > end) { end = t.points.length - 1; index = target; syncTabs(); draw(); } else select(target);
  }));
  const syncTabs = () => {
    box.querySelectorAll('[data-span]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.span === 'all') === (end === t.points.length - 1))));
    box.querySelectorAll('[data-rate]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.rate) === rate)));
  };
  box.querySelectorAll('[data-span]').forEach(b => b.addEventListener('click', () => { stop(); end = b.dataset.span === 'all' ? t.points.length - 1 : shortEnd; syncTabs(); draw(); }));
  box.querySelectorAll('[data-rate]').forEach(b => b.addEventListener('click', () => { stop(); rate = Number(b.dataset.rate); syncTabs(); draw(); }));
  syncTabs();
  draw();
  if (globalThis.ResizeObserver) {
    const resize = new ResizeObserver(() => { const w = svg.getBoundingClientRect().width; if (w && Math.abs(w - W) > 8) draw(); });
    resize.observe(svg);
    cleanups.push(() => resize.disconnect());
  }
  return dispose;
}

/** Datos mínimos que necesita el comportamiento; no expone el resto del modelo. */
export function proposalData(m) {
  return {payments: m.payments.map(x => ({id: x.id, pagos: x.pagos, prima: x.prima, anualizada: x.anualizada, descripcion: x.descripcion})), timeline: m.timeline || null};
}

// Columna «valor» de cada producto, con el nombre que usa su proyección.
export const cashLabel=product=>product==='cap'?'Saldo total disponible':'Valor en efectivo';

const icon=(art,key)=>art[key]?`<img class="icon" alt="" src="${esc(art[key])}">`:'';
const heading=(art,key,title,intro='')=>`<div class="head">${icon(art,key)}<h2>${title}</h2>${intro?`<p>${intro}</p>`:''}</div>`;

function milestoneTable(m,rate5){
  const t=m.timeline, suffix=rate5?'5':'';
  const rows=t.milestones.map(p=>`<tr><th scope="row">${p.age} años<small>${esc(p.label)}</small></th><td>${esc(amount(p['protection'+suffix]))}</td><td>${esc(amount(p.paid))}</td>${t.hasCash?`<td>${esc(amount(p['cash'+suffix]))}</td>`:''}</tr>`).join('');
  const caption=t.hasRate5||m.product==='cap'?`Escenario con tasa histórica de ${rate5?'5':'10'} años${(rate5?t.rate5:t.rate10)?` (${esc(rate5?t.rate5:t.rate10)})`:''}`:'Hitos de la proyección';
  return `<div class="scroll"><table><caption>${caption}</caption><thead><tr><th scope="col">Edad</th><th scope="col">Protección</th><th scope="col">Aportado</th>${t.hasCash?`<th scope="col">${cashLabel(m.product)}</th>`:''}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function lifeSection(m,art){
  const t=m.timeline;
  if(!t?.points?.length) return '';
  const stat=(key,label)=>`<div class="stat ${key}" data-stat="${key}"><span>${label}</span><strong>—</strong></div>`;
  const tab=(attr,val,label)=>`<button type="button" ${attr}="${val}" aria-pressed="false">${label}</button>`;
  return `<section class="block" id="s-proyeccion" tabindex="-1">
${heading(art,'growth','Proyección por edad',`Hoy tienes ${t.fromAge} años. Elige una edad para ver las cifras de ese momento.`)}
<div class="body">
<p class="assume">${esc(t.note)}</p>
<div class="life-live" data-life>
<div class="life-now" aria-live="off"><p>A los <em data-age></em> años</p><span data-year></span></div>
<div class="stats">${stat('protection','Protección proyectada')}${stat('paid','Aportado acumulado')}${t.hasCash?stat('cash',`${cashLabel(m.product)} proyectado`):''}</div>
<div class="life-tools">
<button type="button" class="play" data-play>Recorrer los años</button>
${t.toAge>65&&t.fromAge<60?`<div class="tabs" role="group" aria-label="Periodo">${tab('data-span','short','Hasta los 65')}${tab('data-span','all','Toda la vida')}</div>`:''}
${t.hasRate5?`<div class="tabs" role="group" aria-label="Rendimiento supuesto">${tab('data-rate','10',`Histórico 10 años · ${esc(t.rate10)}`)}${tab('data-rate','5',`Histórico 5 años · ${esc(t.rate5||'')}`)}</div>`:''}
</div>
<div class="legend"><span class="k protection">Protección</span><span class="k paid">Aportado</span>${t.hasCash?`<span class="k cash">${cashLabel(m.product)}</span>`:''}</div>
<svg class="chart" viewBox="0 0 720 300" role="img" aria-label="Protección, aportaciones y ${cashLabel(m.product).toLowerCase()} proyectados por edad. Las cifras están en la tabla de hitos."></svg>
<input type="range" min="0" value="0" step="1" data-range aria-label="Edad">
<div class="marks">${t.milestones.map(p=>`<button type="button" data-mark="${p.year-1}" aria-pressed="false"><b>${p.age} años</b><span>${esc(p.label)}</span></button>`).join('')}</div>
</div>
<details data-table open><summary>Tabla de hitos</summary>${milestoneTable(m,false)}${t.hasRate5?milestoneTable(m,true):''}</details>
</div></section>`;
}

const STYLE=`
:root,:host{--dark:#10243D;--primary:#1D4166;--accent:#BA9B62;--surface:#F7F5EF;--paper:#fff;--ink:#182C43;--muted:#52647A;--line:#D9E1E9;--paid:#6B7686;--cash:#8A6D35;--focus:#c25700;color-scheme:light}
.rose{--dark:#692D48;--primary:#8B3D60;--surface:#FFF8F5;--ink:#432637;--muted:#755567;--line:#EBCDD7}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0}
.proposal{background:var(--paper);color:var(--ink);font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:16px;line-height:1.55;min-height:100vh;text-align:left;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.proposal h1,.proposal h2,.proposal p,.proposal ul,.proposal dl,.proposal dd{margin:0;padding:0}
.proposal h1,.proposal h2,.proposal .serif{font-family:Georgia,"Times New Roman",serif;font-weight:400;color:var(--dark)}
.proposal button{font:inherit;color:inherit;cursor:pointer}
.proposal img{max-width:100%}
.wrap{max-width:1080px;margin:0 auto;padding:0 20px}
.hero{background:var(--surface);border-bottom:1px solid var(--accent)}
.logos{display:flex;justify-content:space-between;align-items:center;gap:16px;padding-top:20px}
.logos .brand{width:76px;height:76px;object-fit:contain}.logos .gnp{width:104px;max-height:56px;object-fit:contain}
.hero-grid{display:grid;gap:4px}
.hero-art{justify-self:end;width:min(260px,70%);height:110px;object-fit:contain;object-position:right center}
.kicker{font-size:14px;color:var(--muted)}
.proposal h1{font-size:clamp(34px,8vw,54px);line-height:1.08;margin:6px 0 4px}
.figures{display:grid;margin-top:18px;background:var(--dark);border-top:3px solid var(--accent);color:#fff;padding:4px 20px}
.figures>div{padding:16px 0;min-width:0}.figures>div+div{border-top:1px solid rgba(255,255,255,.25)}
.figures span,.figures small{display:block;font-size:14px;color:rgba(255,255,255,.85)}
.figures strong{display:block;font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:clamp(44px,13vw,70px);line-height:1.08;white-space:nowrap}
.cta{display:inline-flex;align-items:center;min-height:48px;margin:18px 0 26px;padding:12px 22px;border:1px solid var(--dark);border-radius:4px;color:var(--dark);text-decoration:none;font-weight:600}
.sections{display:flex;flex-wrap:wrap;column-gap:22px;border-bottom:1px solid var(--line)}
.sections a{display:inline-flex;align-items:center;justify-content:center;min-height:48px;min-width:44px;color:var(--primary);font-size:14px;text-decoration:none}
.sections a:hover{text-decoration:underline;text-underline-offset:5px}
.banner{margin-top:28px;border-top:2px solid var(--accent);border-bottom:2px solid var(--accent);padding:18px 0}
.banner strong{display:block;font-family:Georgia,serif;font-weight:400;font-size:24px;color:var(--dark)}.banner small{display:block;margin-top:8px;color:var(--muted);font-size:13px}
.block{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;padding:40px 0;border-bottom:1px solid var(--line);scroll-margin-top:68px}
.block:focus{outline:none}
.head .icon{display:block;width:32px;height:32px;margin-bottom:10px}
.proposal .head h2{font-size:clamp(25px,5vw,32px);line-height:1.18}
.head p{margin-top:8px;color:var(--muted);font-size:15px;max-width:34em}
.body{min-width:0}
.proposal dl.facts{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--line)}
.facts div{padding:12px 10px 12px 0;border-bottom:1px solid var(--line)}
.facts dt{font-size:13px;color:var(--muted)}.facts dd{font-family:Georgia,serif;font-size:20px;color:var(--dark)}
.proposal .explain{margin-top:16px;max-width:62ch}
.choices{border-top:1px solid var(--line)}
.pay{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:2px 14px;width:100%;min-height:60px;padding:11px 12px;background:none;border:0;border-bottom:1px solid var(--line);border-left:3px solid transparent;text-align:left;transition:background-color .15s,border-color .15s}
.pay span{font-weight:600}.pay strong{font-family:Georgia,serif;font-weight:400;font-size:28px;color:var(--dark);text-align:right}
.pay small{grid-column:1/-1;font-size:13px;color:var(--muted)}
.pay[aria-pressed=true]{background:var(--surface);border-left-color:var(--primary)}
.chosen{margin-top:18px;background:var(--dark);border-top:3px solid var(--accent);color:#fff;padding:20px}
.chosen span{display:block;font-size:14px;color:rgba(255,255,255,.85)}
.chosen strong{display:block;font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:clamp(46px,13vw,68px);line-height:1.1;margin:2px 0}
.proposal dl.chosen-facts{display:flex;flex-wrap:wrap;gap:6px 28px;margin-top:8px;font-size:15px;border-top:1px solid rgba(255,255,255,.25);padding-top:10px}
.chosen-facts b{font-size:18px}
.proposal .assume{font-size:14px;color:var(--muted);border-left:2px solid var(--accent);padding-left:12px;max-width:66ch}
.life-live{display:none}.is-live .life-live{display:block}
.life-now{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px;margin:22px 0 10px}
.proposal .life-now p{font-family:Georgia,serif;font-size:34px;color:var(--dark)}.life-now em{font-style:normal}.life-now span{color:var(--muted);font-size:14px}
.stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}
.stat{border-top:3px solid var(--c);padding:8px 0 14px;min-width:0}.stat span{display:block;font-size:14px;color:var(--muted)}
.stat strong{display:block;font-family:Georgia,serif;font-weight:400;font-size:clamp(25px,6.6vw,36px);line-height:1.2;color:var(--dark)}
.stat.protection{grid-column:1/-1;background:var(--surface);padding:12px 16px 16px;margin-bottom:14px}
.stat.protection strong{font-size:clamp(42px,12vw,62px)}
.stat.cash strong{color:var(--cash)}
.stat.paid{border-top-style:dashed}.stat.cash{border-top-style:dotted}
.stat.protection{--c:var(--primary)}.stat.paid{--c:var(--paid)}.stat.cash{--c:var(--cash)}
.life-tools{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0 14px;align-items:center}
.proposal .play{border:1px solid var(--dark);border-radius:4px;background:var(--dark);color:#fff;min-height:44px;padding:9px 18px;font-weight:600}
.tabs{display:flex;flex-wrap:wrap;border:1px solid var(--line);border-radius:4px}
.tabs button{border:0;background:none;min-height:44px;padding:8px 13px;font-size:14px;color:var(--primary)}
.proposal .tabs button[aria-pressed=true]{background:var(--dark);color:#fff}
.legend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;color:var(--muted);margin-bottom:6px}
.legend .k::before{content:'';display:inline-block;width:24px;border-top:3px solid var(--primary);margin-right:7px;vertical-align:middle}
.legend .k.paid::before{border-top:2px dashed var(--paid)}.legend .k.cash::before{border-top:3px dotted var(--cash)}
.chart{display:block;width:100%;height:auto;touch-action:pan-y;cursor:crosshair;overflow:visible}
.chart .grid{stroke:var(--line);stroke-width:1}.chart .axis{fill:var(--muted);font-size:12px}
.chart .line{fill:none;stroke-linejoin:round;stroke-linecap:round}.chart .line.protection{stroke:var(--primary);stroke-width:3.5}
.chart .line.paid{stroke:var(--paid);stroke-width:2;stroke-dasharray:9 6}.chart .line.cash{stroke:var(--cash);stroke-width:3;stroke-dasharray:1 6}
.chart .area{fill:var(--accent);opacity:.16}.chart .cursor{stroke:var(--dark);stroke-width:1;stroke-dasharray:2 4}
.chart .dot{stroke:#fff;stroke-width:2}.chart .dot.protection{fill:var(--primary)}.chart .dot.paid{fill:var(--paid)}.chart .dot.cash{fill:var(--cash)}
.proposal input[type=range]{width:100%;height:44px;accent-color:var(--primary);margin:2px 0}
.marks{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:0 10px}
.marks button{border:0;border-top:2px solid var(--line);background:none;min-height:56px;padding:8px 4px;text-align:left}
.marks b{display:block;font-family:Georgia,serif;font-weight:400;font-size:18px;color:var(--dark)}.marks span{font-size:13px;color:var(--muted)}
.proposal .marks button[aria-pressed=true]{border-top-color:var(--primary);background:var(--surface)}
.proposal summary{min-height:44px;display:flex;align-items:center;gap:8px;margin-top:14px;cursor:pointer;color:var(--primary);font-weight:600;font-size:14px}
.proposal summary::before{content:'+';font-size:18px}.proposal details[open] summary::before{content:'−'}
.scroll{overflow-x:auto}
.proposal table{width:100%;border-collapse:collapse;font-size:14px;margin-top:8px;overflow-wrap:normal}
.proposal caption{text-align:left;color:var(--muted);font-size:13px;padding:6px 0}
.proposal th,.proposal td{padding:9px 6px;border-bottom:1px solid var(--line);text-align:right;vertical-align:top}
.proposal thead th{font-weight:600;font-size:12px;color:var(--muted);border-bottom-color:var(--dark)}
.proposal th:first-child{text-align:left;padding-left:0}.proposal th small{display:block;font-weight:400;color:var(--muted)}
.proposal ul.covers{list-style:none;border-top:1px solid var(--dark)}
.covers li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px;padding:13px 0;border-bottom:1px solid var(--line)}
.covers .name{font-weight:600}.covers .name small{display:block;font-weight:400;font-size:14px;color:var(--muted)}.covers .name small b{font-size:16px;color:var(--ink)}
.covers .premium{text-align:right;font-family:Georgia,serif;font-size:24px;color:var(--dark);white-space:nowrap}.covers .premium small{display:block;font-family:system-ui,sans-serif;font-size:12px;color:var(--muted)}
.proposal dl.totals{margin-top:12px;background:var(--surface);padding:6px 14px}
.totals div{display:flex;justify-content:space-between;gap:16px;padding:8px 0}.totals div+div{border-top:1px solid var(--line)}
.totals dd{font-family:Georgia,serif;font-size:22px;color:var(--dark);white-space:nowrap}
.proposal dl.totals div:last-child{flex-wrap:wrap;align-items:baseline;gap:2px 16px;background:var(--dark);color:#fff;margin:6px -14px -6px;padding:14px}
.proposal dl.totals div:last-child dd{color:#fff;font-size:clamp(32px,9vw,44px);margin-left:auto}
.advisor{font-family:Georgia,serif;font-size:24px;color:var(--dark)}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
.actions a,.proposal .print{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:11px 18px;border:1px solid var(--dark);border-radius:4px;color:var(--dark);background:var(--paper);text-decoration:none;font-weight:600}
.actions a.primary{background:var(--dark);color:#fff}
.proposal .reach{margin-top:12px;color:var(--muted);font-size:14px}
.closing-art{display:block;width:170px;height:130px;object-fit:contain;object-position:left;margin-top:18px}
.foot{padding:26px 0 56px}.foot .divider{display:block;width:240px;max-width:60%;margin:0 auto 18px}
.foot p{font-size:13px;color:var(--muted);max-width:70ch;margin:0 auto 18px;text-align:center}
.foot .print{display:flex;margin:0 auto}
.proposal a:focus-visible,.proposal button:focus-visible,.proposal input:focus-visible,.proposal summary:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
@media(min-width:640px){.figures{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 28px;padding:4px 28px}.figures>div+div{border-top:0;border-left:1px solid rgba(255,255,255,.25);padding-left:28px}.figures strong{font-size:clamp(40px,5.6vw,68px)}}
@media(min-width:768px){.wrap{padding:0 40px}.hero-grid{grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);align-items:center;gap:30px}
.hero-copy{grid-column:1;grid-row:1}.hero-art{grid-column:2;grid-row:1;width:100%;height:220px}
.block{grid-template-columns:minmax(200px,.34fr) minmax(0,.66fr);gap:44px;padding:56px 0}
.proposal dl.facts{grid-template-columns:repeat(4,1fr)}}
@media(max-width:540px){.sections{column-gap:12px}}
@media(max-width:380px){.wrap{padding:0 14px}.figures{padding:4px 14px}.sections{column-gap:8px}.proposal table{font-size:12px}.proposal th,.proposal td{padding:8px 3px}.actions a{width:100%}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.pay{transition:none}}
@media print{@page{margin:12mm}.figures strong{font-size:40px}.sections,.cta,.life-live,.print,.choices{display:none!important}.hero-art{height:130px}.block{grid-template-columns:1fr;gap:12px;padding:18px 0}.covers li,tr,.chosen{break-inside:avoid}.proposal{-webkit-print-color-adjust:exact;print-color-adjust:exact}.scroll{overflow:visible}}
`;

export function buildCommercialHtml(m,logos={}){
  const theme=m.theme==='rose'?'rose':'blue';
  const art=logos.art?.theme===theme?logos.art.svg||{}:{};
  const insurer=logos.gnp?`<img class="gnp" alt="GNP Seguros" src="${esc(logos.gnp)}">`:'<strong>GNP Seguros</strong>';
  const brand=logos.aguilar?`<img class="brand" alt="Aguilar y Asociados" src="${esc(logos.aguilar)}">`:'<strong>Aguilar y Asociados</strong>';
  const selected=m.payments.find(p=>p.id===m.selectedPaymentId)||m.payments[0];
  const count=p=>`${p.pagos} ${p.pagos===1?'pago':'pagos'} al año`;
  const pagos=m.payments.map(p=>`<button type="button" class="pay" data-pay="${p.id}" aria-pressed="${p.id===selected.id}"><span>${esc(p.descripcion)}</span><strong>${esc(mx(p.prima))}</strong><small>${count(p)} · Total anualizado ${esc(mx(p.anualizada))}</small></button>`).join('');
  const phoneDigits=(m.agent.phone||'').replace(/\D/g,'');
  const waNumber=phoneDigits.length===10?'52'+phoneDigits:phoneDigits.length>=11&&phoneDigits.length<=15?phoneDigits:'';
  const actions=[
    waNumber?`<a class="primary" target="_blank" rel="noopener noreferrer" href="https://wa.me/${esc(waNumber)}">Escribir por WhatsApp</a>`:'',
    phoneDigits.length>=10?`<a href="tel:${esc(m.agent.phone.replace(/[^+\d]/g,''))}">Llamar</a>`:'',
    m.agent.email?`<a href="mailto:${esc(m.agent.email)}">Enviar correo</a>`:'',
  ].join('');
  const rows=m.coverages.map(c=>`<li><span class="name">${esc(c.nombre)}<small>${c.sa!==null&&c.sa!==undefined?`Suma asegurada <b>${esc(mx(c.sa))}</b>`:'Amparada'}</small></span><span class="premium">${esc(mx(c.prima))}<small>al año</small></span></li>`).join('');
  const total=(label,value)=>`<div><dt>${label}</dt><dd>${esc(mx(value))}</dd></div>`;
  const totals=m.savings>0
    ?total('Prima anual de coberturas',m.insurance)+total('Aportación anual al ahorro',m.savings)+total('Total anual cotizado',m.annual)
    :total('Prima anual cotizada',m.annual);
  const links=[['s-plan','Plan'],['s-pagos','Pagos'],...(m.timeline?.points?.length?[['s-proyeccion','Proyección']]:[]),['s-coberturas','Coberturas'],['s-contacto','Contacto']]
    .map(([id,label])=>`<a href="#${id}" data-goto="${id}">${label}</a>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Propuesta Aguilar · ${esc(m.client)}</title>
<style>${STYLE}</style></head><body><div class="proposal ${theme}">
<header class="hero"><div class="wrap">
<div class="logos">${brand}${insurer}</div>
<div class="hero-grid">${art.hero?`<img class="hero-art" alt="" src="${esc(art.hero)}">`:''}<div class="hero-copy">
<p class="kicker">Propuesta ${esc(m.productName)} · ${esc(longDate(m.issuedAt))}</p>
<h1>${esc(m.client==='Apreciable'?'Tu propuesta':m.client)}</h1>
</div></div>
<div class="figures">
<div class="sum"><span>Suma asegurada base</span><strong>${esc(mx(m.sa))}</strong><small>En pesos (MXN)</small></div>
<div class="installment"><span>Pago <span data-hero-name style="display:inline">${esc(selected.descripcion.toLowerCase())}</span>${m.savings>0?', con tu ahorro incluido':''}</span><strong data-hero-amount>${esc(mx(selected.prima))}</strong><small data-hero-count>${count(selected)} · Total anualizado ${esc(mx(selected.anualizada))}</small></div>
</div>
<a class="cta" href="#s-plan" data-goto="s-plan">Ver mi plan</a>
</div></header>
<main class="wrap">
<nav class="sections" aria-label="Secciones de la propuesta">${links}</nav>
${m.event?`<section class="banner" role="note"><p>${esc(m.event.heading)}</p><strong>${esc(m.event.title)}</strong><small>${esc(m.event.disclaimer)}</small></section>`:''}
<section class="block" id="s-plan" tabindex="-1">${heading(art,'calendar','Tu plan')}<div class="body">
<dl class="facts"><div><dt>Edad</dt><dd>${m.age} años</dd></div><div><dt>Hábito</dt><dd>${esc(m.habit)}</dd></div><div><dt>Plazo de pago</dt><dd>${esc(m.plan)}</dd></div><div><dt>Protección</dt><dd>${esc(m.plazo)}</dd></div></dl>
<p class="explain">Cotización de ${esc(m.productName)} con una suma asegurada base de ${esc(mx(m.sa))}. Las protecciones que incluye y su prima anual aparecen en Coberturas.</p>
</div></section>
<section class="block" id="s-pagos" tabindex="-1">${heading(art,'wallet','Formas de pago','Importes del resultado actual del cotizador, con los recargos de cada modalidad.')}<div class="body">
<div class="choices" role="group" aria-label="Modalidad de pago">${pagos}</div>
<div class="chosen" aria-live="polite"><span>Modalidad elegida: <b data-pay-name>${esc(selected.descripcion)}</b>. Importe por recibo</span><strong data-pay-amount>${esc(mx(selected.prima))}</strong>
<dl class="chosen-facts"><div data-pay-count>${count(selected)}</div><div>Total anualizado <b data-pay-total>${esc(mx(selected.anualizada))}</b></div></dl></div>
</div></section>
${lifeSection(m,art)}
<section class="block" id="s-coberturas" tabindex="-1">${heading(art,'shield','Coberturas','Lo que incluye esta cotización.')}<div class="body">
<ul class="covers">${rows}</ul>
<dl class="totals">${totals}</dl>
</div></section>
<section class="block" id="s-contacto" tabindex="-1">${heading(art,'contact','Cuenta conmigo','Resolvemos tus dudas y revisamos juntos las opciones.')}<div class="body">
<p class="advisor">${esc(m.agent.name||'Aguilar y Asociados')}</p>
<p class="reach">${[m.agent.phone,m.agent.email].filter(Boolean).map(esc).join(' · ')}</p>
${actions?`<div class="actions">${actions}</div>`:''}
${art.closing?`<img class="closing-art" alt="" src="${esc(art.closing)}">`:''}
</div></section>
<footer class="foot">${art.divider?`<img class="divider" alt="" src="${esc(art.divider)}">`:''}
<p>Cotización informativa sujeta a suscripción, condiciones y confirmación de la aseguradora. No constituye una póliza ni garantiza cobertura vigente. Emitida: ${esc(m.issuedAt)}.</p>
<button type="button" class="print" data-print>Imprimir esta presentación</button></footer>
</main></div><script>(${enhanceProposal.toString()})(document,${JSON.stringify(proposalData(m)).replace(/</g,'\\u003c')});</script></body></html>`;
}
