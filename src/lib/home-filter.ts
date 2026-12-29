import "server-only";

import type { Locale } from "@/i18n/locale";
import { pagePlacements } from "@/lib/placements";
import type { PlaceOption } from "@/lib/records";

const SITE_ID = /^[A-Za-z0-9_-]{1,36}$/;

/** Warehouse first, then sites in the reader's alphabetical order. */
export function sortHomePlaces(places: PlaceOption[], locale: Locale): PlaceOption[] {
  const collator = new Intl.Collator(locale === "lt" ? "lt" : "en", {
    sensitivity: "base",
    numeric: true,
  });
  const warehouse = places.filter((place) => place.kind === "warehouse");
  const sites = places
    .filter((place) => place.kind !== "warehouse")
    .sort((left, right) => collator.compare(left.name, right.name));
  return [...warehouse, ...sites];
}

/** A site id from the home URL, only when that place is still active. */
export function chosenHomeSite(value: string, places: PlaceOption[]): string | null {
  const site = value.trim();
  if (!SITE_ID.test(site)) return null;
  return places.some((place) => place.id === site) ? site : null;
}

/** Equipment and employees currently at one site. Search stays inside that site. */
export async function loadHomeSite(
  siteId: string,
  search: string,
  pages: { equipment: number; employees: number },
) {
  const filters = { place: siteId, search, archived: false };
  const [equipment, employees] = await Promise.all([
    pagePlacements("equipment", filters, pages.equipment),
    pagePlacements("employee", filters, pages.employees),
  ]);
  return { equipment, employees };
}
