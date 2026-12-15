// Sesión 1 (S1D): fotos recuperadas. ROOT=<carpeta> permite comprobar otro árbol (p. ej. main).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT ?? fileURLToPath(new URL('../../../', import.meta.url)));
const read = (rel) => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const products = read('data/products.json');

test('ninguna ficha apunta a una foto local inexistente (LOCAL_MISSING)', () => {
  const missing = products.flatMap((p) => (p.images ?? []).filter((s) => s.startsWith('/') && !existsSync(path.join(root, 'public', s))).map((s) => `${p.slug}: ${s}`));
  assert.deepEqual(missing, []);
});

test('cada foto recuperada coincide con su hash y su REF registrados', () => {
  const prov = existsSync(path.join(root, 'data/image-provenance.json')) ? read('data/image-provenance.json').images : {};
  assert.ok(Object.keys(prov).length > 0, 'falta data/image-provenance.json');
  const bad = [];
  for (const [src, e] of Object.entries(prov)) {
    const file = path.join(root, 'public', src);
    const p = products.find((x) => x.slug === e.product);
    if (!existsSync(file)) bad.push(`${src}: no existe`);
    else if (createHash('sha256').update(readFileSync(file)).digest('hex') !== e.sha256) bad.push(`${src}: hash distinto`);
    if (!p || !(p.images ?? []).includes(src)) bad.push(`${src}: ${e.product} no la usa`);
    if (p && (p.referencia_proveedor ?? '').toUpperCase() !== e.ref) bad.push(`${src}: REF ${p.referencia_proveedor} ≠ ${e.ref}`);
  }
  assert.deepEqual(bad, []);
});

test('la ficha existente conserva su URL e identidad (no se publica la duplicada)', () => {
  const slugs = new Set(products.map((p) => p.slug));
  const prov = read('data/image-provenance.json').images;
  const notExisting = Object.values(prov).filter((e) => !slugs.has(e.product)).map((e) => e.product);
  assert.deepEqual(notExisting, []);
  // Una sola ficha por REF recuperada: la duplicada (alta) no se publica.
  const dupes = Object.values(prov).filter((e) => e.replaces).filter((e) => products.filter((p) => (p.referencia_proveedor ?? '').toUpperCase() === e.ref).length !== 1).map((e) => e.ref);
  assert.deepEqual(dupes, []);
});
