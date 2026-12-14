// Variables SANITY_STUDIO_* : Sanity las inyecta en el bundle del Studio
// (desde studio/.env en local, o desde el entorno al hacer `sanity deploy`).

export const projectId = process.env.SANITY_STUDIO_PROJECT_ID || "";
export const dataset = process.env.SANITY_STUDIO_DATASET || "production";
export const studioHost = process.env.SANITY_STUDIO_HOST || "masterevent";

/** URL base del sitio Next que firma las subidas (POST /api/video-upload). */
export const uploadApiBase = (process.env.SANITY_STUDIO_UPLOAD_API || "").replace(/\/+$/, "");

export const apiVersion = "2025-02-19";

if (!projectId) {
  // No se corta la ejecución: `sanity build` tiene que poder correr en CI sin .env
  console.warn("[studio] Falta SANITY_STUDIO_PROJECT_ID en studio/.env");
}
