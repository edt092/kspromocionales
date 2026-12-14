/**
 * Saneamiento comercial del HTML del blog (sesión 1, S1A).
 *
 * El contenido semilla del blog (data/blog/content/seed.js) se generó copiando los artículos de
 * Ecuador (scripts/seed-from-ecuador.mjs). Esa copia arrastró el WhatsApp de Ecuador, promesas
 * sin respaldo en Colombia (respuesta en 1 hora, muestras gratis, descuentos, «+500 empresas»),
 * testimonios de ejemplo con nombres genéricos y marcadores de plantilla sin procesar.
 *
 * `sanitizeBlogHtml` es determinista e idempotente. Lo usan:
 *  - scripts/seed-from-ecuador.mjs, para que una nueva importación no reintroduzca nada;
 *  - scripts/catalog-integrity/apply-s1a-commercial-fixes.mjs, para corregir seed.js;
 *  - src/lib/blog.ts, como última barrera al renderizar.
 * Cada regla reemplaza un texto concreto que se revisó en los 8 artículos; no hay reemplazos
 * genéricos de palabras.
 */
import { normalizeWhatsappLinks } from './contact-policy.mjs';

/** [texto exacto, reemplazo]. El orden importa: las frases largas van antes que sus partes. */
export const BLOG_TEXT_RULES = [
  // Tiempos de respuesta y velocidad no documentados.
  [' • ⚡ Respuesta en menos de 1 hora • ✅ +500 empresas satisfechas', ' • 💬 Asesoría por WhatsApp'],
  ['⚡ Respuesta en menos de 1 hora', '💬 Cotización por WhatsApp'],
  ['⏰ Respuesta en menos de 1 hora', '💬 Cotización por WhatsApp'],
  ['📞 Respuesta garantizada en menos de 24 horas', '📞 Cuéntanos producto, cantidad y fecha y te enviamos la cotización'],
  ['📱 Cotiza en 1 minuto', '📱 Cotizar por WhatsApp'],
  ['Cotiza en 1 minuto', 'Cotiza por WhatsApp'],
  // Precios, descuentos y ofertas sin respaldo.
  ['Precios especiales para pedidos esta semana', 'Cuéntanos cantidad, fecha y logo'],
  ['Descuentos especiales desde 100 unidades • Ideal para empresas', 'El precio depende de la cantidad y la técnica de marcación • Ideal para empresas'],
  ['Pide al por mayor y ahorra', 'Cotiza por volumen'],
  ['🏷️ Precios especiales por volumen', '🏷️ Cotización por volumen'],
  ['Descuentos desde 50 unidades. ¡Entre más pides, más ahorras!', 'Te cotizamos según la cantidad, la técnica y la fecha de entrega.'],
  // Muestras gratis (no hay política documentada en Colombia).
  ['¿Quieres ver la calidad primero?', '¿Tienes dudas sobre el producto?'],
  ['Solicita una muestra de productos promocionales sin compromiso', 'Pregúntanos por materiales, colores y técnicas de marcación antes de cotizar'],
  ['Solicita una muestra de Llaveros sin compromiso', 'Pregúntanos por materiales, colores y técnicas de marcación de los llaveros antes de cotizar'],
  ['🎁 Solicitar Muestra Gratis', '💬 Consultar por WhatsApp'],
  ['me%20gustar%C3%ADa%20recibir%20una%20muestra%20de%20productos', 'tengo%20preguntas%20sobre%20productos%20promocionales'],
  ['me%20gustar%C3%ADa%20recibir%20una%20muestra%20de%20llaveros', 'tengo%20preguntas%20sobre%20llaveros%20promocionales'],
  // Prueba social y garantías sin evidencia en Colombia.
  ['🏆 +500 EMPRESAS CONFÍAN EN NOSOTROS', '🏆 IMPULSA TU MARCA'],
  ['🏆 CONFIANZA COMPROBADA', '🏆 PARA CADA SECTOR'],
  ['Únete a +500 marcas que confían en nosotros', 'Ideas de productos para distintos tipos de organización'],
  ['Calidad garantizada • Entregas puntuales • Soporte dedicado', 'Asesoría para elegir producto, técnica de marcación y cantidad'],
  // Stock.
  ['posible con stock disponible, consultar disponibilidad', 'posible según disponibilidad; consúltalo antes de cotizar'],
];

/** Testimonios de ejemplo (nombres genéricos, «[Nombre de la Empresa]», cifras sin fuente). */
const FAKE_TESTIMONIAL = /\s*<blockquote\b[^>]*>(?:(?!<\/blockquote>)[\s\S])*?"\s*-\s*<em>[^<]*(?:Gerente|Dueñ[oa])[^<]*<\/em>\.?<\/blockquote>/g;
const TESTIMONIAL_HEADING = /\s*<h2>Testimonios[^<]*<\/h2>/g;
const TESTIMONIAL_OUTRO = /\s*Estos son solo algunos ejemplos de cómo los <em>[^<]*<\/em> pueden impulsar tu marca\./g;

/** Marcadores de plantilla del generador original que quedaron visibles («[/CTA_FINAL]»). */
const TEMPLATE_MARKER = /\[\/?CTA_[A-Z_]+\]/g;

/**
 * Fondo decorativo con un SVG en línea cuyas comillas dobles rompen el atributo `style` y dejan
 * «');">» como texto visible. Es solo decoración: se elimina el <div> completo.
 */
const BROKEN_SVG_BG = /\s*<div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: url\('data:image\/svg\+xml,<svg [\s\S]*?<\/svg>'\);"><\/div>/g;

export function sanitizeBlogHtml(html) {
  let out = normalizeWhatsappLinks(String(html ?? ''));
  for (const [from, to] of BLOG_TEXT_RULES) out = out.split(from).join(to);
  out = out.replace(FAKE_TESTIMONIAL, '').replace(TESTIMONIAL_HEADING, '').replace(TESTIMONIAL_OUTRO, '');
  out = out.replace(TEMPLATE_MARKER, '').replace(BROKEN_SVG_BG, '');
  return out;
}

/** Problemas que `sanitizeBlogHtml` corrige; sirve a las pruebas para detectar regresiones. */
export function blogHtmlIssues(html) {
  const s = String(html ?? '');
  const issues = [];
  if ((s.match(FAKE_TESTIMONIAL) ?? []).length) issues.push('testimonio_ficticio');
  if (/\[Nombre de la Empresa\]/.test(s)) issues.push('placeholder_empresa');
  if ((s.match(TEMPLATE_MARKER) ?? []).length) issues.push('marcador_plantilla');
  if ((s.match(BROKEN_SVG_BG) ?? []).length) issues.push('svg_roto');
  if (/\+\s?500 (?:empresas|marcas)/i.test(s)) issues.push('prueba_social');
  if (/respuesta garantizada|cotiza en 1 minuto/i.test(s)) issues.push('promesa_tiempo');
  return issues;
}
