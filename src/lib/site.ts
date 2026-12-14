import { WHATSAPP_NUMBER_CO } from './contact-policy.mjs';

export const SITE = {
  name: 'KS Promocionales',
  legalName: 'KS Promocionales Colombia',
  domain: 'www.kspromocionales.co',
  url: 'https://www.kspromocionales.co',
  country: 'Colombia',
  locale: 'es_CO',
  hreflang: 'es-CO',
  /** Único número comercial; definido en contact-policy.mjs para que scripts y pruebas lo compartan. */
  whatsappNumber: WHATSAPP_NUMBER_CO,
  whatsappDisplay: '+57 310 662 9590',
  primaryCity: 'Bucaramanga',
  /** Base operativa real (no punto de atención al público). Ver SEO_AUDIT_1.md, Fase 6. */
  operatingBase: 'Girón, Santander',
  metroAreaLabel: 'área metropolitana de Bucaramanga',
  hasPublicStorefront: false,
} as const;
