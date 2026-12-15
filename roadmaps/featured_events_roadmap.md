# Roadmap: eventos destacados en la home (propuesta C, "paneles que se abren")

> Rama sugerida: `featured_events`, desde `sanity_integration` una vez mergeada.
> Diseño de referencia: canvas "Eventos destacados — propuestas", artboard **C · Paneles que se abren**.
> Forma de trabajo: igual que el roadmap de Sanity. Claude escribe el código y vos corrés los
> comandos y manejás git.

## Avance

- [x] A1. Studio: singleton "Página de inicio"
- [x] A2. Capa de datos (verificación en Vision pendiente, ver A2)
- [x] A3. Componentes
- [x] A4. Revalidación
- [x] A5. Documentación
- [ ] A6. Verificación del código (vos)
- [ ] Parte B (vos)
- [ ] Parte C: QA

## Objetivo

La home deja de mostrar los primeros 6 eventos y muestra **4 eventos destacados** que el dueño elige
desde el Studio. Se ven como 4 paneles verticales: uno abierto con foto, título, lugar, fecha y botón,
y los otros cerrados con el nombre de costado. `/eventos` no cambia.

## Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Cómo se marcan | Documento único **"Página de inicio"** (`homePage`, singleton) con un campo `featuredEvents`: lista de hasta 4 referencias a eventos | Un solo lugar para elegirlos. El orden se define arrastrando. El límite de 4 lo valida Sanity sin consultas extra. Con un booleano `featured` en cada evento, para destacar uno nuevo habría que acordarse de desmarcar otro, y el orden quedaría atado al de `/eventos` |
| Tipo de referencia | **Débil** (`weak: true`) | Si el dueño borra un evento destacado, Sanity no le bloquea el borrado con un error técnico. La home completa el lugar vacío sola (ver la fila siguiente) |
| Si faltan destacados | Se **completa hasta 4** con los primeros eventos según el orden del Studio (`orderRank`), sin repetir | La home nunca queda con huecos: antes de cargar el singleton, con menos de 4 elegidos o si se borra uno |
| Orden de los paneles | El de la lista del singleton. El primero arranca abierto | Lo controla el dueño arrastrando |
| Qué eventos se pueden elegir | Solo los que aparecen en el sitio (con slug y portada), sin los ya elegidos | El mismo criterio que `LISTABLE_EVENT`, así no se elige algo que después no se muestra. La query del sitio aplica el mismo `LISTABLE_EVENT`, así el criterio está en un solo lugar |
| Eventos sin publicar | El selector los deja elegir (por ser referencia débil), pero el sitio los descarta y completa con otro | El sitio lee con perspectiva `published`. La descripción del campo lo avisa: "Solo se muestran los eventos publicados" |
| Caché | El mismo tag `event` y el mismo webhook. Solo se amplía el filtro del webhook a `homePage` | La ruta `/api/revalidate` ya invalida el tag sin mirar el tipo. No hace falta código nuevo. El webhook tiene que tener activos los triggers Create, Update **y Delete** |
| Límite de 4 | Lo valida el Studio y además `getHomeFeatured` corta en 4 | La validación de Sanity solo corre en el Studio: una escritura por API o un script la saltea |
| "Ver todos los eventos" | Visible si `total > cantidad mostrada` | Igual que hoy |
| Tipos | Escritos a mano en `src/sanity/types.ts` | Como el resto. El typegen sigue pendiente aparte |

## Comportamiento de los paneles

| | Escritorio (≥ `md`) | Celular (< `md`) |
|---|---|---|
| Disposición | Fila de 4 paneles, alto 560 px. Abierto `flex-[4_1_0%]`, cerrados `flex-[1_1_0%]`, todos con `min-w-0` | Columna. Abierto ~360 px, cerrados 96 px |
| Cerrado | Nombre en vertical (`writing-mode: vertical-rl` + `rotate-180`), cortado con `…` | Nombre en una línea, cortado con `…`, sobre la foto |
| Abierto | Lugar · fecha, título (máx. 3 líneas) y pastilla "Ver fotos y videos →" | Igual |
| Abrir un panel | Pasar el mouse (`onPointerEnter` solo si `pointerType === "mouse"`), foco con Tab (solo si es `:focus-visible`) o clic | Tocarlo |
| Abrir la galería | Clic en el panel abierto (o Enter/Espacio con foco) | Tocar el panel ya abierto |
| Animación | Transición de `flex-grow` | Transición de `height` |
| `prefers-reduced-motion` | Sin transición (`motion-reduce:transition-none`), también en el zoom de la imagen | Igual |

**Por qué `flex-basis: 0` y `min-w-0`:** con `flex-grow` solo, el reparto del ancho depende del
contenido (el título vertical, el texto del panel abierto) y un título largo puede desbordar la fila.
Con base 0 el reparto es exactamente 4:1:1:1.

**Detalle que importa:** en un celular, un toque dispara `pointerenter` y después `click`. Si el hover
abriera el panel con cualquier puntero, el primer toque abriría el panel y la galería juntos. Por eso
el hover solo se activa con `pointerType === "mouse"` y el `click` decide: si el panel está cerrado lo
abre, y si está abierto abre la galería.

**El mismo problema con el foco:** en Chrome de Android (y con el mouse en Chrome y Firefox de
escritorio), tocar un `<button>` le da foco **antes** del `click`: `pointerdown` → `focus` → `click`.
Si `onFocus` abriera el panel siempre, React 18 re-renderiza en ese evento discreto y el `click` ya
encuentra el panel abierto, así que abre la galería en el primer toque. Por eso `onFocus` abre el panel
solo si el foco vino del teclado:

```tsx
onFocus={(e) => {
  if (e.currentTarget.matches(":focus-visible")) setOpenIndex(i);
}}
```

iOS Safari no da foco a los botones al tocarlos, así que el bug no se ve en iPhone: hay que probar en
Android.

**Salto en el celular:** al abrir un panel de abajo, el que estaba abierto arriba se achica ~264 px y
todo sube. Al terminar la transición (`onTransitionEnd` del panel abierto, filtrando
`propertyName === "height"`) se llama `scrollIntoView({ block: "nearest", behavior })` con `behavior`
en `"auto"` si `prefers-reduced-motion` y `"smooth"` si no. Solo en celular (< `md`), porque en
escritorio el alto no cambia.

**Accesibilidad:** cada panel es un `<button type="button">`. El `aria-label` cambia: "Mostrar {título}"
si está cerrado y "Ver fotos y videos de {título}" si está abierto. Adentro del botón solo va contenido
de tipo *phrasing*: título, lugar, fecha y pastilla son `<span>` (un `<h3>` o un `<div>` dentro de un
`<button>` es HTML inválido). No se agrega `onKeyDown`: el `<button>` nativo ya dispara `click` con Enter
y Espacio, y un handler extra lo ejecutaría dos veces. Como el `aria-label` ya da el nombre, la imagen
lleva `alt=""`. Foco visible con `outline` turquesa (`focus-visible:`).

**Imágenes:** `next/image` con `loader={sanityImageLoader}`, `fill`, `hotspotStyle` y `blurProps`, como
`EventCard`. Los cerrados recortan la misma imagen que el abierto, así que `sizes` se calcula para el
panel abierto. Con 4 paneles (4:1:1:1) ocupa ~4/7 del ancho, y la sección tiene un tope de 1280 px
(`max-w-7xl`), así que `sizes="(max-width: 768px) 100vw, (max-width: 1280px) 60vw, 760px"`. Con menos
paneles el abierto es más ancho: con 1 → `(max-width: 1280px) 100vw, 1280px`; con 2 (4:1) →
`(max-width: 1280px) 80vw, 1024px`; con 3 (4:1:1) → `(max-width: 1280px) 67vw, 860px` (siempre con el
`(max-width: 768px) 100vw` adelante). Si la portada falla, se usa el gradiente de `placeholderFor`.

**Fecha:** `date` es `YYYY-MM-DD`. Se formatea como "Marzo 2025" **sin `Date` ni `Intl`**: con un array
`MESES` y `date.slice(0, 4)` / `date.slice(5, 7)`. `toLocaleDateString("es-AR", …)` devuelve
"marzo de 2025", y como el componente es cliente, Node y el navegador podrían formatear distinto y
romper la hidratación. Si la fecha no tiene el formato esperado, devuelve `null`. Si no hay fecha ni
lugar, la línea no se muestra, y si hay solo uno, no queda un "·" suelto.

---

# PARTE A: Código (Claude)

### A1. Studio: singleton "Página de inicio"

- **`studio/schemaTypes/homePage.ts`** (nuevo):
  - `name: "homePage"`, `title: "Página de inicio"`, icono `HomeIcon` (`@sanity/icons/Home`).
  - Campo `featuredEvents`, título "Eventos destacados", `type: "array"` de
    `{ type: "reference", to: [{ type: "event" }], weak: true }`.
    - `options.filter` como **función**, para excluir los eventos ya elegidos (incluidos sus
      borradores, cuyo `_id` empieza con `drafts.`):
      ```ts
      filter: ({ document }) => {
        const ids = ((document.featuredEvents as { _ref?: string }[] | undefined) ?? [])
          .map((r) => r._ref)
          .filter((id): id is string => Boolean(id));
        return {
          filter: "defined(slug.current) && defined(coverImage.asset) && !(_id in $ids)",
          params: { ids: [...ids, ...ids.map((id) => `drafts.${id}`)] },
        };
      },
      ```
    - `options.disableNew: true`, para no crear eventos desde el selector.
    - Validación: `max(4)` y `unique()` como error, y la advertencia de "menos de 4" con `custom`,
      porque `rule.min(4)` no se evalúa cuando el campo está vacío (`undefined`), que es el estado
      inicial:
      ```ts
      validation: (rule) => [
        rule.max(4).unique(),
        rule
          .custom((value) =>
            ((value as unknown[] | undefined)?.length ?? 0) < 4
              ? "Elegí 4 eventos. Los lugares vacíos se completan con los primeros de la lista de Eventos."
              : true,
          )
          .warning(),
      ],
      ```
    - Descripción para el dueño: *"Los 4 eventos que se ven en la página principal. Arrastralos para
      cambiar el orden: el primero aparece abierto. Solo se muestran los eventos publicados."*
  - `preview` con título fijo "Página de inicio". Sin él, el Studio arma el título del documento con
    el primer campo y muestra `featuredEvents: [{_weak: …}, …]`. La estructura también le pone
    `.title("Página de inicio")` al panel.
- **`studio/schemaTypes/index.ts`**: agregar `homePage`.
- **`studio/sanity.config.ts`**:
  - Estructura: un ítem "Página de inicio" arriba de todo
    (`S.listItem().id("homePage").title("Página de inicio").icon(HomeIcon)`), que abre
    `S.document().schemaType("homePage").documentId("homePage")`, después un `S.divider()` y "Eventos"
    como hoy.
  - `schema.templates`: ya filtra a `event`, así que `homePage` no aparece en "Crear nuevo". No hay
    que cambiarlo.
  - `document.actions`: para `homePage`, dejar solo `publish`, `discardChanges` y `restore` (sin borrar,
    duplicar ni despublicar).

### A2. Capa de datos (`src/sanity/`)

- **`queries.ts`**:
  - Extraer la proyección de `eventsListQuery` a `EVENT_SUMMARY_PROJECTION`, para reutilizarla.
  - Nueva `HOME_FEATURED_QUERY` (con `HOME_FEATURED = 4` exportado desde `queries.ts`):
    ```groq
    {
      "featured": coalesce(
        (*[_id == "homePage"][0].featuredEvents[]->)[${LISTABLE_EVENT}]${EVENT_SUMMARY_PROJECTION},
        []
      ),
      "latest": *[${LISTABLE_EVENT}] | order(orderRank asc) [0...${HOME_FEATURED}] ${EVENT_SUMMARY_PROJECTION},
      "total": count(*[${LISTABLE_EVENT}])
    }
    ```
    - Se filtra con `LISTABLE_EVENT` **antes** de proyectar: es el mismo criterio que `/eventos` y que
      el selector del Studio. Una referencia débil a un evento borrado (o solo en borrador) devuelve
      `null`, y `_type == "event"` la descarta.
    - Los paréntesis alrededor de `featuredEvents[]->` son obligatorios: sin ellos el filtro se
      aplica a cada evento y no a la lista, todos dan `null` y la home muestra solo el relleno.
    - `coalesce(…, [])`: sin el singleton, o con el campo vacío, la expresión da `null`, no `[]`.
    - `latest` trae 4 y alcanza: si hay k destacados, entre los primeros 4 hay como mucho k repetidos,
      así que siempre quedan al menos 4 − k para completar.
    - Verificar en Vision antes de cerrar A2: sin singleton, con 2 elegidos y con una referencia a un
      evento borrado.
- **`types.ts`**: `HomeFeaturedRaw { featured: EventSummary[]; latest: EventSummary[]; total: number }`
  (el `coalesce` garantiza el array).
- **`fetch.ts`**: `getHomeFeatured(): Promise<EventsPage>`.
  - Toma `featured` sin duplicados, **corta en `HOME_FEATURED`** (la validación del Studio no protege
    de escrituras por API) y completa hasta 4 con `latest`, salteando los `_id` ya usados.
  - Devuelve `{ items, total }` con el mismo `EventsPage` de hoy. Fallback
    `{ featured: [], latest: [], total: 0 }` para el fetch, así el resultado es `{ items: [], total: 0 }`.
- **`src/sanity/format.ts`** (nuevo, sin `server-only` porque lo usa un componente cliente):
  `formatEventMonth(date)` → "Marzo 2025" o `null`, con el array `MESES` (ver "Fecha").

### A3. Componentes

- **Extraer** de `EventsSection.tsx`:
  - `EventCard` → `src/components/ui/EventCard.tsx` (con `placeholderFor`, que también se exporta).
    De paso se corrige un problema de accesibilidad que ya existía: hoy es un `div role="button"` que
    solo responde a Enter, no a Espacio. Pasa a ser `<button type="button">` sin `onKeyDown`, con el
    `<h3>` y el `<span>` del texto cambiados a `<span>` (contenido válido dentro de un botón),
    `text-left` y el mismo aspecto. En `/eventos` no cambia nada visible.
  - `EventGalleryManager` → `src/components/modals/EventGalleryManager.tsx`, sin cambios.
  - Actualizar los imports de `EventsGrid.tsx`.
- **Reescribir `EventsSection.tsx`** como la sección de paneles:
  - Encabezado como el del artboard C: `SectionLabel` + "Nuestros eventos" a la izquierda y el párrafo
    descriptivo a la derecha.
  - Un subcomponente `EventPanel` con los estados de la tabla de comportamiento, incluidos el
    `onFocus` con `:focus-visible`, el `scrollIntoView` en celular y el `sizes` según la cantidad de
    paneles.
  - Funciona con 1 a 4 eventos. Con 1 queda un solo panel abierto a todo el ancho.
  - Estado vacío y botón "Ver todos los eventos" como hoy.
  - Se borran `Layout1` a `LayoutMany` y `DesktopLayout`. De paso desaparece el bug de `Layout4`, que
    con 4 eventos manda el cuarto a una tercera fila fuera de los 520 px.
- **`src/app/page.tsx`**: reemplazar `getEventsPage(1, 6)` por `getHomeFeatured()` y
  `showViewAll={total > items.length}`.

### A4. Revalidación

- **`src/app/api/revalidate/route.ts`**: solo actualizar el comentario con el filtro nuevo del webhook
  y los triggers que tiene que tener (Create, Update y Delete). La lógica no cambia.

### A5. Documentación

- **`CLAUDE.md`**: la home trae los destacados del singleton `homePage` y completa con los primeros
  eventos. Agregar el filtro del webhook.
- **Este roadmap**: marcar el avance.

### A6. Verificación del código (la corrés vos)

```bash
npm run lint
npx tsc --noEmit
npm run build
npm --prefix studio run build   # que el schema del Studio compile
```

---

# PARTE B: Configuración manual (vos)

El orden importa: el webhook se actualiza **antes** de publicar la "Página de inicio". Si no, ese
primer cambio tarda hasta 1 hora en verse (lo que tarda la revalidación de respaldo).

### B1. Probar el Studio en local
`npm run studio:dev` → "Página de inicio" aparece arriba, el selector solo ofrece eventos con portada
y no repite los ya elegidos, no deja elegir 5 y avisa si hay menos de 4 (también con la lista vacía).
No se puede borrar, duplicar ni despublicar. **No publicar todavía** si el webhook sigue sin actualizar.

### B2. Webhook en sanity.io/manage
Cambiar el filtro de:
```groq
_type == "event" && !(_id in path("drafts.**"))
```
a:
```groq
_type in ["event", "homePage"] && !(_id in path("drafts.**"))
```
Y confirmar que estén marcados los triggers **Create, Update y Delete**. Sin Delete, borrar un evento
destacado no actualiza la home hasta la revalidación de respaldo (1 hora).

### B3. Deploys
1. Merge y deploy del sitio en Vercel. Mientras no exista el singleton, la home muestra los primeros 4
   eventos según el orden del Studio, así que se puede subir antes.
2. `npm run studio:deploy`.

### B4. Cargar los destacados
En el Studio desplegado: "Página de inicio" → elegir los 4 → ordenar → **Publicar**.

---

# PARTE C: QA

- [ ] **Sin singleton** (antes de B4): la home muestra los primeros 4 eventos según el orden del Studio.
- [ ] **Con 4 elegidos:** aparecen en ese orden y el primero arranca abierto.
- [ ] **Con 2 elegidos:** se completan con 2 eventos más, sin repetir.
- [ ] **Al borrar un evento destacado:** el Studio no bloquea el borrado y la home completa el hueco
      en segundos (trigger Delete del webhook).
- [ ] **Destacado sin publicar** (solo borrador): no aparece en la home y se completa con otro.
- [ ] **Al publicar el singleton:** la home se actualiza en segundos (webhook → `revalidateTag`).
- [ ] **Al editar un destacado** (título o portada): también se actualiza.
- [ ] **Escritorio:** el hover abre el panel y el clic en el abierto abre la galería. Con Tab cada
      panel se abre al recibir foco, Enter y Espacio abren la galería, y el foco se ve.
- [ ] **Escritorio, clic directo:** con el mouse quieto sobre un panel cerrado (por ejemplo, después
      de scrollear), el primer clic solo abre el panel.
- [ ] **Android (Chrome) e iPhone (Safari):** el primer toque solo abre el panel y el segundo abre la
      galería. Android es el caso que importa por el foco (ver "El mismo problema con el foco").
- [ ] **Celular, abrir un panel de abajo** con el primero abierto: el panel tocado queda a la vista.
- [ ] **Reduced motion activado:** no hay animación (ni de los paneles ni del zoom de la imagen).
- [ ] **Imágenes:** en una pantalla de 1920 px, la portada del panel abierto se pide con `w=828` en
      pantallas comunes y `w=1920` en retina, nunca `w=3840` (pestaña Network, parámetro `w=` de
      cdn.sanity.io).
- [ ] **Título largo** ("Evento en café - bar Coordenadas en Potrerillos"): se corta con `…` en vertical
      y entra en 3 líneas abierto.
- [ ] **Evento sin fecha o sin lugar:** no queda un "·" suelto.
- [ ] `/eventos` sigue igual.
- [ ] Lighthouse de la home: sin regresión en LCP ni CLS (la sección está debajo del pliegue y las
      imágenes cargan con lazy loading).

## Resumen de archivos

| Archivo | Cambio |
|---|---|
| `studio/schemaTypes/homePage.ts` | Nuevo |
| `studio/schemaTypes/index.ts` | Registra `homePage` |
| `studio/sanity.config.ts` | Ítem singleton en la estructura y acciones limitadas |
| `src/sanity/queries.ts` | Proyección compartida y `HOME_FEATURED_QUERY` |
| `src/sanity/types.ts` | `HomeFeaturedRaw` |
| `src/sanity/fetch.ts` | `getHomeFeatured()` con relleno |
| `src/sanity/format.ts` | Nuevo: `formatEventMonth` |
| `src/components/ui/EventCard.tsx` | Nuevo (extraído), pasa a `<button>` |
| `src/components/modals/EventGalleryManager.tsx` | Nuevo (extraído) |
| `src/components/sections/EventsSection.tsx` | Reescrito: paneles |
| `src/components/sections/EventsGrid.tsx` | Imports |
| `src/app/page.tsx` | Usa `getHomeFeatured()` |
| `src/app/api/revalidate/route.ts` | Comentario del filtro |
| `CLAUDE.md` | Arquitectura y webhook |

## Fuera de alcance (posibles extensiones)

- Reproducir el video del evento en el panel abierto (necesita elegir qué video usar).
- Mostrar en la lista de Eventos del Studio cuáles están destacados (un badge de documento).
- Un diseño propio para la versión mobile en el canvas antes de codificarla.
