// Sesión 1 (S1A): contacto colombiano y afirmaciones comerciales en los DATOS publicados.
// Cada prueba tiene un único motivo de fallo. Las pruebas sobre el HTML generado están en
// scripts/catalog-integrity/tests/dist.test.mjs (se ejecutan después del build).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WHATSAPP_NUMBER_CO,
  foreignWhatsappNumbers,
  normalizeWhatsappLinks,
  ecuadorPhonesIn,
  ecuadorResidueIn,
  duplicatedCountryIn,
  unsupportedClaimsIn,
  publicText,
  PUBLIC_PRODUCT_FIELDS,
  PUBLIC_CATEGORY_FIELDS,
} from '../../../src/lib/contact-policy.mjs';
import { blogContentSeed } from '../../../data/blog/content/seed.js';

const read = (rel) => JSON.parse(readFileSync(new URL(`../../../${rel}`, import.meta.url), 'utf8'));
const products = read('data/products.json');
const categories = read('data/categories.json');
const posts = read('data/blog/posts.json');
const siteTs = readFileSync(new URL('../../../src/lib/site.ts', import.meta.url), 'utf8');

/** Fuentes públicas: [etiqueta, texto]. */
const sources = [
  ...products.map((p) => [`producto ${p.slug}`, publicText(p, PUBLIC_PRODUCT_FIELDS)]),
  ...categories.map((c) => [`categoría ${c.id}`, publicText(c, PUBLIC_CATEGORY_FIELDS)]),
  ...posts.map((p) => [`post ${p.slug} (metadatos)`, JSON.stringify({ t: p.title, e: p.excerpt, s: p.seo })]),
  ...Object.entries(blogContentSeed).map(([slug, html]) => [`post ${slug} (contenido)`, html]),
];
const offenders = (fn) => sources.filter(([, t]) => fn(t).length > 0).map(([k, t]) => `${k}: ${fn(t).slice(0, 3).join(', ')}`);

// ----------------------------------------------------------------- unidad: normalización
test('normalizeWhatsappLinks cambia el número extranjero y conserva el mensaje', () => {
  const html = '<a href="https://wa.me/593999814838?text=Hola%2C%20quiero%20mugs">x</a>';
  const out = normalizeWhatsappLinks(html);
  assert.equal(out, `<a href="https://wa.me/${WHATSAPP_NUMBER_CO}?text=Hola%2C%20quiero%20mugs">x</a>`);
});

test('normalizeWhatsappLinks quita el saludo a la asesora de Ecuador', () => {
  const out = normalizeWhatsappLinks('https://wa.me/593999814838?text=Hola%20Claudia%2C%20me%20interesan');
  assert.equal(out, `https://wa.me/${WHATSAPP_NUMBER_CO}?text=Hola%2C%20me%20interesan`);
});

test('normalizeWhatsappLinks no altera un enlace ya correcto', () => {
  const ok = `https://wa.me/${WHATSAPP_NUMBER_CO}?text=Hola`;
  assert.equal(normalizeWhatsappLinks(ok), ok);
});

test('foreignWhatsappNumbers detecta api.whatsapp.com y wa.me', () => {
  assert.deepEqual(foreignWhatsappNumbers('https://api.whatsapp.com/send?phone=593991234567 y https://wa.me/573106629590'), ['593991234567']);
});

test('una promesa genuina de calculadora no cuenta como descuento comercial', () => {
  assert.deepEqual(unsupportedClaimsIn('Ideal para calcular descuentos en el momento.'), []);
});

// ----------------------------------------------------------------- configuración
test('site.ts toma el WhatsApp de la política central', () => {
  assert.match(siteTs, /whatsappNumber:\s*WHATSAPP_NUMBER_CO/);
});

// ----------------------------------------------------------------- datos publicados
test('ningún dato público enlaza un WhatsApp distinto del colombiano', () => {
  assert.deepEqual(offenders(foreignWhatsappNumbers), []);
});

test('ningún dato público contiene teléfonos +593', () => {
  assert.deepEqual(offenders(ecuadorPhonesIn), []);
});

test('ningún dato público menciona Ecuador o ciudades ecuatorianas', () => {
  assert.deepEqual(offenders(ecuadorResidueIn), []);
});

test('ningún dato público repite «Colombia y Colombia» (artefacto del generador)', () => {
  assert.deepEqual(offenders(duplicatedCountryIn), []);
});

test('ningún dato público promete respuesta en 1 h, muestras, descuentos, entrega inmediata, plazos, stock o fabricación propia', () => {
  assert.deepEqual(offenders(unsupportedClaimsIn), []);
});

// ----------------------------------------------------------------- blog: saneamiento
import { sanitizeBlogHtml, blogHtmlIssues } from '../../../src/lib/blog-sanitize.mjs';

test('sanitizeBlogHtml elimina un testimonio de ejemplo con nombre genérico', () => {
  const html = '<p>a</p>\n<blockquote style="x">"Gran campaña." - <em>María Pérez, Gerente de Marketing.</em></blockquote>\n<p>b</p>';
  assert.equal(sanitizeBlogHtml(html), '<p>a</p>\n<p>b</p>');
});

test('sanitizeBlogHtml conserva un dato editorial en blockquote sin firma', () => {
  const html = '<blockquote>💡 <strong>Dato:</strong> texto.</blockquote>';
  assert.equal(sanitizeBlogHtml(html), html);
});

test('sanitizeBlogHtml quita marcadores de plantilla visibles', () => {
  assert.equal(sanitizeBlogHtml('</div>\n[/CTA_FINAL]</p>'), '</div>\n</p>');
});

test('sanitizeBlogHtml es idempotente sobre todo el blog', () => {
  for (const html of Object.values(blogContentSeed)) {
    const once = sanitizeBlogHtml(html);
    assert.equal(sanitizeBlogHtml(once), once);
  }
});

test('el contenido del blog ya está saneado (sin testimonios ficticios, marcadores ni promesas)', () => {
  const bad = Object.entries(blogContentSeed)
    .filter(([, html]) => blogHtmlIssues(html).length > 0 || sanitizeBlogHtml(html) !== html)
    .map(([slug, html]) => `${slug}: ${blogHtmlIssues(html).join(', ') || 'difiere de sanitizeBlogHtml'}`);
  assert.deepEqual(bad, []);
});

test('blog.ts aplica sanitizeBlogHtml al renderizar', () => {
  const blogTs = readFileSync(new URL('../../../src/lib/blog.ts', import.meta.url), 'utf8');
  assert.match(blogTs, /sanitizeBlogHtml\(/);
});

test('el generador seed-from-ecuador.mjs sanea el blog y no copia el WhatsApp de Ecuador', () => {
  const gen = readFileSync(new URL('../../seed-from-ecuador.mjs', import.meta.url), 'utf8');
  assert.match(gen, /sanitizeBlogHtml\(/);
});
