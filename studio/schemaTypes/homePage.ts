import { defineArrayMember, defineField, defineType } from "sanity";
import { HomeIcon } from "@sanity/icons/Home";

/** Cantidad de eventos destacados en la home (igual que HOME_FEATURED en src/sanity/queries.ts). */
const HOME_FEATURED = 4;

/**
 * Singleton "Página de inicio" (_id fijo "homePage", ver sanity.config.ts).
 * Las referencias son débiles: borrar un evento destacado no queda bloqueado,
 * y el sitio completa el lugar vacío con los primeros eventos de la lista.
 */
export const homePage = defineType({
  name: "homePage",
  title: "Página de inicio",
  type: "document",
  icon: HomeIcon,
  // Sin esto el Studio arma el título con el primer campo ("featuredEvents: [{_weak: …}]")
  preview: {
    prepare: () => ({ title: "Página de inicio", subtitle: "Eventos destacados" }),
  },
  fields: [
    defineField({
      name: "featuredEvents",
      title: "Eventos destacados",
      type: "array",
      description:
        "Los 4 eventos que se ven en la página principal. Arrastralos para cambiar el orden: el primero aparece abierto. Solo se muestran los eventos publicados.",
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "event" }],
          weak: true,
          options: {
            disableNew: true,
            // Mismo criterio que LISTABLE_EVENT del sitio, sin los ya elegidos (ni sus borradores)
            filter: ({ document }) => {
              const ids = ((document.featuredEvents as { _ref?: string }[] | undefined) ?? [])
                .map((r) => r._ref)
                .filter((id): id is string => Boolean(id));
              return {
                filter: "defined(slug.current) && defined(coverImage.asset) && !(_id in $ids)",
                params: { ids: [...ids, ...ids.map((id) => `drafts.${id}`)] },
              };
            },
          },
        }),
      ],
      validation: (rule) => [
        rule.max(HOME_FEATURED).unique(),
        // rule.min() no se evalúa con el campo vacío (undefined), que es el estado inicial
        rule
          .custom((value) =>
            ((value as unknown[] | undefined)?.length ?? 0) < HOME_FEATURED
              ? "Elegí 4 eventos. Los lugares vacíos se completan con los primeros de la lista de Eventos."
              : true,
          )
          .warning(),
      ],
    }),
  ],
});
