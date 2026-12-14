import type { ImageLoaderProps } from "next/image";

/**
 * Loader de next/image para cdn.sanity.io: Sanity redimensiona y convierte (AVIF/WebP) al vuelo.
 * Todas las imágenes de Sanity tienen que usar este loader: sin él pasan por el optimizador
 * de Vercel y gastan su cuota.
 */
export function sanityImageLoader({ src, width, quality }: ImageLoaderProps): string {
  const url = new URL(src);
  url.searchParams.set("w", String(width));
  url.searchParams.set("q", String(quality ?? 75));
  url.searchParams.set("fit", "max"); // nunca agrandar
  url.searchParams.set("auto", "format");
  return url.toString();
}
