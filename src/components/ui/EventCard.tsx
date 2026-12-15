"use client";

import React, { useState } from "react";
import Image from "next/image";
import type { EventSummary } from "@/sanity/types";
import { blurProps, hotspotStyle, sanityImageSrc } from "@/sanity/image";
import { sanityImageLoader } from "@/sanity/imageLoader";

// Fondos de respaldo cuando la portada no carga (se elige uno fijo por evento)
const PLACEHOLDERS = [
  "from-primary/20 via-dark to-secondary",
  "from-secondary via-dark-deeper to-primary/10",
  "from-dark-deeper to-dark",
  "from-dark-deeper to-secondary/50",
];

export function placeholderFor(event: EventSummary): string {
  let hash = 0;
  for (const ch of event._id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PLACEHOLDERS[hash % PLACEHOLDERS.length];
}

interface EventCardProps {
  event: EventSummary;
  className?: string;
  style?: React.CSSProperties;
  titleSize?: "sm" | "lg" | "xl";
  /** Valor de `sizes` de next/image según el ancho que ocupa la tarjeta */
  sizes?: string;
  onClick?: () => void;
}

/**
 * Tarjeta de evento de /eventos. Es un `<button>`, así que adentro solo va contenido de tipo
 * phrasing (`<span>`, `<img>`): Enter y Espacio disparan `click` sin handlers extra.
 */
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
    <button
      type="button"
      className={`relative block w-full p-0 text-left rounded-2xl overflow-hidden border border-light/10 group cursor-pointer outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:[outline-offset:-4px] ${
        !showImage ? `bg-gradient-to-br ${placeholderFor(event)}` : ""
      } ${className}`}
      style={style}
      onClick={onClick}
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
      <span
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(37,244,209,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(37,244,209,0.5) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      />
      <span className="absolute inset-0 bg-gradient-to-t from-dark-deeper/85 via-dark-deeper/20 to-transparent group-hover:from-dark-deeper/90 transition-all duration-300" />

      {/* Expand icon */}
      <span className="absolute top-3 right-3 w-7 h-7 rounded-full bg-black/40 backdrop-blur border border-light/10 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path
            d="M7.5 1.5H10.5V4.5M10.5 1.5L6.5 5.5M4.5 10.5H1.5V7.5M1.5 10.5L5.5 6.5"
            stroke="#25F4D1"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>

      <span className="absolute bottom-4 left-4 right-4 flex flex-col gap-1.5 z-10">
        <span className={`block text-light font-bold leading-tight ${titleClasses[titleSize]}`}>
          {event.title}
        </span>
        {event.location && (
          <span className="text-light/50 text-xs tracking-wide">{event.location}</span>
        )}
      </span>
    </button>
  );
};
