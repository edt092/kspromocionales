#!/usr/bin/env node
// Genera data/image-health.json: inventario de TODAS las imágenes referenciadas por productos,
// categorías y blog, con validación completa y su historial de sondas externas.
//
//   node scripts/catalog-integrity/image-health.mjs                     → revalida locales, conserva sondas
//   node scripts/catalog-integrity/image-health.mjs --probe             → además sondea las URL externas
//   node scripts/catalog-integrity/image-health.mjs --import-probes f   → importa sondas previas (formato probe.py)
//
// Locales: existencia, firma binaria, decodificación real con sharp (vía astro), dimensiones,
// bytes, SHA-256 completo y correspondencia del nombre de archivo con la referencia (REF).
// Externas: una sonda = GET con timeout; válida solo si HTTP 200, Content-Type image/* y la
// firma binaria es de imagen (un 200 con HTML no vale). El estado se deriva del historial con
// classifyExternalProbes (src/lib/image-health.mjs). El build NUNCA ejecuta este script.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { IMAGE_STATUS as S, createImageHealth, classifyExternalProbes, sniffImageType, isExternalUrl } from '../../src/lib/image-health.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const publicDir = path.join(root, 'public');
const manifestPath = path.join(root, 'data/image-health.json');
const args = process.argv.slice(2);
const PROBE = args.includes('--probe');
const importIdx = args.indexOf('--import-probes');
const importFiles = importIdx >= 0 ? args.slice(importIdx + 1).filter((a) => !a.startsWith('--')) : [];

const requireFromAstro = createRequire(createRequire(import.meta.url).resolve('astro/package.json'));
const sharp = requireFromAstro('sharp');

const read = (rel) => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const products = read('data/products.json');
const categories = read('data/categories.json');
const posts = read('data/blog/posts.json');
const { blogContent } = await import(pathToFileURL(path.join(root, 'data/blog/content/index.js')).href);
const provenancePath = path.join(root, 'data/image-provenance.json');
const provenance = existsSync(provenancePath) ? JSON.parse(readFileSync(provenancePath, 'utf8')).images ?? {} : {};
const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { entries: {} };

// ------------------------------------------------------------------ referencias
const refs = new Map(); // src → { usedBy: Set, refs: Set }
function use(src, who, ref) {
  if (typeof src !== 'string' || !src.trim()) return;
  if (!refs.has(src)) refs.set(src, { usedBy: new Set(), refs: new Set() });
  refs.get(src).usedBy.add(who);
  if (ref) refs.get(src).refs.add(String(ref).trim().toUpperCase());
}
for (const p of products) for (const src of p.images ?? []) use(src, `producto:${p.slug}`, p.referencia_proveedor);
for (const c of categories) use(c.image, `categoria:${c.id}`);
for (const p of posts) use(p.image, `blog:${p.slug}`);
for (const [slug, html] of Object.entries(blogContent)) {
  for (const m of String(html).matchAll(/<img[^>]+src="([^"]+)"/g)) use(m[1], `blog-contenido:${slug}`);
}

// ------------------------------------------------------------------ locales
const health = createImageHealth({ publicDir });
const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
function refMatch(src, refSet) {
  if (!refSet.size) return null;
  const stem = norm(path.basename(src).replace(/\.[a-z0-9]+$/i, '')).replace(/^CP-/, '');
  return [...refSet].some((r) => stem === norm(r) || stem.startsWith(norm(r) + '-')) ;
}

async function validateLocal(src) {
  const basic = health.info(src);
  const out = { kind: 'local', status: basic.status, reason: basic.reason ?? null };
  if (basic.status === S.LOCAL_MISSING || basic.reason === 'ruta_no_permitida') return out;
  const full = path.join(publicDir, decodeURIComponent(src));
  const buf = readFileSync(full);
  out.bytes = buf.length;
  out.sha256 = createHash('sha256').update(buf).digest('hex');
  out.type = sniffImageType(buf);
  try {
    const img = sharp(buf, { failOn: 'error' });
    const meta = await img.metadata();
    await img.stats(); // obliga a decodificar todos los píxeles
    out.width = meta.width;
    out.height = meta.height;
    out.decoded = true;
  } catch (err) {
    out.decoded = false;
    out.status = S.PLACEHOLDER;
    out.reason = `no_decodifica: ${String(err.message).slice(0, 80)}`;
  }
  return out;
}

// ------------------------------------------------------------------ sondas externas
async function probe(url) {
  const at = new Date().toISOString();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'ksp-co-image-health/1.0' } });
    const ct = res.headers.get('content-type') ?? '';
    const buf = Buffer.from(await res.arrayBuffer());
    const type = sniffImageType(buf);
    const ok = res.status === 200 && /^image\//i.test(ct) && !!type && type !== 'html';
    return { at, ok, http: res.status, contentType: ct, bytes: buf.length, finalUrl: res.url, ...(ok ? { sha256: createHash('sha256').update(buf).digest('hex') } : {}) };
  } catch (err) {
    return { at, ok: false, http: 0, error: String(err.cause?.code ?? err.name ?? err.message).slice(0, 80) };
  } finally {
    clearTimeout(timer);
  }
}

function importedProbes(url) {
  const out = [];
  for (const file of importFiles) {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    const r = data.r?.[url];
    if (!r) continue;
    // Una sonda por archivo: falla si fallaron todos los intentos (original y host reescrito).
    const attempts = [...(r.orig ?? []), ...(r.served ?? [])];
    const ok = attempts.some((a) => a.s === 200 && a.img);
    out.push({ at: data.at.replace(/\.\d+Z$/, 'Z'), ok, http: r.orig?.[0]?.s ?? 0, error: r.served?.[0]?.err ? 'host_reescrito_sin_dns' : undefined, source: path.basename(file) });
  }
  return out;
}

// ------------------------------------------------------------------ ejecución
const entries = {};
const externals = [...refs.keys()].filter(isExternalUrl);
const probeResults = new Map();
if (PROBE) {
  const queue = [...externals];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const url = queue.shift();
      probeResults.set(url, await probe(url));
    }
  }));
}

for (const src of [...refs.keys()].sort()) {
  const { usedBy, refs: refSet } = refs.get(src);
  const prev = previous.entries?.[src] ?? {};
  let entry;
  if (isExternalUrl(src)) {
    const byAt = new Map((prev.probes ?? []).map((p) => [p.at, p]));
    for (const p of importedProbes(src)) if (!byAt.has(p.at)) byAt.set(p.at, p);
    if (probeResults.has(src)) byAt.set(probeResults.get(src).at, probeResults.get(src));
    const probes = [...byAt.values()].sort((a, b) => a.at.localeCompare(b.at)).map((p) => JSON.parse(JSON.stringify(p)));
    entry = { kind: 'external', host: new URL(src).host, status: classifyExternalProbes(probes), probes };
  } else if (src.startsWith('/')) {
    entry = await validateLocal(src);
    entry.refMatch = refMatch(src, refSet);
  } else {
    entry = { kind: 'unknown', status: S.PENDING_REVIEW, reason: 'ni_url_ni_ruta' };
  }
  entry.usedBy = [...usedBy].sort();
  entry.refs = [...refSet].sort();
  // Procedencia registrada (data/image-provenance.json, p. ej. fotos recuperadas en S1D).
  entry.provenance = provenance[src] ?? prev.provenance ?? null;
  if (provenance[src]?.sha256 && entry.sha256 && provenance[src].sha256 !== entry.sha256) entry.provenanceMismatch = true;
  entries[src] = entry;
}

const counts = Object.values(entries).reduce((acc, e) => ((acc[e.status] = (acc[e.status] ?? 0) + 1), acc), {});
const manifest = {
  generatedAt: new Date().toISOString(),
  policy: 'src/lib/image-health.mjs',
  counts,
  entries,
};
writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
console.log(`data/image-health.json: ${Object.keys(entries).length} imágenes`, counts);
