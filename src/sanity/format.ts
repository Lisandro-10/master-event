// Formato de datos de Sanity para la UI. Sin "server-only": lo usan componentes cliente.

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/**
 * "2025-03-14" → "Marzo 2025". Sin `Date` ni `Intl`, para que el servidor y el navegador
 * den exactamente el mismo texto (si no, se rompe la hidratación). Devuelve `null` si la
 * fecha no tiene el formato YYYY-MM-DD.
 */
export function formatEventMonth(date: string | null | undefined): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const month = MESES[Number(date.slice(5, 7)) - 1];
  return month ? `${month} ${date.slice(0, 4)}` : null;
}
