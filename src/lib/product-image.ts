import path from 'node:path';
import manifest from '@data/image-health.json';
import { createImageHealth, PLACEHOLDER_PRODUCT_IMAGE, IMAGE_STATUS } from '@/lib/image-health.mjs';

export { PLACEHOLDER_PRODUCT_IMAGE, IMAGE_STATUS };

/**
 * Imágenes de producto (S1B). Toda la lógica de estado vive en src/lib/image-health.mjs:
 *  - las fotos locales se validan en cada build leyendo public/ (recuperación automática);
 *  - las externas usan el historial de sondas de data/image-health.json (el build no usa red);
 *  - solo LOCAL_VALID y EXTERNAL_VALID se pintan como foto; el placeholder nunca se usa como
 *    foto comercial.
 * Se usa cwd (raíz del proyecto al correr `astro build`) y no import.meta.url, que apunta al
 * chunk empaquetado.
 */
const health = createImageHealth({ publicDir: path.resolve(process.cwd(), 'public'), manifest: manifest as any });

export const imageStatus = (src: string | undefined | null): string => health.statusOf(src);

/** Fotos exhibibles del producto, en su orden original. */
export function getValidProductImages(images?: string[]): string[] {
  return health.showcaseImages(images);
}

/** Primera foto exhibible o null (sin placeholder). */
export function getProductPhoto(images?: string[]): string | null {
  return health.photoOf(images);
}

export function hasProductPhoto(p: { images?: string[] }): boolean {
  return getProductPhoto(p.images) !== null;
}

/** Estado resumido de las imágenes de un producto (para auditoría y depuración). */
export function productImageStatus(images?: string[]): string {
  return health.productStatus(images);
}

/** Foto de categoría (S1C): solo si es una foto válida; el dato apunta a una foto local de un
 *  producto real de la categoría (`imageSourceProduct`). */
export function getCategoryPhoto(cat: { image?: string | null }): string | null {
  return cat.image ? health.photoOf([cat.image]) : null;
}
