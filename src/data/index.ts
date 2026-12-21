import type { Combo } from "@/data/types";
import { getCDNUrl } from "@/app/api/lib/cdn";

// Re-export types for convenience
export type { Combo, ComboEquipment, ComboSpec } from "@/data/types";

// ─── Combos ──────────────────────────────────────────────────────────────────
//
// Images are fetched from S3/CDN bucket.
// Fallback: `imagePlaceholder` (CSS gradient) when image fails to load.

export const combos: Combo[] = [
  {
    id: "setup-pioneer",
    title: "Setup Pioneer",
    description:
      "El estándar de oro de la industria. Sonido de alta fidelidad sin compromisos para los escenarios más grandes del mundo.",
    imagePlaceholder: "from-secondary to-dark-deeper",
    image: getCDNUrl("combos/setup-pioneer.webp"),
    equipment: [
      {
        name: "1x MIXER V10 LF",
        description:
          "Mezcladora profesional de 6 canales con EQ de 4 bandas, convertidores A/D-D/A de 32 bits y 96kHz de muestreo.",
      },
      {
        name: "2x CDJ-3000",
        description:
          "Multireproductor profesional con pantalla táctil HD de 9\", MPU avanzada, Key Sync/Shift y Pro DJ Link Gigabit.",
      },
      {
        name: "1 RMX 1000",
        description:
          "Estación de efectos profesional para DJ con procesamiento DSP de alta resolución, integración plug-in VST/AU y total compatibilidad con mixers y CDJ mediante conexión MIDI y USB.",
      },
    ],
    specs: [
      { label: "Audio Resolution", value: "32-bit A/D & D/A", sub: "Mixer & Players" },
      { label: "Sampling Rate", value: "96 kHz", sub: "Mixer Processing" },
      { label: "Player Output Quality", value: "115 dB S/N", sub: "CDJ-3000" },
      { label: "Effect Processing", value: "24-bit/48 kHz", sub: "RMX-1000 FX Unit" },
      { label: "Channels / Control", value: "6-Ch", sub: "Mixer" },
      { label: "Display", value: "9″ HD Touch", sub: "CDJ-3000" },
    ],
  },
  {
    id: "sonido-pro",
    title: "Sonido PRO de alta fidelidad",
    description:
      "Potencia y claridad inigualable con Wharfedale Pro. Cobertura acústica perfecta para cualquier aforo de 100 a 200 personas.",
    imagePlaceholder: "from-dark-deeper to-secondary/50",
    image: getCDNUrl("combos/sonido.webp"),
    equipment: [
      {
        name: "2x TOURUS-AX15-MBT",
        description:
          "Altavoces bi-amplificados activos 15\" de 2 vías, 900W pico, diseño fanless y conectividad Bluetooth/TWS.",
      },
      {
        name: "2x T-Sub-AX15B",
        description:
          "Subwoofer activo 15\", 1400W pico, gabinete de contrachapado de abedul 15mm con pintura Tough-Tone y Clase D.",
      },
      {
        name: "1x JBL MAX 10 127 dB SPL",
        description:
          "Monitor activo de 10\" y 2 vías para cabina de DJ, 250W continuos, 127 dB SPL pico, cobertura 110°×60° y conectividad Bluetooth.",
      },
    ],
    specs: [
      { label: "Main Speakers", value: "900W", sub: "Peak each" },
      { label: "Subwoofers", value: "2x 1400W", sub: "Peak each" },
      { label: "Booth Monitor", value: "250W", sub: "JBL MAX 10" },
      { label: "Total Power", value: "4600W", sub: "Peak, mains + subs" },
      { label: "Max SPL", value: "132dB", sub: "Sub" },
      { label: "Freq Range", value: "45Hz", sub: "to 20kHz" },
    ],
  },
  {
    id: "pantalla-led",
    title: "PANTALLA LED 6M2",
    description:
      "Pantalla LED de alta definición de 6 m² con pixel pitch 3.91 mm, elevadas tasas de refresco para imágenes fluidas, diseño modular y resistencia IP65 para usos en interiores y exteriores.",
    imagePlaceholder: "from-primary/10 to-dark-deeper",
    image: getCDNUrl("combos/alphatheta.webp"),
    equipment: [
      {
        name: "Pantalla LED 6m²",
        description:
          "Display LED modular de 6 metros cuadrados con pixel pitch 3.91 mm, paneles SMD de alta densidad, protección IP65 para exteriores, alto brillo y compatibilidad con diversas fuentes de video.",
      },
    ],
    specs: [
      { label: "Pixel Pitch", value: "3.91 mm", sub: "Density ~65 536 px/m²" },
      { label: "Refresh Rate", value: "≥3 840 Hz", sub: "Flicker-free display" },
      { label: "Brightness", value: "≥5 000 nits", sub: "Outdoor ready" },
      { label: "Viewing Angle", value: "140°/140°", sub: "H/V" },
      { label: "Ingress Protection", value: "IP65", sub: "Front/Outdoor" },
      { label: "Lifetime", value: "≥100 000 h", sub: "LED lifespan" },
    ],
  }
];

// Los eventos viven en Sanity: ver src/sanity/ y el Studio en studio/.
