/**
 * Política de contacto y de afirmaciones comerciales (sesión 1, S1A).
 *
 * Fuente única del número de WhatsApp de Colombia y de las reglas que impiden que vuelvan a
 * publicarse números extranjeros, residuos de Ecuador o promesas comerciales sin respaldo.
 * JS plano (sin TypeScript) para que lo usen igual Astro (src/lib/site.ts, src/lib/blog.ts),
 * los scripts de importación (scripts/seed-from-ecuador.mjs) y las pruebas de Node.
 */

/** Número de WhatsApp comercial de KS Promocionales Colombia (formato wa.me, sin «+»). */
export const WHATSAPP_NUMBER_CO = '573106629590';

// wa.me/<número> y api.whatsapp.com/send?phone=<número>, con o sin protocolo.
const WA_LINK = /(https?:\/\/)?(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=)(\+?\d{6,15})/gi;

/** Números de WhatsApp enlazados en un texto/HTML (sin duplicados, en orden de aparición). */
export function whatsappNumbersIn(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(WA_LINK)) {
    const n = m[2].replace(/^\+/, '');
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

/** Enlaces a un WhatsApp distinto del oficial. */
export function foreignWhatsappNumbers(text, own = WHATSAPP_NUMBER_CO) {
  return whatsappNumbersIn(text).filter((n) => n !== own);
}

/**
 * Normaliza cualquier enlace de WhatsApp al número oficial, conservando el mensaje (`?text=`).
 * Quita además el saludo a «Claudia», asesora del sitio de Ecuador: en Colombia no hay un
 * nombre de asesor verificado, así que el mensaje queda como «Hola, …».
 */
export function normalizeWhatsappLinks(html, own = WHATSAPP_NUMBER_CO) {
  return String(html ?? '')
    .replace(/https?:\/\/wa\.me\/\+?\d{6,15}/gi, `https://wa.me/${own}`)
    .replace(/https?:\/\/api\.whatsapp\.com\/send\?phone=\+?\d{6,15}/gi, `https://wa.me/${own}?`)
    .replace(/(wa\.me\/\d+\?)\?/g, '$1')
    .replace(/Hola%20Claudia%2C%20/g, 'Hola%2C%20')
    .replace(/Hola%20Claudia/g, 'Hola');
}

/** Teléfonos con prefijo de Ecuador (+593) escritos como texto o enlace. */
const ECUADOR_PHONE = /(?:\+|\b00|\b)593[\s.-]?\d[\d\s.-]{6,12}\d/g;
export function ecuadorPhonesIn(text) {
  return [...String(text ?? '').matchAll(ECUADOR_PHONE)].map((m) => m[0]);
}

/**
 * Residuos de Ecuador en texto público. «Cuenca» y «Manta» solo cuentan con mayúscula inicial
 * y en contexto geográfico explícito, porque «manta» (cobija) y «cuenca» son palabras comunes.
 */
const ECUADOR_TERMS = /\b(Ecuador|ecuatorian[oa]s?|Quito|Guayaquil|Ambato|Machala|Portoviejo|Riobamba|Loja)\b/gi;
export function ecuadorResidueIn(text) {
  return [...String(text ?? '').matchAll(ECUADOR_TERMS)].map((m) => m[0]);
}

/**
 * Promesas comerciales que no tienen respaldo documentado en el proyecto (aprobación S0 §3):
 * tiempos de respuesta, muestras, descuentos, entrega inmediata y stock. Se buscan como
 * promesa al cliente, no como palabra suelta (p. ej. «calcular descuentos» con una calculadora
 * no es una promesa).
 */
export const UNSUPPORTED_CLAIMS = [
  ['respuesta_1h', /respuesta en menos de (?:1|una) hora/i],
  ['muestra', /muestras? (?:gratis|gratuitas?|sin costo)|solicitar muestra|solicita una muestra|recibir una muestra/i],
  ['descuentos', /(?:con |exclusivos? |especiales? )?descuentos? (?:especiales|exclusivos|por volumen|desde \d+)|cotiza[^.]{0,40}con descuentos?|descuentos exclusivos|¡cotiza ahora con descuento|precios especiales (?:para pedidos esta semana|por tiempo limitado)/i],
  ['entrega_inmediata', /entrega inmediata|disponible para entrega inmediata|entrega en \d+\s*[–-]\s*\d+ d[ií]as h[aá]biles/i],
  ['stock', /stock disponible|stock limitado/i],
  ['prueba_social', /\+\s?\d{2,4} empresas satisfechas/i],
  // Plazos o rapidez de entrega garantizados y fabricación propia: no hay evidencia de que
  // KS Promocionales fabrique ni de plazos fijos; el plazo depende del proveedor y del pedido.
  ['plazo_entrega', /entregas? en \d+\s*[–-]\s*\d+ (?:d[ií]as|semanas)/i],
  ['fabricacion_propia', /fabricad[oa]s? internamente|fabricamos/i],
];

/**
 * Afirmaciones blandas que requieren decisión comercial antes de reescribirse (no bloquean el
 * build): «la producción nacional garantiza entregas rápidas». Se reportan para revisión.
 */
export const SOFT_CLAIMS = [
  ['entrega_agil_garantizada', /garantiza(?:mos|n|ndo)?[^.]{0,80}(?:entregas?|tiempos de entrega|log[ií]stica|cadena de suministro)/i],
];
export function softClaimsIn(text) {
  const s = String(text ?? '');
  return SOFT_CLAIMS.filter(([, rx]) => rx.test(s)).map(([k]) => k);
}

/** Artefacto del reemplazo Ecuador→Colombia del generador («Entrega en Colombia y Colombia»). */
export function duplicatedCountryIn(text) {
  return [...String(text ?? '').matchAll(/\bColombia y Colombia\b|\bColombia, Colombia\b/g)].map((m) => m[0]);
}
export function unsupportedClaimsIn(text) {
  const s = String(text ?? '');
  return UNSUPPORTED_CLAIMS.filter(([, rx]) => rx.test(s)).map(([k]) => k);
}

/** Campos de producto que se publican (visibles o en metadatos). Las keywords internas no. */
export const PUBLIC_PRODUCT_FIELDS = ['name', 'description', 'shortDescription', 'story', 'features', 'useCases', 'seoTitle', 'seoDescription', 'whatsappMessage', 'facts'];
export const PUBLIC_CATEGORY_FIELDS = ['name', 'description', 'story', 'seoTitle', 'seoDescription', 'benefits', 'editorial', 'h1', 'title'];

export function publicText(obj, fields) {
  return fields
    .map((f) => obj?.[f])
    .filter((v) => v !== undefined && v !== null)
    .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
    .join('\n');
}
