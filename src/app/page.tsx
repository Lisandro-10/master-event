import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { HeroSection } from "@/components/sections/HeroSection";
import { CombosSection } from "@/components/sections/CombosSection";
import { AboutSection } from "@/components/sections/AboutSection";
import { EventsSection } from "@/components/sections/EventsSection";
import { ContactSection } from "@/components/sections/ContactSection";
import { getEventsPage } from "@/sanity/fetch";

const HOME_EVENTS = 6;

export default async function Home() {
  const { items, total } = await getEventsPage(1, HOME_EVENTS);

  return (
    <>
      <Navbar />
      <main>
        <HeroSection />
        <AboutSection />
        <CombosSection />
        <EventsSection events={items} showViewAll={total > HOME_EVENTS} />
        <ContactSection />
      </main>
      <Footer />
    </>
  );
}
