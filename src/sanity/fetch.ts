import "server-only";
import { sanityClient } from "./client";
import { EVENT_TAG, REVALIDATE_SECONDS } from "./env";
import { EVENT_GALLERY_QUERY, eventsListQuery } from "./queries";
import type { EventGallery, EventsPage } from "./types";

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

export async function getEventGallery(slug: string): Promise<EventGallery | null> {
  return sanityFetch<EventGallery | null>(EVENT_GALLERY_QUERY, { slug }, null);
}
