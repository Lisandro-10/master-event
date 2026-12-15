"use client";

import React, { useEffect, useState } from "react";
import type { EventGallery, EventSummary } from "@/sanity/types";
import { sanityImageSrc } from "@/sanity/image";
import { EventGalleryModal, type GalleryMedia } from "@/components/modals/EventGalleryModal";

// Pide la galería del evento seleccionado y la muestra en el modal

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
