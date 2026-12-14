import { defineArrayMember, defineField, defineType } from "sanity";
import { CalendarIcon } from "@sanity/icons/Calendar";
import { orderRankField, orderRankOrdering } from "@sanity/orderable-document-list";

const altField = defineField({
  name: "alt",
  title: "Descripción de la foto",
  type: "string",
  description: "Qué se ve en la foto, en pocas palabras. Ayuda a Google y a personas con lector de pantalla.",
});

export const event = defineType({
  name: "event",
  title: "Evento",
  type: "document",
  icon: CalendarIcon,
  orderings: [orderRankOrdering],
  fields: [
    defineField({
      name: "title",
      title: "Nombre del evento",
      type: "string",
      description: 'Ej.: "Casamiento en Bodega Jean Bousquet"',
      validation: (rule) => rule.required().max(90),
    }),
    defineField({
      name: "slug",
      title: "Dirección (URL)",
      type: "slug",
      description: 'Tocá "Generate" para crearla a partir del nombre.',
      options: { source: "title", maxLength: 80 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "date",
      title: "Fecha",
      type: "date",
      options: { dateFormat: "DD/MM/YYYY" },
    }),
    defineField({
      name: "location",
      title: "Lugar",
      type: "string",
      description: 'Ej.: "Potrerillos, Mendoza"',
    }),
    defineField({
      name: "coverImage",
      title: "Foto de portada",
      type: "image",
      description:
        "La foto que se ve en la página principal. Subila tal cual sale del celular. Con el punto (hotspot) marcás qué parte no se tiene que recortar.",
      options: { hotspot: true },
      fields: [altField],
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "gallery",
      title: "Galería (fotos y videos)",
      type: "array",
      description:
        "Arrastrá fotos y videos. Los videos se procesan solos en unos minutos; mientras tanto no aparecen en el sitio.",
      options: { layout: "grid" },
      of: [
        defineArrayMember({
          type: "image",
          title: "Foto",
          options: { hotspot: true },
          fields: [altField],
        }),
        defineArrayMember({ type: "s3Video" }),
      ],
      validation: (rule) =>
        rule.custom((items) => {
          const pending = (items ?? []).filter(
            (item) =>
              (item as { _type?: string })._type === "s3Video" &&
              (item as { status?: string }).status !== "ready",
          );
          if (pending.length === 0) return true;
          return {
            level: "warning",
            message: `${pending.length} video(s) todavía no están listos: no se van a ver en el sitio hasta que terminen de procesarse.`,
          };
        }),
    }),
    orderRankField({ type: "event", newItemPosition: "before" }),
  ],
  preview: {
    select: { title: "title", date: "date", location: "location", media: "coverImage" },
    prepare({ title, date, location, media }) {
      const fecha = date ? new Date(`${date}T12:00:00`).toLocaleDateString("es-AR") : null;
      return {
        title: title || "Evento sin nombre",
        subtitle: [fecha, location].filter(Boolean).join(" · "),
        media,
      };
    },
  },
});
