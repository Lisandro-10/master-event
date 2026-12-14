import "server-only";
import { createClient, type SanityClient } from "@sanity/client";
import { apiVersion, dataset, isSanityConfigured, projectId } from "./env";

/**
 * Cliente de solo lectura del dataset público.
 * `useCdn: false` (corrección 14): el webhook llega apenas se publica y el API CDN podría
 * devolver todavía la versión vieja, que Next guardaría hasta la próxima revalidación.
 * La caché de datos de Next ya cumple la función del CDN.
 */
export const sanityClient: SanityClient | null = isSanityConfigured
  ? createClient({
      projectId,
      dataset,
      apiVersion,
      useCdn: false,
      perspective: "published",
    })
  : null;
