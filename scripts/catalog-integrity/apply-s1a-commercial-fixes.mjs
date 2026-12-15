#!/usr/bin/env node
// Sesión 1 (S1A) — correcciones comerciales dirigidas, revisadas caso a caso.
//
// No es un reemplazo masivo: cada edición nombra el producto/categoría/post, el campo y el texto
// exacto, y falla si el texto no aparece las veces esperadas (así una segunda ejecución o un
// cambio en los datos no edita nada por accidente). Modo por defecto: simulación.
//   node scripts/catalog-integrity/apply-s1a-commercial-fixes.mjs           → informe
//   node scripts/catalog-integrity/apply-s1a-commercial-fixes.mjs --apply   → escribe
//
// Motivo (aprobación S0, §3): retirar WhatsApp de Ecuador, promesas sin respaldo (respuesta en
// 1 h, muestras, descuentos, entrega inmediata, stock) y residuos de Ecuador visibles.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sanitizeBlogHtml, blogHtmlIssues } from '../../src/lib/blog-sanitize.mjs';

const root = new URL('../../', import.meta.url);
const file = (rel) => fileURLToPath(new URL(rel, root));
const APPLY = process.argv.includes('--apply');
const log = [];

// ------------------------------------------------------------------ utilidades
function replaceExact(obj, field, from, to, expected = 1, label = '') {
  const value = obj[field];
  // Idempotencia: si el texto original ya no está y el reemplazo sí (o era una eliminación), la
  // edición ya se aplicó en una ejecución anterior.
  const present = Array.isArray(value) ? value.includes(from) : String(value).includes(from);
  const applied = to === null || to === '' || (Array.isArray(value) ? value.includes(to) : String(value).includes(to));
  if (!present && applied) return;
  if (Array.isArray(value)) {
    const n = value.filter((v) => v === from).length;
    if (n !== expected) throw new Error(`${label}.${field}: se esperaban ${expected} elementos "${from}", hay ${n}`);
    obj[field] = to === null ? value.filter((v) => v !== from) : value.map((v) => (v === from ? to : v));
  } else {
    const n = String(value).split(from).length - 1;
    if (n !== expected) throw new Error(`${label}.${field}: se esperaban ${expected} apariciones de "${from}", hay ${n}`);
    obj[field] = String(value).split(from).join(to);
  }
  log.push({ target: label, field, from, to: to ?? '(eliminado)' });
}

// ------------------------------------------------------------------ productos
const productsPath = file('data/products.json');
const products = JSON.parse(readFileSync(productsPath, 'utf8'));
const bySlug = new Map(products.map((p) => [p.slug, p]));
const P = (slug) => {
  const p = bySlug.get(slug);
  if (!p) throw new Error(`producto inexistente: ${slug}`);
  return p;
};

// Descuentos no documentados en metadescripciones/descripciones: se elimina solo la promesa.
const DISCOUNT_TAILS = [
  ['pascal-stylus-neon-4-1-7929', 'seoDescription', 'Cotiza tu pedido ahora con descuentos especiales.', 'Cotiza tu pedido ahora.'],
  ['portanotas-yakari-oferta-9890', 'seoDescription', 'Cotiza tu pedido con descuentos especiales ahora.', 'Cotiza tu pedido ahora.'],
  ['set-bbq-novak-10065', 'seoDescription', 'Cotiza ahora en Colombia con descuentos especiales.', 'Cotiza ahora en Colombia.'],
  ['libreta-igor-jumbo-11119', 'seoDescription', 'Cotiza hoy en Colombia con descuentos especiales.', 'Cotiza hoy en Colombia.'],
  ['reloj-de-pared-tremont-produccion-nacional-8743', 'seoDescription', 'Cotiza hoy en Colombia con descuentos especiales.', 'Cotiza hoy en Colombia.'],
  ['cable-multicargador-tyler-10129', 'seoDescription', 'Cotiza ahora en Colombia con descuentos especiales.', 'Cotiza ahora en Colombia.'],
  ['lapiz-rojo-check-para-contabilidad-11000', 'seoDescription', 'Cotiza tu pedido hoy con descuentos por volumen.', 'Cotiza tu pedido hoy.'],
  ['borrador-school-10999', 'seoDescription', 'Cotiza ahora en Colombia con descuentos especiales.', 'Cotiza ahora en Colombia.'],
  ['puerto-usb-casiuss-eco-10744', 'seoDescription', 'Cotiza tu pedido hoy con descuentos especiales.', 'Cotiza tu pedido hoy.'],
  ['speaker-bluetooth-twin-karaoke-10976', 'seoDescription', 'Cotiza tu regalo promocional en Colombia con descuentos especiales.', 'Cotiza tu regalo promocional en Colombia.'],
  ['puerto-usb-julius-10877', 'seoDescription', 'Cotiza ahora en Colombia con descuentos especiales.', 'Cotiza ahora en Colombia.'],
  ['boligrafo-landon-10662', 'seoDescription', 'Cotiza ahora en Colombia con descuentos especiales.', 'Cotiza ahora en Colombia.'],
  ['boligrafo-jovi-metalizado-10022', 'seoDescription', 'Cotiza hoy tu pedido con descuentos.', 'Cotiza hoy tu pedido.'],
  ['paraguas-kahlo-urban-travel-23-10894', 'seoDescription', 'Cotiza tu pedido hoy con descuentos especiales.', 'Cotiza tu pedido hoy.'],
  ['mini-paraguas-maverick-21-9426-3878', 'seoDescription', 'Cotiza tu pedido hoy con descuentos por volumen.', 'Cotiza tu pedido hoy.'],
  ['reloj-wall-bamboo-personalizado', 'description', '¡Cotiza ahora con descuentos por volumen!', '¡Cotiza ahora!'],
  ['reloj-wall-bamboo-personalizado', 'seoDescription', '¡Cotiza ahora con descuentos por volumen!', '¡Cotiza ahora!'],
  ['opera-roller-personalizado-colombia', 'description', '¡Cotiza ahora con descuentos por volumen!', '¡Cotiza ahora!'],
  ['opera-roller-personalizado-colombia', 'seoDescription', '¡Cotiza ahora con descuentos por volumen!', '¡Cotiza ahora!'],
  ['bolsa-metalizada-hologram-personalizada-colombia', 'description', '¡Cotiza ahora con descuento!', '¡Cotiza ahora!'],
  ['bolsa-metalizada-hologram-personalizada-colombia', 'seoDescription', '¡Cotiza ahora con descuento!', '¡Cotiza ahora!'],
  ['boligrafo-tempo-personalizado', 'description', '¡Cotiza ahora con descuento!', '¡Cotiza ahora!'],
  ['boligrafo-tempo-personalizado', 'seoDescription', '¡Cotiza ahora con descuento!', '¡Cotiza ahora!'],
  ['botilito-plastico-cork-650ml-oferta-9012', 'seoDescription', ' Pedidos mayoristas con descuentos.', ''],
];
for (const [slug, field, from, to] of DISCOUNT_TAILS) replaceExact(P(slug), field, from, to, 1, slug);

// Stock y entrega sin actualización verificable.
const STOCK = [
  ['botilito-energy-pvc-produccion-nacional-stock-telefonicamente-7793', 'seoDescription', ' Stock disponible.', ''],
  // Nota interna del proveedor dentro del nombre visible; el slug (URL) no cambia.
  ['botilito-energy-pvc-produccion-nacional-stock-telefonicamente-7793', 'name', 'Botilito Energy Pvc Producción Nacional - Stock Telefonicamente', 'Botilito Energy PVC Producción Nacional'],
  ['botilito-plastico-personalizado-650ml', 'description', ' Stock disponible.', ''],
  ['botilito-plastico-personalizado-650ml', 'seoDescription', ' Stock disponible.', ''],
  ['estuche-aluminio-personalizado-colombia', 'description', ' Stock disponible.', ''],
  ['estuche-aluminio-personalizado-colombia', 'seoDescription', ' Stock disponible.', ''],
  ['estuche-aluminio-personalizado-colombia', 'story', 'Con stock disponible de 3.711 unidades, puedes ejecutar campañas de escala sin demoras. ', ''],
  ['llavero-pop-personalizado-silicona', 'story', 'Contamos con stock disponible y opciones de personalización flexible.', 'Ofrecemos opciones de personalización flexibles.'],
  ['portatarjetas-antiestres-personalizado', 'story', ' Con stock disponible, puedes comenzar tus entregas sin demoras.', ''],
  ['pelota-antiestres-personalizada-67cm', 'story', ' Con stock disponible en cantidades que permiten campañas desde pequeños equipos hasta grandes conglomerados empresariales.', ''],
  ['boligrafo-ventura-clean-set-articulos-promocionales', 'story', ' El stock disponible asegura entregas sin demoras.', ''],
  ['set-boligrafo-portaminas-bamboo-personalizado', 'story', 'Con stock disponible y precios competitivos para volúmenes, personaliza hoy mismo', 'Personaliza hoy mismo'],
];
for (const [slug, field, from, to] of STOCK) replaceExact(P(slug), field, from, to, 1, slug);
replaceExact(P('audifono-bluetooth-2-en-1-libertad-total-al-volante-9587'), 'features', 'Disponible para entrega inmediata', null, 1, 'audifono-bluetooth-2-en-1-libertad-total-al-volante-9587');
replaceExact(P('bajalenguas-plastico-produccion-nacional-7955'), 'features', 'Producción nacional que garantiza entrega en 5–10 días hábiles a Colombia sin intermediarios', null, 1, 'bajalenguas-plastico-produccion-nacional-7955');

// Residuos de Ecuador en usos sugeridos (visibles en «Ideal para»).
replaceExact(P('termo-zeus-500-ml-4432'), 'useCases', 'Regalos corporativos para clientes en quito y guayaquil', 'Regalos corporativos para clientes', 1, 'termo-zeus-500-ml-4432');
replaceExact(P('botilito-dual-rpet-700-ml-13487'), 'useCases', 'Merchandising deportivo en equipos y academias de futbol pichincha y costa', 'Merchandising deportivo en equipos y academias de fútbol', 1, 'botilito-dual-rpet-700-ml-13487');
replaceExact(P('botilito-dual-rpet-700-ml-13487'), 'useCases', 'Obsequios para eventos de salud y bienestar en clinicas privadas quito guayaquil', 'Obsequios para eventos de salud y bienestar en clínicas privadas', 1, 'botilito-dual-rpet-700-ml-13487');

// Plazos de entrega concretos y fabricación propia, sin evidencia.
replaceExact(P('morral-backpack-rush-produccion-nacional-6901'), 'features', 'Producción nacional que garantiza entregas en 2–3 semanas y costos competitivos sin intermediarios internacionales', 'Producción nacional', 1, 'morral-backpack-rush-produccion-nacional-6901');
replaceExact(P('libreta-con-portalapices-produccion-nacional-7687'), 'features', 'Producción nacional garantiza entregas en 7-10 días hábiles a Bucaramanga, Bogotá, Medellín, Bogotá y', 'Producción nacional', 1, 'libreta-con-portalapices-produccion-nacional-7687');
replaceExact(P('calendario-perpetuo-produccion-nacional-7513'), 'story', 'Además, al ser un producto de producción nacional y fabricado internamente por KS Promocionales, no solo apoyamos la industria local, sino que garantizamos un control de calidad riguroso y tiempos de entrega eficientes, claves para su planificación.', 'Además, es un producto de producción nacional.', 1, 'calendario-perpetuo-produccion-nacional-7513');

// «Colombia y Colombia»: artefacto del reemplazo Ecuador→Colombia del generador.
const DUP_COUNTRY = [
  ['paraguas-colombia-27-5913', 'shortDescription', 'en Colombia y Colombia.', 'en Colombia.'],
  ['paraguas-colombia-27-5913', 'story', 'En el dinámico mundo empresarial de Colombia y Colombia,', 'En el dinámico mundo empresarial de Colombia,'],
  ['paraguas-colombia-27-5913', 'seoTitle', '| Colombia y Colombia', '| KS Promocionales'],
  ['maracas-colombia-produccion-nacional-5683', 'seoTitle', '| Colombia y Colombia', '| KS Promocionales'],
  ['maracas-colombia-produccion-nacional-5683', 'seoDescription', 'Cotiza en Colombia y Colombia con KS Promocionales', 'Cotiza en Colombia con KS Promocionales'],
  ['maracas-colombia-produccion-nacional-5683', 'story', 'empresas de entretenimiento en Colombia y Colombia,', 'empresas de entretenimiento en Colombia,'],
  ['vuvuzela-colombia-produccion-nacional-5682', 'description', 'para empresas en Colombia y Colombia.', 'para empresas en Colombia.'],
  ['vuvuzela-colombia-produccion-nacional-5682', 'seoTitle', '| Colombia y Colombia', '| KS Promocionales'],
  ['vuvuzela-colombia-produccion-nacional-5682', 'seoDescription', 'tu pedido en Colombia y Colombia.', 'tu pedido en Colombia.'],
  ['boligrafo-flaggy-colombia-13287', 'story', 'corporativo de Colombia y Colombia,', 'corporativo de Colombia,'],
  ['boligrafo-flaggy-colombia-13287', 'seoTitle', '| Colombia y Colombia', '| KS Promocionales'],
  ['boligrafo-ventura-colombia-13349', 'story', 'empresarial de Colombia y Colombia,', 'empresarial de Colombia,'],
  ['boligrafo-ventura-colombia-13349', 'seoTitle', '| Colombia y Colombia', '| KS Promocionales'],
  ['paraguas-colombia-27-5913-3858', 'description', 'para empresas en Colombia y Colombia.', 'para empresas en Colombia.'],
  ['paraguas-colombia-27-5913-3858', 'seoDescription', 'para empresas en Colombia y Colombia.', 'para empresas en Colombia.'],
  ['paraguas-colombia-27-5913-3858', 'story', 'En Colombia y Colombia, donde', 'En Colombia, donde'],
];
for (const [slug, field, from, to] of DUP_COUNTRY) replaceExact(P(slug), field, from, to, 1, slug);
{
  const p = P('paraguas-colombia-27-5913-3858');
  const old = p.features.find((f) => f.endsWith('como Colombia y Colombia'));
  if (old) replaceExact(p, 'features', old, old.replace('como Colombia y Colombia', 'como las de muchas ciudades de Colombia'), 1, p.slug);
}
for (const slug of ['set-ml-383-ii-13606', 'bolsa-en-algodon-vera-140gr-13614', 'bolsa-en-algodon-alva-100gr-13615', 'bolsa-en-algodon-nara-13616', 'sporty-bag-en-algodon-zetta-140gr-13617']) {
  replaceExact(P(slug), 'features', 'Entrega en Colombia y Colombia', 'Entrega en Colombia', 1, slug);
}

// ------------------------------------------------------------------ categorías
const categoriesPath = file('data/categories.json');
const categories = JSON.parse(readFileSync(categoriesPath, 'utf8'));
const C = (id) => categories.find((c) => c.id === id) ?? (() => { throw new Error(`categoría inexistente: ${id}`); })();
replaceExact(C('confeccion'), 'h1', 'Camisetas y Confección Corporativa Personalizada Ecuador', 'Camisetas y Confección Corporativa Personalizada en Colombia', 1, 'confeccion');
replaceExact(C('confeccion'), 'h2Editorial', 'Confección Corporativa y Uniformes para Empresas en Ecuador', 'Confección Corporativa y Uniformes para Empresas en Colombia', 1, 'confeccion');
const bomba = C('precio-bomba');
replaceExact(bomba, 'description', 'Ofertas especiales con los mejores precios en artículos promocionales. Aprovecha descuentos exclusivos para tu marca.', 'Artículos promocionales de bajo costo unitario, pensados para campañas de alto volumen con tu marca.', 1, 'precio-bomba');
replaceExact(bomba, 'story', 'Descubre nuestras ofertas más competitivas en productos promocionales. Precios especiales por tiempo limitado para impulsar tu marca.', 'Una selección de productos promocionales de bajo costo unitario para impulsar tu marca en campañas masivas.', 1, 'precio-bomba');
replaceExact(bomba, 'seoDescription', 'Ofertas especiales en artículos promocionales con logo. Descuentos exclusivos. Envíos en Colombia. ¡Cotiza por WhatsApp!', 'Artículos promocionales con logo de bajo costo unitario para campañas masivas. Envíos en Colombia. ¡Cotiza por WhatsApp!', 1, 'precio-bomba');
replaceExact(bomba, 'benefits', 'Precios especiales', 'Bajo costo unitario', 1, 'precio-bomba');
replaceExact(bomba, 'benefits', 'Descuentos exclusivos', 'Ideal para alto volumen', 1, 'precio-bomba');
replaceExact(bomba, 'benefits', 'Stock limitado', 'Personalización con tu logo', 1, 'precio-bomba');

// ------------------------------------------------------------------ blog (seed.js)
// Reglas centralizadas en src/lib/blog-sanitize.mjs (las mismas que usa el generador y el render).
const seedPath = file('data/blog/content/seed.js');
const seedRaw = readFileSync(seedPath, 'utf8');
const SEED_HEADER = seedRaw.slice(0, seedRaw.indexOf('export const blogContentSeed = '));
const seedEntries = JSON.parse(seedRaw.match(/export const blogContentSeed = ([\s\S]*);\s*$/)[1]);
for (const [slug, html] of Object.entries(seedEntries)) {
  const clean = sanitizeBlogHtml(html);
  if (clean !== html) {
    const wa = (html.match(/wa\.me\/593\d+/g) ?? []).length;
    const issues = blogHtmlIssues(html);
    log.push({ target: `blog ${slug}`, field: 'html', from: `${html.length} caracteres; WhatsApp EC ${wa}; ${issues.join(', ')}`, to: `${clean.length} caracteres` });
    seedEntries[slug] = clean;
  }
}
const seed = SEED_HEADER + `export const blogContentSeed = ${JSON.stringify(seedEntries, null, 2)};\n`;

// ------------------------------------------------------------------ salida
const asCrlf = (s) => s.replace(/\r?\n/g, '\r\n');
console.log(JSON.stringify(log, null, 1));
console.log(`\n${log.length} ediciones${APPLY ? ' aplicadas' : ' (simulación; usa --apply para escribir)'}.`);
if (APPLY) {
  writeFileSync(productsPath, asCrlf(JSON.stringify(products, null, 2)), 'utf8');
  writeFileSync(categoriesPath, asCrlf(JSON.stringify(categories, null, 2) + '\n'), 'utf8');
  writeFileSync(seedPath, asCrlf(seed), 'utf8');
}
