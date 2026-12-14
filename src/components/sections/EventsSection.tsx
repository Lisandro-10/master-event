"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { EventGallery, EventSummary } from "@/sanity/types";
import { blurProps, hotspotStyle, sanityImageSrc } from "@/sanity/image";
import { sanityImageLoader } from "@/sanity/imageLoader";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { EventGalleryModal, type GalleryMedia } from "@/components/modals/EventGalleryModal";

// Fondos de respaldo cuando la portada no carga (se rotan por posición)
const PLACEHOLDERS = [
  "from-primary/20 via-dark to-secondary",
  "from-secondary via-dark-deeper to-primary/10",
  "from-dark-deeper to-dark",
  "from-dark-deeper to-secondary/50",
];

function placeholderFor(event: EventSummary): string {
  let hash = 0;
  for (const ch of event._id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PLACEHOLDERS[hash % PLACEHOLDERS.length];
}

// ─── Gallery manager — pide la galería del evento seleccionado ───────────────

type GalleryStatus = "idle" | "loading" | "done" | "error";

function toMedia(gallery: EventGallery): GalleryMedia[] {
  return gallery.items.map((item, i): GalleryMedia =>
    item._type === "image"
      ? {
          type: "image",
          src: sanityImageSrc(item),
          alt: item.alt ?? `${gallery.title} — foto ${i + 1}`,
        }
      : { type: "video", src: item.src, poster: item.poster ?? undefined }
  );
}

interface GalleryManagerProps {
  event: EventSummary | null;
  onClose: () => void;
}

export const EventGalleryManager: React.FC<GalleryManagerProps> = ({ event, onClose }) => {
  const [media, setMedia] = useState<GalleryMedia[]>([]);
  const [status, setStatus] = useState<GalleryStatus>("idle");
  const slug = event?.slug ?? null;

  useEffect(() => {
    if (!slug) {
      setMedia([]);
      setStatus("idle");
      return;
    }

    const controller = new AbortController();
    setMedia([]);
    setStatus("loading");

    fetch(`/api/events/${encodeURIComponent(slug)}/gallery`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<EventGallery>;
      })
      .then((gallery) => {
        setMedia(toMedia(gallery));
        setStatus("done");
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        // Sin galería: el modal muestra el estado vacío
        setStatus("done");
      });

    return () => controller.abort();
  }, [slug]);

  return (
    <EventGalleryModal
      isOpen={!!event}
      onClose={onClose}
      media={media}
      discoveryStatus={status}
      eventTitle={event?.title}
      initialIndex={0}
    />
  );
};

// ─── EventCard ────────────────────────────────────────────────────────────────

interface EventCardProps {
  event: EventSummary;
  className?: string;
  style?: React.CSSProperties;
  titleSize?: "sm" | "lg" | "xl";
  /** Valor de `sizes` de next/image según el ancho que ocupa la tarjeta */
  sizes?: string;
  onClick?: () => void;
}

export const EventCard: React.FC<EventCardProps> = ({
  event,
  className = "",
  style,
  titleSize = "sm",
  sizes = "(max-width: 768px) 100vw, 50vw",
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);
  const cover = event.cover;
  const showImage = Boolean(cover?.url) && !imgError;

  const titleClasses = { sm: "text-sm", lg: "text-lg", xl: "text-xl" };

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-light/10 group cursor-pointer ${
        !showImage ? `bg-gradient-to-br ${placeholderFor(event)}` : ""
      } ${className}`}
      style={style}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onClick?.()}
      aria-label={`Ver galería de ${event.title}`}
    >
      {showImage && cover && (
        <Image
          loader={sanityImageLoader}
          src={sanityImageSrc(cover)}
          alt={cover.alt || event.title}
          fill
          {...blurProps(cover)}
          style={hotspotStyle(cover)}
          className="object-cover transition-transform duration-500 group-hover:scale-105"
          onError={() => setImgError(true)}
          sizes={sizes}
        />
      )}

      {/* Grid pattern */}
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(37,244,209,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(37,244,209,0.5) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-dark-deeper/85 via-dark-deeper/20 to-transparent group-hover:from-dark-deeper/90 transition-all duration-300" />

      {/* Expand icon */}
      <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/40 backdrop-blur border border-light/10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path
            d="M7.5 1.5H10.5V4.5M10.5 1.5L6.5 5.5M4.5 10.5H1.5V7.5M1.5 10.5L5.5 6.5"
            stroke="#25F4D1"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="absolute bottom-4 left-4 right-4 flex flex-col gap-1.5 z-10">
        <h3 className={`text-light font-bold leading-tight ${titleClasses[titleSize]}`}>
          {event.title}
        </h3>
        {event.location && (
          <span className="text-light/50 text-xs tracking-wide">{event.location}</span>
        )}
      </div>
    </div>
  );
};

// ─── Layouts ──────────────────────────────────────────────────────────────────

type LayoutProps = { items: EventSummary[]; onOpen: (e: EventSummary) => void };

function Layout1({ items, onOpen }: LayoutProps) {
  return (
    <div style={{ height: 420 }}>
      <EventCard event={items[0]} className="h-full" titleSize="xl" onClick={() => onOpen(items[0])} />
    </div>
  );
}

function Layout2({ items, onOpen }: LayoutProps) {
  return (
    <div className="grid grid-cols-2 gap-4" style={{ height: 420 }}>
      <EventCard event={items[0]} className="h-full" titleSize="lg" onClick={() => onOpen(items[0])} />
      <EventCard event={items[1]} className="h-full" titleSize="lg" onClick={() => onOpen(items[1])} />
    </div>
  );
}

function Layout3({ items, onOpen }: LayoutProps) {
  return (
    <div className="grid grid-cols-3 gap-4" style={{ height: 420 }}>
      <EventCard event={items[0]} className="col-span-2 h-full" titleSize="xl" onClick={() => onOpen(items[0])} />
      <div className="grid grid-rows-2 gap-4">
        <EventCard event={items[1]} className="h-full" titleSize="sm" onClick={() => onOpen(items[1])} />
        <EventCard event={items[2]} className="h-full" titleSize="sm" onClick={() => onOpen(items[2])} />
      </div>
    </div>
  );
}

function Layout4({ items, onOpen }: LayoutProps) {
  return (
    <div className="grid grid-cols-2 gap-4" style={{ height: 520 }}>
      <EventCard
        event={items[0]}
        className="row-span-2 h-full"
        style={{ gridRow: "1 / span 2" }}
      
        titleSize="xl"
        onClick={() => onOpen(items[0])}
      />
      <EventCard event={items[1]} className="h-full" titleSize="lg" onClick={() => onOpen(items[1])} />
      <EventCard event={items[2]} className="h-full" titleSize="sm" onClick={() => onOpen(items[2])} />
      <EventCard event={items[3]} className="h-full" titleSize="sm" onClick={() => onOpen(items[3])} />
    </div>
  );
}

function LayoutMany({ items, onOpen }: LayoutProps) {
  const ROW_H = 260;
  const GAP = 16;
  const featured = items[0];
  const tall = items[1];
  const remaining = items.slice(2);
  const rows: EventSummary[][] = [];
  for (let i = 0; i < remaining.length; i += 2) rows.push(remaining.slice(i, i + 2));
  const totalRows = rows.length + 1;
  const totalHeight = totalRows * ROW_H + (totalRows - 1) * GAP;

  return (
    <div
      className="grid grid-cols-3 gap-4"
      style={{ height: totalHeight, gridTemplateRows: `repeat(${totalRows}, ${ROW_H}px)` }}
    >
      <EventCard event={featured} style={{ gridColumn: "1 / span 2", gridRow: "1 / span 1" }} titleSize="xl" onClick={() => onOpen(featured)} />
      <EventCard event={tall} style={{ gridColumn: "3", gridRow: `1 / span ${totalRows}` }} titleSize="lg" onClick={() => onOpen(tall)} />
      {rows.map((pair, rowIdx) =>
        pair.length === 1 ? (
          <EventCard key={pair[0]._id} event={pair[0]} style={{ gridColumn: "1 / span 2", gridRow: rowIdx + 2 }} titleSize="sm" onClick={() => onOpen(pair[0])} />
        ) : (
          pair.map((ev, colIdx) => (
            <EventCard key={ev._id} event={ev} style={{ gridColumn: colIdx + 1, gridRow: rowIdx + 2 }} titleSize="sm" onClick={() => onOpen(ev)} />
          ))
        )
      )}
    </div>
  );
}

function DesktopLayout({ items, onOpen }: LayoutProps) {
  if (items.length === 0) return null;
  if (items.length === 1) return <Layout1 items={items} onOpen={onOpen} />;
  if (items.length === 2) return <Layout2 items={items} onOpen={onOpen} />;
  if (items.length === 3) return <Layout3 items={items} onOpen={onOpen} />;
  if (items.length === 4) return <Layout4 items={items} onOpen={onOpen} />;
  return <LayoutMany items={items} onOpen={onOpen} />;
}

// ─── Section ──────────────────────────────────────────────────────────────────

interface EventsSectionProps {
  /** Eventos ya traídos del servidor (los primeros N según el orden del Studio) */
  events: EventSummary[];
  /** Muestra el botón "Ver todos" hacia /eventos */
  showViewAll?: boolean;
}

export const EventsSection: React.FC<EventsSectionProps> = ({ events, showViewAll = false }) => {
  const [selectedEvent, setSelectedEvent] = useState<EventSummary | null>(null);

  return (
    <>
      <section id="events" className="relative py-20 md:py-28 px-4 overflow-hidden">
        <div className="absolute top-1/2 right-0 w-80 h-80 bg-primary/3 rounded-full blur-[100px] pointer-events-none" />

        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col items-center text-center gap-3 mb-12">
            <SectionLabel>Galería del Proyecto</SectionLabel>
            <h2 className="text-3xl md:text-5xl font-black text-light uppercase leading-tight">
              Nuestros
              <br />
              Eventos
            </h2>
          </div>

          {/* Mobile */}
          <div className="flex flex-col gap-4 md:hidden">
            {events.map((ev) => (
              <EventCard key={ev._id} event={ev} className="h-48" sizes="100vw" onClick={() => setSelectedEvent(ev)} />
            ))}
          </div>

          {/* Desktop */}
          <div className="hidden md:block">
            <DesktopLayout items={events} onOpen={setSelectedEvent} />
          </div>

          {events.length === 0 && (
            <div className="flex flex-col items-center justify-center h-48 border border-dashed border-light/10 rounded-2xl text-light/30 text-sm">
              No hay eventos disponibles aún.
            </div>
          )}

          {showViewAll && (
            <div className="flex justify-center mt-10">
              <Link
                href="/eventos"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-primary/40 text-primary text-sm font-semibold tracking-wide uppercase hover:bg-primary/10 transition-colors"
              >
                Ver todos los eventos
                <span aria-hidden>→</span>
              </Link>
            </div>
          )}
        </div>
      </section>

      <EventGalleryManager event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </>
  );
};
