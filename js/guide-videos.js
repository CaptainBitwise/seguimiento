// Biblioteca de videos de la sección Ayuda y Guía.
// Los archivos se entregan desde el mismo servidor del portal. Si más adelante
// se migran a Supabase Storage, actualizar únicamente la propiedad "src".
// Los videos no forman parte del cache offline del Service Worker.
const videos = [
  {
    id: 'llenado-h107',
    number: '01',
    title: 'Llenado del H107 en el Portal Aguilar',
    description: 'Aprende a llenar el formato H107 utilizando el generador del portal.',
    duration: '2 min 46 s',
    orientation: 'horizontal',
    src: './assets/guias/llenado-h107-portal-aguilar.mp4',
  },
  {
    id: 'subir-h107',
    number: '02',
    title: 'Cómo subir el H107 en la App Intermediarios',
    description: 'Sigue el procedimiento desde tu celular para cargar el H107 en la aplicación de intermediarios.',
    duration: '3 min 26 s',
    orientation: 'vertical',
    src: './assets/guias/subir-h107-app-intermediarios.mp4',
  },
];

export function videoGuides(showGenerator = false) {
  return `<section class="video-guides" aria-labelledby="video-guides-heading">
    <div class="video-guides__intro">
      <div><p class="eyebrow">BIBLIOTECA DE TUTORIALES</p>
        <h2 id="video-guides-heading">Guías en video</h2>
        <p>Realiza el trámite H107 siguiendo estos dos videos, en orden.</p>
      </div>
      <span class="video-guides__count">2 videos</span>
    </div>
    <div class="video-guides__items">${videos.map(v => `
      <article class="video-guide" aria-labelledby="video-guide-${v.id}">
        <div class="video-guide__info">
          <div class="video-guide__top"><span class="video-guide__step">${v.number}</span><span class="video-guide__type">${v.orientation === 'horizontal' ? 'Video horizontal' : 'Video vertical'}</span></div>
          <h3 id="video-guide-${v.id}">${v.title}</h3>
          <p>${v.description}</p>
          <div class="video-guide__meta"><span>▶ ${v.duration}</span><span>Reproducir a tu ritmo</span></div>
          ${v.id === 'llenado-h107' && showGenerator ? '<button type="button" class="button secondary" data-route="h107">Abrir generador H107 →</button>' : ''}
        </div>
        <div class="video-guide__player ${v.orientation === 'vertical' ? 'video-guide__player--vertical' : 'video-guide__player--horizontal'}">
          <video controls playsinline preload="none" aria-label="${v.title}" width="${v.orientation === 'vertical' ? 576 : 1280}" height="${v.orientation === 'vertical' ? 1280 : 720}">
            <source src="${v.src}" type="video/mp4">
            Tu navegador no admite este formato de video.
          </video>
        </div>
      </article>`).join('')}
    </div>
  </section>`;
}
