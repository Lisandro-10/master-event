// Tipos escritos a mano a partir de las proyecciones de queries.ts.
// En la Parte C (C1) se reemplazan por los que genera `npm run typegen`.

export interface SanityImageCrop {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface SanityImageHotspot {
  x: number;
  y: number;
  height?: number;
  width?: number;
}

/** Imagen ya resuelta por la query (URL del asset + metadata). */
export interface SanityImage {
  url: string;
  width: number;
  height: number;
  lqip?: string | null;
  alt?: string | null;
  hotspot?: SanityImageHotspot | null;
  crop?: SanityImageCrop | null;
}

export interface EventSummary {
  _id: string;
  title: string;
  slug: string;
  date?: string | null;
  location?: string | null;
  cover: SanityImage | null;
}

export interface EventsPage {
  items: EventSummary[];
  total: number;
}

/** Resultado crudo de HOME_FEATURED_QUERY (el `coalesce` garantiza el array de `featured`). */
export interface HomeFeaturedRaw {
  featured: EventSummary[];
  latest: EventSummary[];
  total: number;
}

export interface GalleryImage extends SanityImage {
  _key: string;
  _type: "image";
}

export interface GalleryVideo {
  _key: string;
  _type: "s3Video";
  src: string;
  poster?: string | null;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
}

export type GalleryItem = GalleryImage | GalleryVideo;

export interface EventGallery {
  title: string;
  items: GalleryItem[];
}
