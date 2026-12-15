#!/usr/bin/env node
// Auditoría del HTML generado (sesión 1, S1A): se ejecuta después de `astro build` y falla si
// alguna página publica un WhatsApp que no es el de Colombia, teléfonos +593, residuos de
// Ecuador o promesas comerciales sin respaldo. Es la comprobación sobre lo que realmente se
// despliega; las pruebas de datos (scripts/seo-improvement/tests/commercial.test.mjs) cubren
// las fuentes.
//   node scripts/audit-dist-commercial.mjs [dist] [--json salida.json]
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  foreignWhatsappNumbers,
  ecuadorPhonesIn,
  ecuadorResidueIn,
  unsupportedClaimsIn,
  duplicatedCountryIn,
} from '../src/lib/contact-policy.mjs';
import { blogHtmlIssues } from '../src/lib/blog-sanitize.mjs';

const args = process.argv.slice(2);
const jsonIdx = args.indexOf('--json');
const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : null;
const dist = path.resolve(args.find((a, i) => !a.startsWith('--') && i !== jsonIdx + 1) ?? 'dist');

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* htmlFiles(full);
    else if (name.endsWith('.html')) yield full;
  }
}

/** Texto visible + atributos que el usuario o Google leen (title, meta description, alt). */
function visibleText(html) {
  const metas = [...html.matchAll(/<meta[^>]+(?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)"[^>]+content="([^"]*)"/g)].map((m) => m[1]);
  const body = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return [...metas, body].join('\n').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
}

const findings = [];
let pages = 0;
for (const file of htmlFiles(dist)) {
  pages++;
  const rel = '/' + path.relative(dist, file).replace(/\\/g, '/').replace(/index\.html$/, '');
  const html = readFileSync(file, 'utf8');
  const text = visibleText(html);
  const checks = {
    whatsapp_extranjero: foreignWhatsappNumbers(html),
    telefono_593: ecuadorPhonesIn(text),
    residuo_ecuador: ecuadorResidueIn(text),
    promesa_sin_respaldo: unsupportedClaimsIn(text),
    pais_duplicado: duplicatedCountryIn(text),
    blog: rel.startsWith('/blog/') ? blogHtmlIssues(html) : [],
  };
  for (const [kind, hits] of Object.entries(checks)) {
    if (hits.length) findings.push({ page: rel, kind, hits: [...new Set(hits)].slice(0, 5) });
  }
}

const byKind = findings.reduce((acc, f) => ((acc[f.kind] = (acc[f.kind] ?? 0) + 1), acc), {});
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ dist, pages, byKind, findings }, null, 2));
console.log(`audit-dist-commercial: ${pages} páginas HTML revisadas en ${dist}.`);
if (findings.length) {
  console.error(`✗ ${findings.length} hallazgos:`, byKind);
  for (const f of findings.slice(0, 30)) console.error(`  ${f.page} → ${f.kind}: ${f.hits.join(' | ')}`);
  process.exit(1);
}
console.log('✓ Sin WhatsApp extranjero, teléfonos +593, residuos de Ecuador ni promesas sin respaldo.');
