import "server-only";
import { sanityClient } from "./client";
import { EVENT_TAG, REVALIDATE_SECONDS } from "./env";
import { EVENT_GALLERY_QUERY, eventsListQuery, HOME_FEATURED, HOME_FEATURED_QUERY } from "./queries";
import type { EventGallery, EventsPage, EventSummary, HomeFeaturedRaw } from "./types";

/**
 * Fetch con caché de Next (tag `event` + revalidación de respaldo).
 * Ante cualquier error, o si Sanity no está configurado, devuelve `fallback`:
 * el sitio nunca se rompe por Sanity.
 */
async function sanityFetch<T>(query: string, params: Record<string, unknown>, fallback: T): Promise<T> {
  if (!sanityClient) return fallback;
  try {
    const result = await sanityClient.fetch<T | null>(query, params, {
      next: { tags: [EVENT_TAG], revalidate: REVALIDATE_SECONDS },
    });
    return result ?? fallback;
  } catch (err) {
    console.error("[sanity] Error en fetch:", err);
    return fallback;
  }
}

export async function getEventsPage(page: number, pageSize: number): Promise<EventsPage> {
  const safePage = Number.isInteger(page) && page > 0 ? page : 1;
  const safeSize = Math.min(Math.max(Math.trunc(pageSize) || 1, 1), 48);
  const start = (safePage - 1) * safeSize;
  return sanityFetch<EventsPage>(eventsListQuery(start, start + safeSize), {}, { items: [], total: 0 });
}

/**
 * Eventos destacados de la home: los del singleton `homePage`, en su orden, sin duplicados y como
 * mucho HOME_FEATURED (la validación del Studio no protege de escrituras por API). Los lugares
 * vacíos se completan con los primeros eventos según el orden del Studio.
 */
export async function getHomeFeatured(): Promise<EventsPage> {
  const { featured, latest, total } = await sanityFetch<HomeFeaturedRaw>(HOME_FEATURED_QUERY, {}, {
    featured: [],
    latest: [],
    total: 0,
  });

  const items: EventSummary[] = [];
  const used = new Set<string>();
  for (const event of [...(featured ?? []), ...(latest ?? [])]) {
    if (items.length >= HOME_FEATURED) break;
    if (!event || used.has(event._id)) continue;
    used.add(event._id);
    items.push(event);
  }

  return { items, total };
}

export async function getEventGallery(slug: string): Promise<EventGallery | null> {
  return sanityFetch<EventGallery | null>(EVENT_GALLERY_QUERY, { slug }, null);
}
