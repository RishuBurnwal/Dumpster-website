export function PlaceMap({
  query,
  zoom = 11,
}: {
  /** Place Google should frame: a ZIP, "City, ST", or a state name. */
  query: string;
  zoom?: number;
}) {
  const src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${zoom}&hl=en&output=embed`;
  return (
    <figure className="h-fit w-full overflow-hidden rounded-xl border bg-card card-shadow">
      <iframe
        title={`Map of ${query}`}
        src={src}
        className="block h-64 w-full min-w-0 max-w-full sm:h-80"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
      <figcaption className="border-t px-4 py-3 text-sm text-muted-foreground">
        Map of {query}. Placement and service still need a local provider quote.
      </figcaption>
    </figure>
  );
}
