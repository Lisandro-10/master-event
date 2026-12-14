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

/** Página de eventos, sin galería. `start` y `end` se interpolan ya validados (ver fetch.ts). */
export const eventsListQuery = (start: number, end: number) => `{
  "items": *[${LISTABLE_EVENT}] | order(orderRank asc) [${start}...${end}] {
    _id,
    title,
    "slug": slug.current,
    date,
    location,
    "cover": coverImage${IMAGE_PROJECTION}
  },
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
