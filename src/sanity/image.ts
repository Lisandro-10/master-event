// Helpers puros (cliente y servidor) para imágenes de Sanity ya resueltas por la query.
// El redimensionado y la conversión de formato los hace cdn.sanity.io vía imageLoader.ts.

import type { CSSProperties } from "react";
import type { SanityImage } from "./types";

/**
 * URL base del asset, con el recorte del Studio aplicado (`rect`).
 * El ancho, la calidad y el formato los agrega el loader.
 */
export function sanityImageSrc(image: SanityImage): string {
  const { crop, width, height } = image;
  if (!crop || !width || !height) return image.url;

  const left = Math.round(crop.left * width);
  const top = Math.round(crop.top * height);
  const w = Math.round((1 - crop.left - crop.right) * width);
  const h = Math.round((1 - crop.top - crop.bottom) * height);
  if (w <= 0 || h <= 0 || (left === 0 && top === 0 && w === width && h === height)) return image.url;

  const url = new URL(image.url);
  url.searchParams.set("rect", `${left},${top},${w},${h}`);
  return url.toString();
}

/**
 * `object-position` a partir del hotspot, para que `object-cover` no corte lo importante.
 * El hotspot está en coordenadas de la imagen original: se lo pasa a coordenadas del recorte.
 */
export function hotspotStyle(image: SanityImage): CSSProperties | undefined {
  const { hotspot, crop } = image;
  if (!hotspot) return undefined;
  const c = crop ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const cw = 1 - c.left - c.right;
  const ch = 1 - c.top - c.bottom;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const x = cw > 0 ? clamp(((hotspot.x - c.left) / cw) * 100) : 50;
  const y = ch > 0 ? clamp(((hotspot.y - c.top) / ch) * 100) : 50;
  return { objectPosition: `${x.toFixed(1)}% ${y.toFixed(1)}%` };
}

/** Props de blur para next/image si el asset tiene LQIP. */
export function blurProps(image: SanityImage): { placeholder?: "blur"; blurDataURL?: string } {
  return image.lqip ? { placeholder: "blur", blurDataURL: image.lqip } : {};
}
