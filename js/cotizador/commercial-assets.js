// Logos originales y arte editorial empaquetados en el portal. Embebidos para documentos offline.
// Sólo archivos locales de rutas fijas; lo que no pase la validación se omite y
// cada renderer usa su alternativa (texto o trazo simple).
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_BYTES = 600000, MAX_SIDE = 4096;

function validPng(bytes) {
  if (bytes.length < 24 || bytes.length > MAX_BYTES || PNG_SIGNATURE.some((v, i) => bytes[i] !== v)) return false;
  const side = at => bytes[at] * 0x1000000 + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];
  return [side(16), side(20)].every(n => n > 0 && n <= MAX_SIDE);
}
// Los SVG sólo se usan dentro de <img>; aun así se rechaza todo lo que no sea dibujo.
function validSvg(bytes) {
  if (!bytes.length || bytes.length > 60000) return false;
  const src = new TextDecoder().decode(bytes);
  return /^\s*<svg[\s>]/.test(src) && !/<script|<foreignObject|<image|\son\w+\s*=|href\s*=|url\s*\(|<!ENTITY/i.test(src);
}
async function tryDataUri(path) {
  try {
    const response = await fetch(new URL(path, globalThis.document?.baseURI || location.href));
    if (!response.ok) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const svg = path.endsWith('.svg');
    if (!(svg ? validSvg(bytes) : validPng(bytes))) return null;
    let str='';
    for (let i=0;i<bytes.length;i+=0x4000) str += String.fromCharCode(...bytes.subarray(i,i+0x4000));
    return `data:image/${svg ? 'svg+xml' : 'png'};base64,${btoa(str)}`;
  } catch (_) {
    return null;
  }
}
async function firstAvailable(paths){
  for(const path of paths){
    const hit = await tryDataUri(path);
    if (hit) return hit;
  }
  return null;
}

const ICONS = {calendar:'calendar', wallet:'wallet', growth:'growth', shield:'shield', contact:'contact'};
function artPaths(theme) {
  const base = 'assets/commercial/';
  return {
    hero: `${base}${theme === 'rose' ? 'rose/magnolia-branch' : 'blue/heritage-orbit'}`,
    closing: `${base}${theme === 'rose' ? 'rose/magnolia-single' : 'blue/heritage-arch'}`,
    divider: `${base}${theme}/editorial-divider`,
    ...Object.fromEntries(Object.entries(ICONS).map(([key, name]) => [key, `${base}icons/${theme}-${name}`])),
  };
}
async function loadSet(paths, extension) {
  const entries = await Promise.all(Object.entries(paths).map(async ([key, path]) => [key, await tryDataUri(path + extension)]));
  return Object.fromEntries(entries);
}

/** Con `theme` ('blue' | 'rose') agrega el arte: png para pdf-lib y svg para HTML. */
export async function loadCommercialLogos(theme){
  const [aguilar,gnp] = await Promise.all([
    firstAvailable(['assets/Aguilar-logo.png','assets/aguilar-logo.png']),
    firstAvailable(['assets/nautilus/gnplogo-transparent.png','assets/nautilus/gnplogo.png']),
  ]);
  if (theme !== 'blue' && theme !== 'rose') return { aguilar, gnp };
  const paths = artPaths(theme);
  const [png, svg] = await Promise.all([loadSet(paths, '.png'), loadSet(paths, '.svg')]);
  return { aguilar, gnp, art:{theme, png, svg} };
}
