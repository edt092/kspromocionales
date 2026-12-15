/**
 * Salud de imágenes de producto (sesión 1, S1B).
 *
 * Estados:
 *  - LOCAL_VALID        archivo bajo public/ que existe, es una imagen real (firma binaria, no
 *                       HTML), tiene dimensiones legibles y tamaño mínimo;
 *  - LOCAL_MISSING      ruta local que no existe en public/;
 *  - PLACEHOLDER        el marcador de posición del sitio (o un archivo local diminuto o inválido);
 *  - EXTERNAL_VALID     URL externa cuya última sonda devolvió una imagen válida;
 *  - TEMPORARY_FAILURE  URL externa con fallos que todavía no cumplen el criterio de rotura;
 *  - CONFIRMED_BROKEN   URL externa con ≥3 sondas fallidas, en ≥2 días UTC distintos,
 *                       separadas ≥24 h, sin ningún éxito posterior;
 *  - PENDING_REVIEW     URL externa sin sondas registradas (o un valor que no es URL ni ruta).
 *
 * Principios (aprobación S0, §4):
 *  - El estado local se calcula EN CADA BUILD leyendo el disco: si se agrega una foto válida, el
 *    producto se recupera solo, sin tocar el manifiesto. Un fallo externo histórico nunca oculta
 *    una imagen local válida (se elige la primera imagen exhibible, local o externa).
 *  - El build nunca consulta la red: el estado externo sale del manifiesto
 *    data/image-health.json, que actualiza scripts/catalog-integrity/image-health.mjs. Una caída
 *    del proveedor no puede romper ni frenar el build.
 *  - Solo LOCAL_VALID y EXTERNAL_VALID se muestran como foto. El resto no se pinta como <img>
 *    (evita iconos rotos), pero el producto NO se oculta: sigue en categorías, búsqueda y su ficha.
 */
import { existsSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import path from 'node:path';

export const IMAGE_STATUS = Object.freeze({
  LOCAL_VALID: 'LOCAL_VALID',
  LOCAL_MISSING: 'LOCAL_MISSING',
  EXTERNAL_VALID: 'EXTERNAL_VALID',
  TEMPORARY_FAILURE: 'TEMPORARY_FAILURE',
  CONFIRMED_BROKEN: 'CONFIRMED_BROKEN',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PLACEHOLDER: 'PLACEHOLDER',
});

export const PLACEHOLDER_PRODUCT_IMAGE = '/images/products/_placeholder-ksp-co.jpg';
/** Una foto comercial real pesa más que esto; el placeholder actual pesa 68 bytes. */
export const MIN_IMAGE_BYTES = 1024;
/** Lado mínimo para considerar que una imagen sirve como foto de producto. */
export const MIN_IMAGE_SIDE = 120;

export const SHOWCASE_STATUSES = new Set([IMAGE_STATUS.LOCAL_VALID, IMAGE_STATUS.EXTERNAL_VALID]);
export const isShowcaseStatus = (status) => SHOWCASE_STATUSES.has(status);

// ------------------------------------------------------------------ binario

/** Tipo real por firma binaria. Devuelve 'html' si el «archivo de imagen» es una página. */
export function sniffImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'gif';
  if (buf.toString('ascii', 4, 8) === 'ftyp' && /avif|avis/.test(buf.toString('ascii', 8, 12))) return 'avif';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 512)).trimStart().toLowerCase();
  if (head.startsWith('<!doctype') || head.startsWith('<html') || head.startsWith('<?xml') || head.startsWith('<head') || head.startsWith('<body')) return 'html';
  return null;
}

/** Dimensiones leídas de la cabecera (JPEG SOFn, PNG IHDR, WebP VP8/VP8L/VP8X, GIF). */
export function readImageSize(buf) {
  const type = sniffImageType(buf);
  try {
    if (type === 'png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (type === 'gif') return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    if (type === 'webp') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
    }
    if (type === 'jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
        }
        i += 2 + len;
      }
    }
  } catch {
    /* cabecera truncada */
  }
  return null;
}

// ------------------------------------------------------------------ externas

const DAY = 24 * 60 * 60 * 1000;

/**
 * Estado de una URL externa a partir de su historial de sondas
 * (`[{ at: ISO, ok: boolean, http?, contentType?, error? }]`).
 */
export function classifyExternalProbes(probes = []) {
  const list = [...probes].filter((p) => p && p.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (!list.length) return IMAGE_STATUS.PENDING_REVIEW;
  const last = list[list.length - 1];
  if (last.ok) return IMAGE_STATUS.EXTERNAL_VALID;
  const lastOk = list.findLastIndex((p) => p.ok);
  const failures = list.slice(lastOk + 1);
  const days = new Set(failures.map((p) => p.at.slice(0, 10)));
  const span = Date.parse(failures[failures.length - 1].at) - Date.parse(failures[0].at);
  if (failures.length >= 3 && days.size >= 2 && span >= DAY) return IMAGE_STATUS.CONFIRMED_BROKEN;
  return IMAGE_STATUS.TEMPORARY_FAILURE;
}

// ------------------------------------------------------------------ fábrica

export const isExternalUrl = (src) => typeof src === 'string' && /^https?:\/\//i.test(src);

/**
 * @param {{ publicDir: string, manifest?: { entries?: Record<string, { probes?: any[] }> } }} opts
 */
export function createImageHealth({ publicDir, manifest = {} }) {
  const root = path.resolve(publicDir);
  const entries = manifest.entries ?? {};
  const cache = new Map();

  function localInfo(src) {
    if (!src.startsWith('/') || src.includes('..') || src.includes('\\') || src.includes('\0')) return { status: IMAGE_STATUS.PENDING_REVIEW, reason: 'ruta_no_permitida' };
    let rel;
    try {
      rel = decodeURIComponent(src);
    } catch {
      return { status: IMAGE_STATUS.PENDING_REVIEW, reason: 'ruta_mal_codificada' };
    }
    const full = path.resolve(root, `.${rel}`);
    if (!full.startsWith(root + path.sep)) return { status: IMAGE_STATUS.PENDING_REVIEW, reason: 'fuera_de_public' };
    if (!existsSync(full)) return { status: IMAGE_STATUS.LOCAL_MISSING, reason: 'no_existe' };
    const bytes = statSync(full).size;
    const fd = openSync(full, 'r');
    const buf = Buffer.alloc(Math.min(bytes, 256 * 1024));
    try {
      readSync(fd, buf, 0, buf.length, 0);
    } finally {
      closeSync(fd);
    }
    const type = sniffImageType(buf);
    if (type === 'html') return { status: IMAGE_STATUS.PLACEHOLDER, reason: 'html_en_lugar_de_imagen', bytes };
    if (!type) return { status: IMAGE_STATUS.PLACEHOLDER, reason: 'formato_desconocido', bytes };
    if (bytes < MIN_IMAGE_BYTES) return { status: IMAGE_STATUS.PLACEHOLDER, reason: 'archivo_diminuto', bytes, type };
    const size = readImageSize(buf);
    if (size && (size.width < MIN_IMAGE_SIDE || size.height < MIN_IMAGE_SIDE)) return { status: IMAGE_STATUS.PLACEHOLDER, reason: 'dimensiones_minimas', bytes, type, ...size };
    return { status: IMAGE_STATUS.LOCAL_VALID, bytes, type, ...(size ?? {}) };
  }

  function info(src) {
    if (typeof src !== 'string' || !src.trim()) return { status: IMAGE_STATUS.PENDING_REVIEW, reason: 'vacia' };
    if (cache.has(src)) return cache.get(src);
    let out;
    if (src === PLACEHOLDER_PRODUCT_IMAGE || /\/_placeholder/i.test(src)) out = { status: IMAGE_STATUS.PLACEHOLDER, reason: 'placeholder' };
    else if (isExternalUrl(src)) out = { status: classifyExternalProbes(entries[src]?.probes), reason: 'manifiesto' };
    else out = localInfo(src);
    cache.set(src, out);
    return out;
  }

  const statusOf = (src) => info(src).status;
  const showcaseImages = (images) => (Array.isArray(images) ? images : []).filter((src) => isShowcaseStatus(statusOf(src)));

  return {
    info,
    statusOf,
    /** Todas las imágenes exhibibles, en el orden original. */
    showcaseImages,
    /** Primera imagen exhibible o null. Nunca devuelve el placeholder. */
    photoOf: (images) => showcaseImages(images)[0] ?? null,
    /** Estado que resume las imágenes de un producto (la mejor disponible). */
    productStatus(images) {
      const list = Array.isArray(images) ? images : [];
      if (!list.length) return IMAGE_STATUS.PLACEHOLDER;
      const statuses = list.map(statusOf);
      const order = [IMAGE_STATUS.LOCAL_VALID, IMAGE_STATUS.EXTERNAL_VALID, IMAGE_STATUS.TEMPORARY_FAILURE, IMAGE_STATUS.PENDING_REVIEW, IMAGE_STATUS.CONFIRMED_BROKEN, IMAGE_STATUS.LOCAL_MISSING, IMAGE_STATUS.PLACEHOLDER];
      return order.find((s) => statuses.includes(s)) ?? IMAGE_STATUS.PENDING_REVIEW;
    },
  };
}
