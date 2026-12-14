// Sesión 1 (S1B–S1E): pruebas sobre el HTML GENERADO (lo que se despliega).
// Se ejecutan después de `astro build`:  node --test scripts/catalog-integrity/tests/
// DIST=<carpeta> permite auditar otro build (p. ej. el de producción como línea base).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createImageHealth, IMAGE_STATUS as S, PLACEHOLDER_PRODUCT_IMAGE } from '../../../src/lib/image-health.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dist = path.resolve(process.env.DIST ?? path.join(root, 'dist'));
const read = (rel) => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const products = read('data/products.json');
const categories = read('data/categories.json');
const manifest = read('data/image-health.json');
// Las imágenes se validan contra lo que realmente se publica (dist), no contra public/.
const health = createImageHealth({ publicDir: dist, manifest });

const FORBIDDEN_HOSTS = /(?:catalogospromocionales|cataprom)\.com/i;
const html = new Map();
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (name.endsWith('.html')) html.set('/' + path.relative(dist, full).replace(/\\/g, '/').replace(/index\.html$/, ''), readFileSync(full, 'utf8'));
  }
})(dist);
const page = (url) => html.get(url) ?? assert.fail(`no existe ${url} en dist`);
const imgs = (h) => [...h.matchAll(/<img\b[^>]*?\bsrc="([^"]+)"/g)].map((m) => m[1]);
const cardsIn = (h) => [...h.matchAll(/<article class="card-product[\s\S]*?<\/article>/g)].map((m) => m[0]);
const productLinks = (h) => [...new Set([...h.matchAll(/href="\/productos\/([^/"]+)\/"/g)].map((m) => m[1]))];

// ----------------------------------------------------------------- imágenes
test('toda <img> publicada es una foto válida (local existente o externa verificada)', () => {
  const bad = new Set();
  for (const [url, h] of html) for (const src of imgs(h)) {
    if (src.startsWith('data:')) continue;
    const st = health.statusOf(src.split('?')[0].startsWith('/') ? src.split('?')[0] : src);
    if (st !== S.LOCAL_VALID && st !== S.EXTERNAL_VALID) bad.add(`${st} ${src}`);
  }
  assert.deepEqual([...bad].slice(0, 20), [], `${bad.size} imágenes no válidas`);
});

test('el placeholder no se usa como foto comercial en ninguna <img>', () => {
  const pages = [...html].filter(([, h]) => imgs(h).includes(PLACEHOLDER_PRODUCT_IMAGE)).map(([u]) => u);
  assert.deepEqual(pages.slice(0, 10), [], `${pages.length} páginas`);
});

test('ninguna página referencia fotos de catalogospromocionales.com / cataprom.com (src, srcset, og, JSON-LD)', () => {
  const pages = [...html].filter(([, h]) => {
    const attrs = [...h.matchAll(/(?:src|srcset|content|href)="([^"]*)"/g)].map((m) => m[1]);
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    return [...attrs, ...ld].some((v) => FORBIDDEN_HOSTS.test(v));
  }).map(([u]) => u);
  assert.deepEqual(pages.slice(0, 10), [], `${pages.length} páginas`);
});

test('el índice de búsqueda no contiene fotos rotas ni del proveedor', () => {
  const idx = JSON.parse(readFileSync(path.join(dist, 'buscar/indice.json'), 'utf8'));
  const bad = idx.p.filter((p) => p[4] && (FORBIDDEN_HOSTS.test(p[4]) || ![S.LOCAL_VALID, S.EXTERNAL_VALID].includes(health.statusOf(p[4]))));
  assert.deepEqual(bad.map((p) => p[0]).slice(0, 10), []);
});

test('la búsqueda conserva TODOS los productos, con o sin foto (búsqueda exacta por referencia)', () => {
  const idx = JSON.parse(readFileSync(path.join(dist, 'buscar/indice.json'), 'utf8'));
  assert.equal(idx.p.length, products.length);
  const refs = new Set(idx.p.map((p) => p[3]));
  const missing = products.filter((p) => p.sourceProductId && !refs.has(p.sourceProductId)).map((p) => p.slug);
  assert.deepEqual(missing, []);
  const providerRefs = new Set(idx.p.map((p) => p[6]).filter(Boolean));
  const missingRef = products.filter((p) => p.referencia_proveedor && !providerRefs.has(p.referencia_proveedor)).map((p) => p.slug);
  assert.deepEqual(missingRef.slice(0, 10), [], `${missingRef.length} REF de proveedor fuera del índice`);
});

// ----------------------------------------------------------------- home y categorías
test('home: la cartelera y los destacados muestran solo productos con foto válida', () => {
  const h = page('/');
  const pending = (h.match(/data-photo-pending/g) ?? []).length;
  assert.equal(pending, 0, 'la home no debe mostrar tarjetas sin foto');
  const broken = imgs(h).filter((src) => !src.startsWith('data:') && ![S.LOCAL_VALID, S.EXTERNAL_VALID].includes(health.statusOf(src)));
  assert.deepEqual(broken, [], 'la home no debe tener fotos rotas');
  assert.ok(imgs(h).filter((s) => s.startsWith('/images/products/')).length >= 20, 'la cartelera de la home debe tener fotos');
});

test('/categorias/: las 37 tarjetas tienen foto local válida (sin tarjetas negras)', () => {
  const h = page('/categorias/');
  for (const c of categories) {
    // La tarjeta es el enlace que contiene el bloque de imagen (el menú enlaza la misma URL sin imagen).
    const card = [...h.matchAll(new RegExp(`<a[^>]+href="/categorias/${c.slug}/"[^>]*>[\\s\\S]*?</a>`, 'g'))].map((m) => m[0]).find((a) => /<img|data-photo-pending|aspect-/.test(a));
    assert.ok(card, `falta la tarjeta de ${c.slug}`);
    const src = imgs(card)[0];
    assert.equal(src && health.statusOf(src), S.LOCAL_VALID, `${c.slug}: ${src}`);
  }
});

test('relacionados: solo productos con foto válida', () => {
  const bad = [];
  for (const p of products) {
    const h = html.get(`/productos/${p.slug}/`);
    const rel = h?.split('También te puede interesar')[1];
    if (!rel) continue;
    const relImgs = imgs(rel.split('</section>')[0]);
    if (/data-photo-pending/.test(rel.split('</section>')[0]) || relImgs.some((src) => health.statusOf(src) !== S.LOCAL_VALID && health.statusOf(src) !== S.EXTERNAL_VALID)) bad.push(p.slug);
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} fichas`);
});

// ----------------------------------------------------------------- URLs, huérfanos y paginación
test('se conservan todas las URLs de producto (una página 200 por producto, ninguna extra)', () => {
  const pages = [...html.keys()].filter((u) => /^\/productos\/[^/]+\/$/.test(u)).map((u) => u.split('/')[2]).sort();
  assert.deepEqual(pages, products.map((p) => p.slug).sort());
});

test('ningún producto queda huérfano: todos aparecen en el listado de alguna categoría', () => {
  const listed = new Set();
  for (const [url, h] of html) if (url.startsWith('/categorias/') && url !== '/categorias/') for (const s of productLinks(h)) listed.add(s);
  const orphans = products.filter((p) => !listed.has(p.slug)).map((p) => p.slug);
  assert.deepEqual(orphans.slice(0, 20), [], `${orphans.length} huérfanos`);
});

test('paginación: cada categoría lista todos sus productos una sola vez entre sus páginas', () => {
  for (const c of categories) {
    const urls = [...html.keys()].filter((u) => u === `/categorias/${c.slug}/` || u.startsWith(`/categorias/${c.slug}/pagina/`));
    const slugs = urls.flatMap((u) => cardsIn(html.get(u)).map((card) => card.match(/href="\/productos\/([^/"]+)\//)[1]));
    const expected = products.filter((p) => p.categoryId === c.id || (p.secondaryCategoryIds ?? []).includes(c.id)).map((p) => p.slug);
    assert.equal(new Set(slugs).size, slugs.length, `${c.slug}: repetidos entre páginas`);
    assert.deepEqual([...slugs].sort(), [...expected].sort(), `${c.slug}: listado incompleto`);
  }
});

test('categorías: las fichas con foto válida van primero', () => {
  for (const c of categories) {
    const first = html.get(`/categorias/${c.slug}/`);
    const flags = cardsIn(first).map((card) => !/data-photo-pending/.test(card));
    const firstPending = flags.indexOf(false);
    if (firstPending >= 0) assert.ok(!flags.slice(firstPending).includes(true), `${c.slug}: foto después de una tarjeta sin foto`);
  }
});

test('sitemap: incluye toda ficha indexable y ninguna noindex (la falta de foto no cambia la indexabilidad)', () => {
  const sm = readdirSync(dist).filter((f) => /^sitemap-\d+\.xml$/.test(f)).map((f) => readFileSync(path.join(dist, f), 'utf8')).join('');
  const inSitemap = new Set([...sm.matchAll(/<loc>https:\/\/www\.kspromocionales\.co\/productos\/([^/<]+)\/<\/loc>/g)].map((m) => m[1]));
  const bad = [];
  for (const p of products) {
    const noindex = /<meta name="robots" content="noindex/.test(html.get(`/productos/${p.slug}/`) ?? '');
    if (noindex === inSitemap.has(p.slug)) bad.push(`${p.slug} noindex=${noindex}`);
  }
  assert.deepEqual(bad.slice(0, 10), []);
});

// ----------------------------------------------------------------- cotización
test('flujo de cotización: cada ficha tiene el botón con datos coherentes y existe /mi-cotizacion/', () => {
  assert.ok(existsSync(path.join(dist, 'mi-cotizacion/index.html')));
  const bad = [];
  for (const p of products) {
    const h = html.get(`/productos/${p.slug}/`) ?? '';
    const btn = h.match(/<button[^>]*data-add-to-quote[^>]*>/)?.[0] ?? '';
    const img = btn.match(/data-image="([^"]*)"/)?.[1];
    if (!btn.includes(`data-slug="${p.slug}"`) || img === undefined || (img && health.statusOf(img) !== S.LOCAL_VALID && health.statusOf(img) !== S.EXTERNAL_VALID)) bad.push(p.slug);
  }
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} fichas`);
});
