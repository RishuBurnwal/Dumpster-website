// Location result URLs. The owner asked for the rentyourdumpster *shape* with full state names:
//   /dumpster-rental/california/
//   /dumpster-rental/california/los-angeles/
//   /dumpster-rental/california/los-angeles/?zipcode=91402
// The live reference uses two-letter codes (`/ca/`); we still accept those and send them to the
// full slug so older / shared CA-style links do not 404.

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function asZipcode(value: unknown): string {
  if (value === null || value === undefined) return "";
  const digits = String(value).replace(/\D/g, "");
  return digits.length === 5 ? digits : "";
}

export type PlaceHref = {
  state: string;
  city?: string;
  zipcode?: string;
};

export function hrefPartsForPlace(place: {
  kind: "city" | "state" | "zip";
  city: string;
  stateName: string;
  stateSlug?: string;
  zip: string;
}): PlaceHref {
  const state = place.stateSlug || slugify(place.stateName);
  if (place.kind === "state") return { state };
  const city = slugify(place.city);
  if (place.kind === "zip" && place.zip) return { state, city, zipcode: place.zip };
  return { state, city };
}

export type FilterChip = { label: string; value: string; href?: string };

export function filterChips(input: {
  stateName: string;
  stateSlug: string;
  cityName?: string;
  citySlug?: string;
  zipcode?: string;
}): FilterChip[] {
  const chips: FilterChip[] = [
    { label: "State", value: input.stateName, href: `/dumpster-rental/${input.stateSlug}` },
  ];
  if (input.cityName && input.citySlug) {
    chips.push({
      label: "City",
      value: input.cityName,
      href: `/dumpster-rental/${input.stateSlug}/${input.citySlug}`,
    });
  }
  if (input.zipcode) chips.push({ label: "ZIP", value: input.zipcode });
  return chips;
}
