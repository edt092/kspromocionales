/**
 * Referencias de producto que se muestran al cliente (S1, panel «Imagen no disponible»).
 *
 * - `providerRef`: la REF comercial del proveedor (p. ej. TE-647). Es la única que el panel sin
 *   imagen muestra como «Ref. X»; si no existe, el panel no muestra ninguna referencia.
 * - `quoteRef`: la referencia que acompaña la cotización y el mensaje de WhatsApp: la REF si
 *   existe y, si no, el id numérico del proveedor (comportamiento anterior, para no perder datos).
 *
 * Nunca devuelve "null", "undefined" ni cadenas vacías como texto. Módulo puro (servidor y pruebas).
 */

/** Normaliza un valor de referencia; devuelve null si no es una referencia mostrable. */
export function cleanRef(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s || /^(?:null|undefined|nan|none|-)$/i.test(s)) return null;
  return s;
}

/** REF comercial del proveedor, o null. */
export function providerRef(product) {
  return cleanRef(product?.referencia_proveedor) ?? cleanRef(product?.reference) ?? null;
}

/** Referencia para cotización y WhatsApp: REF si existe; si no, el id del proveedor; si no, null. */
export function quoteRef(product) {
  return providerRef(product) ?? cleanRef(product?.sourceProductId) ?? null;
}
