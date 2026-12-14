// Configuración de Sanity para el sitio (solo servidor: no hay NEXT_PUBLIC_*).
// Sin SANITY_PROJECT_ID el sitio compila igual y la sección de eventos queda vacía.

export const projectId = process.env.SANITY_PROJECT_ID || "";
export const dataset = process.env.SANITY_DATASET || "production";

/** Fijo a propósito: desde 2025-02-19 la perspectiva por defecto es `published`. */
export const apiVersion = "2025-02-19";

export const isSanityConfigured = /^[a-z0-9-]+$/.test(projectId);

/** Tag de caché de Next para todo el contenido de eventos (lo invalida el webhook). */
export const EVENT_TAG = "event";

/** Segundos de revalidación de respaldo si el webhook no llegara. */
export const REVALIDATE_SECONDS = 3600;
