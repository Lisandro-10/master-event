import { defineField, defineType } from "sanity";
import { PlayIcon } from "@sanity/icons/Play";
import { S3VideoInput } from "../components/S3VideoInput";

export const VIDEO_STATUS = {
  uploading: "Subiendo",
  processing: "Procesando",
  ready: "Listo",
  error: "Error",
} as const;

export type VideoStatus = keyof typeof VIDEO_STATUS;

/**
 * Video guardado en S3 (no en Sanity). El documento solo guarda el estado y las URLs.
 *
 * - `rawKey` es la fuente de verdad del item: la Lambda busca en Sanity el item con esa key
 *   (uploads/raw/<uuid>.<ext>) y le escribe `status`, `src`, `poster` y la metadata.
 * - Todos los campos son de solo lectura: el dueño solo arrastra el archivo.
 */
export const s3Video = defineType({
  name: "s3Video",
  title: "Video",
  type: "object",
  icon: PlayIcon,
  components: { input: S3VideoInput },
  fields: [
    defineField({ name: "originalFilename", title: "Archivo original", type: "string", readOnly: true }),
    defineField({ name: "rawKey", title: "Key del original en S3", type: "string", readOnly: true }),
    defineField({
      name: "status",
      title: "Estado",
      type: "string",
      readOnly: true,
      options: {
        list: Object.entries(VIDEO_STATUS).map(([value, title]) => ({ value, title })),
      },
    }),
    defineField({ name: "statusChangedAt", title: "Último cambio de estado", type: "datetime", readOnly: true }),
    defineField({ name: "src", title: "URL del video", type: "url", readOnly: true }),
    defineField({ name: "poster", title: "URL del poster", type: "url", readOnly: true }),
    defineField({ name: "width", type: "number", readOnly: true }),
    defineField({ name: "height", type: "number", readOnly: true }),
    defineField({ name: "duration", title: "Duración (s)", type: "number", readOnly: true }),
    defineField({ name: "errorMessage", title: "Detalle del error", type: "string", readOnly: true }),
  ],
  preview: {
    select: { filename: "originalFilename", status: "status", duration: "duration" },
    prepare({ filename, status, duration }) {
      const label = VIDEO_STATUS[status as VideoStatus] ?? "Sin archivo";
      const secs = typeof duration === "number" ? ` · ${Math.round(duration)} s` : "";
      return {
        title: filename || "Video",
        subtitle: `${label}${secs}`,
        media: PlayIcon,
      };
    },
  },
});
