import posts from '@data/blog/posts.json';
import { blogContent } from '@data/blog/content/index.js';
import { getValidProductImages, getProductPhoto } from '@/lib/product-image';
import { allProducts } from '@/lib/catalog';
import { localizeImage, localizeBlogHtml } from '@/lib/blog-images.mjs';
import { sanitizeBlogHtml } from '@/lib/blog-sanitize.mjs';

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  categoryName: string;
  author: string;
  authorImage?: string;
  authorRole?: string;
  authorLinkedIn?: string;
  date: string;
  dateModified?: string;
  readTime?: string;
  /** Portada válida o null (S1E: sin foto rota ni del proveedor caído). */
  image: string | null;
  tags?: string[];
  seo?: { metaTitle?: string; metaDescription?: string; keywords?: string };
}

// Imágenes del blog (S1E): foto local del mismo id de proveedor o ninguna; ver blog-images.mjs.
const photoByProviderId = new Map<string, string>();
for (const p of allProducts) {
  const photo = p.sourceProductId ? getProductPhoto(p.images) : null;
  if (photo && !photoByProviderId.has(p.sourceProductId!)) photoByProviderId.set(p.sourceProductId!, photo);
}
const resolver = {
  isValid: (src: string) => getValidProductImages([src]).length > 0,
  photoForProviderId: (id: string) => photoByProviderId.get(id) ?? null,
};
const withResolvedImage = (p: BlogPost): BlogPost => ({ ...p, image: localizeImage(p.image, resolver) });

export function getAllPosts(): BlogPost[] {
  return [...(posts as BlogPost[])].map(withResolvedImage).sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getPostBySlug(slug: string): BlogPost | undefined {
  const post = (posts as BlogPost[]).find((p) => p.slug === slug);
  return post && withResolvedImage(post);
}

export function getPostContent(slug: string): string {
  // Última barrera: aunque una importación futura traiga el WhatsApp de Ecuador o promesas sin
  // respaldo, el HTML publicado pasa por las reglas centralizadas (src/lib/blog-sanitize.mjs).
  return localizeBlogHtml(sanitizeBlogHtml((blogContent as Record<string, string>)[slug] ?? ''), resolver);
}
