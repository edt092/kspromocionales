// Sesión 1 (S1B): salud de imágenes e integridad del catálogo en los DATOS.
// Las comprobaciones sobre el HTML generado están en scripts/catalog-integrity/tests/dist.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  IMAGE_STATUS as S,
  PLACEHOLDER_PRODUCT_IMAGE,
  sniffImageType,
  readImageSize,
  classifyExternalProbes,
  createImageHealth,
} from '../../../src/lib/image-health.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (rel) => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const products = read('data/products.json');
const categories = read('data/categories.json');
const manifest = read('data/image-health.json');
const known = read('scripts/catalog-integrity/baseline/known-duplicates.json');
const health = createImageHealth({ publicDir: path.join(root, 'public'), manifest });

// Una foto real del repositorio para las pruebas con archivos.
const REAL_PHOTO = products.map((p) => p.images?.[0]).find((s) => s?.startsWith('/images/products/') && s.endsWith('.jpg') && health.statusOf(s) === S.LOCAL_VALID);

function sandbox() {
  const dir = mkdtempSync(path.join(tmpdir(), 'ksp-img-'));
  mkdirSync(path.join(dir, 'images/products'), { recursive: true });
  return { dir, put: (rel, data) => writeFileSync(path.join(dir, rel), data), copy: (rel) => copyFileSync(path.join(root, 'public', REAL_PHOTO), path.join(dir, rel)), done: () => rmSync(dir, { recursive: true, force: true }) };
}

// ----------------------------------------------------------------- binario
test('sniffImageType reconoce JPEG real', () => {
  assert.equal(sniffImageType(readFileSync(path.join(root, 'public', REAL_PHOTO))), 'jpeg');
});

test('sniffImageType detecta HTML servido como imagen', () => {
  assert.equal(sniffImageType(Buffer.from('<!DOCTYPE html><html><body>404</body></html>')), 'html');
});

test('readImageSize lee dimensiones de un JPEG real', () => {
  const size = readImageSize(readFileSync(path.join(root, 'public', REAL_PHOTO)));
  assert.ok(size && size.width >= 120 && size.height >= 120, JSON.stringify(size));
});

// ----------------------------------------------------------------- sondas externas
const at = (iso, ok = false) => ({ at: iso, ok });
test('sin sondas → PENDING_REVIEW', () => assert.equal(classifyExternalProbes([]), S.PENDING_REVIEW));
test('dos fallos el mismo día → TEMPORARY_FAILURE', () => {
  assert.equal(classifyExternalProbes([at('2026-12-14T13:24:00Z'), at('2026-12-14T13:47:00Z')]), S.TEMPORARY_FAILURE);
});
test('tres fallos en dos días UTC y ≥24 h → CONFIRMED_BROKEN', () => {
  assert.equal(classifyExternalProbes([at('2026-12-14T13:24:00Z'), at('2026-12-14T13:47:00Z'), at('2026-12-15T14:00:00Z')]), S.CONFIRMED_BROKEN);
});
test('tres fallos en días distintos pero <24 h → TEMPORARY_FAILURE', () => {
  assert.equal(classifyExternalProbes([at('2026-12-14T13:24:00Z'), at('2026-12-14T23:50:00Z'), at('2026-12-15T00:10:00Z')]), S.TEMPORARY_FAILURE);
});
test('un éxito posterior reinicia el conteo', () => {
  assert.equal(classifyExternalProbes([at('2026-12-10T00:00:00Z'), at('2026-12-11T01:00:00Z'), at('2026-12-12T02:00:00Z'), at('2026-12-13T00:00:00Z', true)]), S.EXTERNAL_VALID);
});

// ----------------------------------------------------------------- archivos locales
test('foto local real → LOCAL_VALID', () => {
  const sb = sandbox();
  sb.copy('images/products/ok.jpg');
  assert.equal(createImageHealth({ publicDir: sb.dir }).statusOf('/images/products/ok.jpg'), S.LOCAL_VALID);
  sb.done();
});

test('archivo .jpg que contiene HTML no es foto', () => {
  const sb = sandbox();
  sb.put('images/products/falsa.jpg', '<!DOCTYPE html><html><body>' + 'x'.repeat(4000) + '</body></html>');
  assert.equal(createImageHealth({ publicDir: sb.dir }).statusOf('/images/products/falsa.jpg'), S.PLACEHOLDER);
  sb.done();
});

test('ruta local inexistente → LOCAL_MISSING', () => {
  const sb = sandbox();
  assert.equal(createImageHealth({ publicDir: sb.dir }).statusOf('/images/products/no-existe.jpg'), S.LOCAL_MISSING);
  sb.done();
});

test('el placeholder nunca es foto comercial', () => {
  assert.equal(health.statusOf(PLACEHOLDER_PRODUCT_IMAGE), S.PLACEHOLDER);
  assert.equal(health.photoOf([PLACEHOLDER_PRODUCT_IMAGE]), null);
});

test('recuperación: al agregar la foto válida el producto vuelve a tener foto', () => {
  const sb = sandbox();
  const images = ['/images/products/nueva.jpg'];
  assert.equal(createImageHealth({ publicDir: sb.dir }).photoOf(images), null);
  sb.copy('images/products/nueva.jpg');
  assert.equal(createImageHealth({ publicDir: sb.dir }).photoOf(images), '/images/products/nueva.jpg');
  sb.done();
});

test('un fallo externo histórico no oculta una foto local válida', () => {
  const sb = sandbox();
  sb.copy('images/products/local.jpg');
  const ext = 'https://proveedor.example/img/1.jpg';
  const h = createImageHealth({ publicDir: sb.dir, manifest: { entries: { [ext]: { probes: [at('2026-12-01T00:00:00Z'), at('2026-12-02T01:00:00Z'), at('2026-12-03T02:00:00Z')] } } } });
  assert.equal(h.statusOf(ext), S.CONFIRMED_BROKEN);
  assert.equal(h.photoOf([ext, '/images/products/local.jpg']), '/images/products/local.jpg');
  sb.done();
});

// ----------------------------------------------------------------- datos del catálogo
test('el manifiesto registra todas las imágenes externas de productos, categorías y blog', () => {
  const posts = read('data/blog/posts.json');
  const ext = new Set([
    ...products.flatMap((p) => p.images ?? []),
    ...categories.map((c) => c.image),
    ...posts.map((p) => p.image),
  ].filter((s) => /^https?:\/\//.test(s ?? '')));
  const missing = [...ext].filter((u) => !manifest.entries?.[u]);
  assert.deepEqual(missing, []);
});

test('las entradas locales del manifiesto guardan SHA-256 completo (64 hex)', () => {
  const bad = Object.entries(manifest.entries ?? {}).filter(([src, e]) => src.startsWith('/') && e.status === S.LOCAL_VALID && !/^[0-9a-f]{64}$/.test(e.sha256 ?? ''));
  assert.deepEqual(bad.map(([s]) => s), []);
});

test('todo categoryId y secondaryCategoryIds existe', () => {
  const ids = new Set(categories.map((c) => c.id));
  const bad = products.filter((p) => !ids.has(p.categoryId) || (p.secondaryCategoryIds ?? []).some((id) => !ids.has(id)));
  assert.deepEqual(bad.map((p) => p.slug), []);
});

test('no hay slugs ni ids duplicados', () => {
  const dupes = (key) => products.map(key).filter((v, i, a) => a.indexOf(v) !== i);
  assert.deepEqual([...dupes((p) => p.slug), ...dupes((p) => p.id)], []);
});

test('no aparecen referencias de proveedor duplicadas nuevas (las conocidas van a la sesión 3)', () => {
  const groups = {};
  for (const p of products) {
    const ref = (p.referencia_proveedor ?? '').trim().toUpperCase();
    if (ref) (groups[ref] ??= []).push(p.slug);
  }
  const extra = Object.entries(groups)
    .filter(([, slugs]) => slugs.length > 1)
    .flatMap(([ref, slugs]) => slugs.filter((s) => !(known.referencia_proveedor[ref] ?? []).includes(s)).map((s) => `${ref}: ${s}`));
  assert.deepEqual(extra, []);
});

test('cada categoría tiene una foto local válida y representativa de uno de sus productos', () => {
  const bad = categories.filter((c) => health.statusOf(c.image) !== S.LOCAL_VALID || !c.imageSourceProduct || !products.some((p) => p.slug === c.imageSourceProduct && (p.images ?? []).includes(c.image)));
  assert.deepEqual(bad.map((c) => `${c.id}: ${c.image}`), []);
});
