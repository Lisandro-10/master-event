"use client";

import React, { useState } from "react";
import type { EventSummary } from "@/sanity/types";
import { EventCard } from "@/components/ui/EventCard";
import { EventGalleryManager } from "@/components/modals/EventGalleryManager";

/** Grilla uniforme para /eventos (la home usa los paneles de EventsSection). */
export const EventsGrid: React.FC<{ events: EventSummary[] }> = ({ events }) => {
  const [selectedEvent, setSelectedEvent] = useState<EventSummary | null>(null);

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {events.map((ev) => (
          <EventCard
            key={ev._id}
            event={ev}
            className="h-64"
            titleSize="lg"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            onClick={() => setSelectedEvent(ev)}
          />
        ))}
      </div>
      <EventGalleryManager event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </>
  );
};
