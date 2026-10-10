// Glyphs traced from the referenced site (neighborstrailer.com header + search bar),
// so size and shape match without adding a Font Awesome dependency.
//
// Paths are Font Awesome Free solid (location-dot, user). viewBoxes are the originals;
// CSS width/height below are the live measurements from that header/search at 1440px.

export function LocationDotIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 384 512"
      aria-hidden="true"
      className={className}
      // Reference search bar: 27.5 x 22.
      style={{ width: 27.5, height: 22 }}
    >
      <path
        fill="currentColor"
        d="M215.7 499.2C267 435 384 279.4 384 192C384 86 298 0 192 0S0 86 0 192c0 87.4 117 243 168.3 307.2c12.3 15.3 35.1 15.3 47.4 0zM192 128a64 64 0 1 1 0 128 64 64 0 1 1 0-128z"
      />
    </svg>
  );
}

/** Original roll-off silhouette with the yard count — not a copied third-party asset. */
export function YardSizeIcon({ yards, className }: { yards: string; className?: string }) {
  return (
    <svg viewBox="0 0 96 72" aria-hidden="true" className={className} width={96} height={72}>
      <rect x="8" y="22" width="80" height="34" rx="3" fill="currentColor" opacity="0.92" />
      <rect x="14" y="16" width="12" height="8" rx="1" fill="currentColor" />
      <rect x="70" y="16" width="12" height="8" rx="1" fill="currentColor" />
      <circle cx="26" cy="58" r="6" fill="currentColor" />
      <circle cx="70" cy="58" r="6" fill="currentColor" />
      <text
        x="48"
        y="44"
        textAnchor="middle"
        fill="white"
        fontSize="16"
        fontWeight="700"
        fontFamily="Oswald, sans-serif"
      >
        {yards}
      </text>
    </svg>
  );
}

export function ServiceGlyph({ slug, className }: { slug: string; className?: string }) {
  const common = {
    viewBox: "0 0 48 48",
    "aria-hidden": true as const,
    className,
    width: 24,
    height: 24,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (slug === "residential") {
    return (
      <svg {...common}>
        <path d="M8 22 L24 10 L40 22 V40 H8 Z" />
        <path d="M20 40 V28 H28 V40" />
      </svg>
    );
  }
  if (slug === "roofing") {
    return (
      <svg {...common}>
        <path d="M6 24 L24 8 L42 24" />
        <path d="M12 24 V40 H36 V24" />
        <path d="M18 16 L30 16" />
      </svg>
    );
  }
  if (slug === "yard-waste") {
    return (
      <svg {...common}>
        <path d="M24 40 V16" />
        <path d="M24 22 C14 10 10 22 18 28" />
        <path d="M24 18 C34 8 40 20 30 28" />
      </svg>
    );
  }
  if (slug === "concrete") {
    return (
      <svg {...common}>
        <rect x="10" y="26" width="28" height="12" />
        <path d="M10 26 L18 16 H30 L38 26" />
      </svg>
    );
  }
  if (slug === "construction") {
    return (
      <svg {...common}>
        <path d="M12 40 V22 L24 12 L36 22 V40" />
        <path d="M20 40 V30 H28 V40" />
        <path d="M8 40 H40" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M10 36 V18 H20 V12 H28 V18 H38 V36 Z" />
      <path d="M16 36 V28 H22 V36" />
      <path d="M28 24 H34" />
    </svg>
  );
}

export function UserIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 448 512"
      aria-hidden="true"
      className={className}
      // Reference header fa-user: 18.75 x 15.
      style={{ width: 18.75, height: 15 }}
    >
      <path
        fill="currentColor"
        d="M224 256A128 128 0 1 0 224 0a128 128 0 1 0 0 256zm-45.7 48C79.8 304 0 383.8 0 482.3C0 498.7 13.3 512 29.7 512H418.3c16.4 0 29.7-13.3 29.7-29.7C448 383.8 368.2 304 269.7 304H178.3z"
      />
    </svg>
  );
}
