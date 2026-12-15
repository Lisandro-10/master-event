// Queries GROQ. Las imágenes se resuelven en la query (URL + dimensiones + LQIP) para no
// necesitar el projectId en el cliente.

const IMAGE_PROJECTION = `{
  "url": asset->url,
  "width": asset->metadata.dimensions.width,
  "height": asset->metadata.dimensions.height,
  "lqip": asset->metadata.lqip,
  alt,
  hotspot,
  crop
}`;

const LISTABLE_EVENT = `_type == "event" && defined(slug.current) && defined(coverImage.asset)`;

/** Campos de un evento en las listas (home y /eventos). */
const EVENT_SUMMARY_PROJECTION = `{
  _id,
  title,
  "slug": slug.current,
  date,
  location,
  "cover": coverImage${IMAGE_PROJECTION}
}`;

/** Página de eventos, sin galería. `start` y `end` se interpolan ya validados (ver fetch.ts). */
export const eventsListQuery = (start: number, end: number) => `{
  "items": *[${LISTABLE_EVENT}] | order(orderRank asc) [${start}...${end}] ${EVENT_SUMMARY_PROJECTION},
  "total": count(*[${LISTABLE_EVENT}])
}`;

/** Cantidad de eventos destacados en la home. */
export const HOME_FEATURED = 4;

/**
 * Destacados de la home: los elegidos en el singleton `homePage` y los primeros según el orden
 * del Studio, para completar en fetch.ts.
 * - Se filtra con LISTABLE_EVENT antes de proyectar: una referencia débil a un evento borrado
 *   (o solo en borrador) resuelve a `null`, y `_type == "event"` la descarta.
 * - Los paréntesis son necesarios: sin ellos, después de `[]->` el filtro se aplica a cada
 *   evento por separado (no a la lista) y todos dan `null`.
 * - `coalesce(…, [])`: sin el singleton, o con el campo vacío, la expresión da `null`.
 * - `latest` con HOME_FEATURED alcanza: con k destacados, entre los primeros 4 hay como mucho
 *   k repetidos, así que siempre quedan al menos 4 − k para completar.
 */
export const HOME_FEATURED_QUERY = `{
  "featured": coalesce(
    (*[_id == "homePage"][0].featuredEvents[]->)[${LISTABLE_EVENT}]${EVENT_SUMMARY_PROJECTION},
    []
  ),
  "latest": *[${LISTABLE_EVENT}] | order(orderRank asc) [0...${HOME_FEATURED}] ${EVENT_SUMMARY_PROJECTION},
  "total": count(*[${LISTABLE_EVENT}])
}`;

/** Galería de un evento: fotos y solo los videos ya procesados. */
export const EVENT_GALLERY_QUERY = `*[_type == "event" && slug.current == $slug][0]{
  title,
  "items": coalesce(gallery[
    (_type == "image" && defined(asset)) ||
    (_type == "s3Video" && status == "ready" && defined(src))
  ]{
    _key,
    _type,
    _type == "image" => ${IMAGE_PROJECTION},
    _type == "s3Video" => { src, poster, width, height, duration }
  }, [])
}`;
