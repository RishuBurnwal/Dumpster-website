import type { Listing } from "@/lib/directory";

/**
 * Two businesses pinned above a non-empty result list.
 * Names, sites, and sizes are the public homepage facts:
 * Local Dumpster 411 (1-855-386-7411, 10/20/30/40) and
 * Rent Your Dumpster ((888) 463-8575, roll-off sizes).
 * The card address is the visitor's search, not these companies' offices.
 */
export const PINNED_LISTINGS: { listing: Listing; website: string }[] = [
  {
    website: "https://www.localdumpster411.com/",
    listing: {
      id: -1,
      name: "Local Dumpster 411",
      slug: "local-dumpster-411",
      website: "https://www.localdumpster411.com/",
      zip: null,
      city: null,
      stateCode: null,
      stateName: null,
      country: "United States",
      yards: [10, 20, 30, 40],
    },
  },
  {
    website: "https://rentyourdumpster.com/",
    listing: {
      id: -2,
      name: "Rent Your Dumpster",
      slug: "rent-your-dumpster",
      website: "https://rentyourdumpster.com/",
      zip: null,
      city: null,
      stateCode: null,
      stateName: null,
      country: "United States",
      yards: [10, 15, 20, 30, 40],
    },
  },
];

export function pinnedListingBySlug(slug: string): Listing | null {
  return PINNED_LISTINGS.find((item) => item.listing.slug === slug)?.listing ?? null;
}
