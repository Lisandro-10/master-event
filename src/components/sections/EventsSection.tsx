"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import type { EventSummary } from "@/sanity/types";
import { blurProps, hotspotStyle, sanityImageSrc } from "@/sanity/image";
import { sanityImageLoader } from "@/sanity/imageLoader";
import { formatEventMonth } from "@/sanity/format";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { placeholderFor } from "@/components/ui/EventCard";
import { EventGalleryManager } from "@/components/modals/EventGalleryManager";

// `sizes` del panel abierto según la cantidad de paneles (4:1:1:1, 4:1:1, 4:1 o uno solo),
// con la sección limitada a 1280 px (max-w-7xl). Los cerrados recortan la misma imagen.
const PANEL_SIZES: Record<number, string> = {
  1: "(max-width: 768px) 100vw, (max-width: 1280px) 100vw, 1280px",
  2: "(max-width: 768px) 100vw, (max-width: 1280px) 80vw, 1024px",
  3: "(max-width: 768px) 100vw, (max-width: 1280px) 67vw, 860px",
  4: "(max-width: 768px) 100vw, (max-width: 1280px) 60vw, 760px",
};

const MOBILE_QUERY = "(max-width: 767px)"; // < md
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function matchesMedia(query: string): boolean {
  return typeof window !== "undefined" && window.matchMedia(query).matches;
}

/** El foco vino del teclado (en un toque o un clic, `:focus-visible` no aplica a un botón). */
function isKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false; // navegador sin soporte de :focus-visible
  }
}

/** "Lugar · Marzo 2025", sin "·" suelto si falta uno de los dos. */
function eventMeta(event: EventSummary): string | null {
  const parts = [event.location?.trim(), formatEventMonth(event.date)].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

// ─── Panel ────────────────────────────────────────────────────────────────────

interface EventPanelProps {
  event: EventSummary;
  open: boolean;
  sizes: string;
  /** Abre este panel (cierra el que estaba abierto). */
  onOpen: () => void;
  /** Abre la galería del evento. */
  onSelect: () => void;
}

const EventPanel: React.FC<EventPanelProps> = ({ event, open, sizes, onOpen, onSelect }) => {
  const [imgError, setImgError] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  const cover = event.cover;
  const showImage = Boolean(cover?.url) && !imgError;
  const meta = eventMeta(event);

  // Con reduced motion no hay transición ni `transitionend`: se lleva el panel a la vista acá
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (open && matchesMedia(MOBILE_QUERY) && matchesMedia(REDUCED_MOTION_QUERY)) {
      ref.current?.scrollIntoView({ block: "nearest", behavior: "auto" });
    }
  }, [open]);

  return (
    <button
      ref={ref}
      type="button"
      aria-label={open ? `Ver fotos y videos de ${event.title}` : `Mostrar ${event.title}`}
      className={`group relative block min-w-0 p-0 text-left text-light overflow-hidden rounded-[22px] border border-light/10 cursor-pointer outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:[outline-offset:-4px] transition-[flex-grow,height] duration-500 ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none md:h-auto ${
        open ? "h-[360px] md:flex-[4_1_0%]" : "h-24 md:flex-[1_1_0%]"
      } ${!showImage ? `bg-gradient-to-br ${placeholderFor(event)}` : ""}`}
      // Solo con mouse: en un celular el toque dispara pointerenter y después click, y abriría
      // el panel y la galería juntos
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onOpen();
      }}
      // Respaldo del anterior: si el mouse ya estaba encima (al cargar la página o al cerrar el
      // modal) no hay pointerenter, pero al moverlo se abre igual
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" && !open) onOpen();
      }}
      // Solo con teclado: en Android (y con el mouse en Chrome/Firefox) el botón recibe foco
      // antes del click, y el click encontraría el panel ya abierto
      onFocus={(e) => {
        if (isKeyboardFocus(e.currentTarget)) onOpen();
      }}
      onClick={() => (open ? onSelect() : onOpen())}
      // En celular el panel que se cierra arriba hace subir todo: al terminar, se trae a la vista
      onTransitionEnd={(e) => {
        if (!open || e.target !== e.currentTarget || e.propertyName !== "height") return;
        if (!matchesMedia(MOBILE_QUERY)) return;
        e.currentTarget.scrollIntoView({
          block: "nearest",
          behavior: matchesMedia(REDUCED_MOTION_QUERY) ? "auto" : "smooth",
        });
      }}
    >
      {showImage && cover && (
        <Image
          loader={sanityImageLoader}
          src={sanityImageSrc(cover)}
          alt=""
          fill
          {...blurProps(cover)}
          style={hotspotStyle(cover)}
          className="object-cover transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          onError={() => setImgError(true)}
          sizes={sizes}
        />
      )}

      <span className="absolute inset-0 pointer-events-none bg-[linear-gradient(0deg,rgba(9,21,18,.9)_0%,rgba(9,21,18,.25)_50%,rgba(9,21,18,.05)_100%)]" />

      {/* Cerrado: nombre en vertical (escritorio) o en una línea (celular) */}
      <span
        aria-hidden="true"
        className={`transition-opacity duration-300 motion-reduce:transition-none ${
          open ? "opacity-0" : "opacity-100 delay-200"
        }`}
      >
        <span className="hidden md:block absolute left-[22px] bottom-[26px] max-h-[calc(100%-52px)] truncate rotate-180 [writing-mode:vertical-rl] text-xl font-black uppercase tracking-[0.02em]">
          {event.title}
        </span>
        <span className="md:hidden absolute inset-x-5 top-1/2 -translate-y-1/2 block truncate text-lg font-black uppercase tracking-[0.02em]">
          {event.title}
        </span>
      </span>

      {/* Abierto: lugar · fecha, título y pastilla */}
      <span
        aria-hidden="true"
        className={`absolute inset-x-6 bottom-6 md:inset-x-8 md:bottom-8 flex flex-col items-start gap-3 transition-opacity duration-300 motion-reduce:transition-none ${
          open ? "opacity-100 delay-200" : "opacity-0"
        }`}
      >
        {meta && <span className="text-sm text-light/80">{meta}</span>}
        <span className="max-w-[560px] line-clamp-3 text-[length:clamp(26px,3.4vw,48px)] font-black uppercase leading-[0.98] tracking-tight">
          {event.title}
        </span>
        <span className="inline-flex items-center gap-2.5 min-h-[46px] px-[22px] mt-1.5 rounded-full bg-primary text-dark text-sm font-bold">
          Ver fotos y videos <span aria-hidden="true">→</span>
        </span>
      </span>
    </button>
  );
};

// ─── Section ──────────────────────────────────────────────────────────────────

interface EventsSectionProps {
  /** Eventos destacados ya traídos del servidor (de 0 a 4, en orden) */
  events: EventSummary[];
  /** Muestra el botón "Ver todos" hacia /eventos */
  showViewAll?: boolean;
}

export const EventsSection: React.FC<EventsSectionProps> = ({ events, showViewAll = false }) => {
  const [openIndex, setOpenIndex] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<EventSummary | null>(null);
  const sizes = PANEL_SIZES[Math.min(Math.max(events.length, 1), 4)];

  return (
    <>
      <section id="events" className="relative py-20 md:py-28 px-4 overflow-hidden">
        <div className="absolute top-1/2 right-0 w-80 h-80 bg-primary/3 rounded-full blur-[100px] pointer-events-none" />

        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col items-start gap-3 mb-10 md:mb-12">
            <SectionLabel>Eventos</SectionLabel>
          </div>

          {events.length > 0 ? (
            <div className="flex flex-col gap-3 md:flex-row md:h-[560px]">
              {events.map((ev, i) => (
                <EventPanel
                  key={ev._id}
                  event={ev}
                  open={i === openIndex}
                  sizes={sizes}
                  onOpen={() => setOpenIndex(i)}
                  onSelect={() => setSelectedEvent(ev)}
                />
              ))}
            </div>
          ) : (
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
