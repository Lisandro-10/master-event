import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventsGrid } from "@/components/sections/EventsGrid";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { getEventsPage } from "@/sanity/fetch";

const PAGE_SIZE = 12;

interface PageProps {
  searchParams: { page?: string };
}

function parsePage(raw: string | undefined): number {
  const n = Number(raw ?? "1");
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export function generateMetadata({ searchParams }: PageProps): Metadata {
  const page = parsePage(searchParams.page);
  const canonical = page > 1 ? `/eventos?page=${page}` : "/eventos";
  return {
    title: page > 1 ? `Eventos realizados — página ${page}` : "Eventos realizados",
    description:
      "Fotos y videos de casamientos, cumpleaños, bodegas y eventos corporativos en Mendoza con sonido, DJ, luces y pantalla LED de Master Event.",
    alternates: { canonical },
    openGraph: { url: canonical },
  };
}

export default async function EventosPage({ searchParams }: PageProps) {
  const page = parsePage(searchParams.page);
  const { items, total } = await getEventsPage(page, PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (page > totalPages) notFound();

  return (
    <main className="min-h-screen bg-dark px-4 py-16 md:py-24">
      <div className="max-w-7xl mx-auto">
        <Link
          href="/#events"
          className="inline-flex items-center gap-2 text-light/50 hover:text-primary text-xs tracking-widest uppercase transition-colors mb-10"
        >
          <span aria-hidden>←</span> Volver al inicio
        </Link>

        <div className="flex flex-col items-center text-center gap-3 mb-12">
          <SectionLabel>Galería del Proyecto</SectionLabel>
          <h1 className="text-3xl md:text-5xl font-black text-light uppercase leading-tight">
            Todos los eventos
          </h1>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 border border-dashed border-light/10 rounded-2xl text-light/30 text-sm">
            No hay eventos disponibles aún.
          </div>
        ) : (
          <EventsGrid events={items} />
        )}

        {totalPages > 1 && (
          <nav className="flex items-center justify-center gap-6 mt-12 text-sm" aria-label="Paginación">
            {page > 1 ? (
              <Link href={page === 2 ? "/eventos" : `/eventos?page=${page - 1}`} className="text-primary hover:underline">
                ← Anteriores
              </Link>
            ) : (
              <span className="text-light/20">← Anteriores</span>
            )}
            <span className="text-light/40 tabular-nums">
              {page} / {totalPages}
            </span>
            {page < totalPages ? (
              <Link href={`/eventos?page=${page + 1}`} className="text-primary hover:underline">
                Siguientes →
              </Link>
            ) : (
              <span className="text-light/20">Siguientes →</span>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}
