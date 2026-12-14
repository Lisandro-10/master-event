import { defineConfig } from "sanity";
import { structureTool } from "sanity/structure";
import { visionTool } from "@sanity/vision";
import { orderableDocumentListDeskItem } from "@sanity/orderable-document-list";
import { CalendarIcon } from "@sanity/icons/Calendar";
import { apiVersion, dataset, projectId } from "./env";
import { schemaTypes } from "./schemaTypes";

const isDev = process.env.NODE_ENV === "development";

export default defineConfig({
  name: "default",
  title: "Master Event",
  projectId,
  dataset,

  // Token en localStorage en lugar de cookie: así el input de video puede
  // mandar el token del usuario a /api/video-upload (otro dominio).
  auth: { loginMethod: "token" },

  plugins: [
    structureTool({
      title: "Contenido",
      structure: (S, context) =>
        S.list()
          .title("Contenido")
          .items([
            orderableDocumentListDeskItem({
              type: "event",
              title: "Eventos",
              icon: CalendarIcon,
              S,
              context,
            }),
          ]),
    }),
    ...(isDev ? [visionTool({ defaultApiVersion: apiVersion })] : []),
  ],

  schema: {
    types: schemaTypes,
    // Que "Crear nuevo" solo ofrezca eventos
    templates: (templates) => templates.filter(({ schemaType }) => schemaType === "event"),
  },

  document: {
    // Sin "duplicar": duplicar un evento copiaría las referencias a los mismos videos
    actions: (prev, { schemaType }) =>
      schemaType === "event" ? prev.filter(({ action }) => action !== "duplicate") : prev,
  },
});
