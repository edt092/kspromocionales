/**
 * Imágenes del blog (S1E). Los artículos semilla enlazan fotos del proveedor
 * (catalogospromocionales.com/images/productos/<id>.jpg), hoy rotas. Regla:
 *  - si un producto del catálogo tiene el MISMO id de proveedor (`sourceProductId`) y una foto
 *    válida, se usa esa foto local (misma identidad, no un producto «parecido»);
 *  - si no, se retira la etiqueta <img> (el texto y el enlace del bloque se conservan);
 *  - las imágenes que ya son válidas (locales o externas con sonda correcta) no se tocan.
 * Determinista e idempotente; la resolución se inyecta para poder probarla sin Astro.
 */
const PROVIDER_IMG = /^https?:\/\/(?:www\.)?(?:catalogospromocionales|cataprom)\.com\/images\/productos(?:-s)?\/(\d+)\.(?:jpe?g|png|webp)$/i;

export function providerIdFromUrl(url) {
  const m = PROVIDER_IMG.exec(String(url ?? ''));
  return m ? m[1] : null;
}

/**
 * @param {string|null|undefined} src
 * @param {{ isValid: (src: string) => boolean, photoForProviderId: (id: string) => string | null }} r
 * @returns {string|null} imagen a usar, o null para retirarla
 */
export function localizeImage(src, r) {
  if (!src) return null;
  if (r.isValid(src)) return src;
  const id = providerIdFromUrl(src);
  return id ? r.photoForProviderId(id) : null;
}

export function localizeBlogHtml(html, r) {
  return String(html ?? '').replace(/<img\b[^>]*?\bsrc="([^"]+)"[^>]*>/gi, (tag, src) => {
    const next = localizeImage(src, r);
    if (next === src) return tag;
    return next ? tag.replace(`src="${src}"`, `src="${next}"`) : '';
  });
}
