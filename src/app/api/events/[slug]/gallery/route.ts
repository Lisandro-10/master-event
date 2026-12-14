// Galería de un evento bajo demanda (la pide el modal al abrirse).
// La consulta a Sanity queda en la caché de datos de Next con el tag "event",
// así que solo vuelve a Sanity después de una publicación o de la revalidación de respaldo.

import { NextResponse } from "next/server";
import { getEventGallery } from "@/sanity/fetch";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { slug: string } }) {
  const slug = decodeURIComponent(params.slug);
  if (!/^[a-z0-9][a-z0-9-]{0,95}$/i.test(slug)) {
    return NextResponse.json({ error: "Slug inválido" }, { status: 400 });
  }

  const gallery = await getEventGallery(slug);
  if (!gallery) return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });

  return NextResponse.json(gallery, {
    // Caché corta en el navegador; la fuente de verdad sigue siendo la caché de Next
    headers: { "Cache-Control": "private, max-age=60" },
  });
}
