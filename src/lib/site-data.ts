// Static site content: yard options, states/cities, FAQ, and the support phone.
//
// Directory LISTINGS are no longer here. They live in the DB of record and are served by
// /api/v1/directory/search (see src/lib/directory.ts and src/server/directory/). The 28 demo
// companies that used to live in this file were removed once the real import landed.
/** The sizes a customer can ask for, in one place so every form offers the same list. */
export const YARD_OPTIONS = [
  { value: "10", label: "10 yard" },
  { value: "15", label: "15 yard" },
  { value: "20", label: "20 yard" },
  { value: "30", label: "30 yard" },
  { value: "40", label: "40 yard" },
] as const;

// Header call button. `SUPPORT_PHONE_TEL` is the dialable form used by the tel: link.
export const SUPPORT_PHONE_LABEL = "(641) 666-3945";
export const SUPPORT_PHONE_TEL = "+16416663945";

/** Flip these after real data exists. Never invent reviews, prices, or extra sizes. */
export const SITE_FLAGS = {
  showReviews: false,
  showPhoneCta: true,
  addExtraSizes: false,
  showConsentBanner: false,
} as const;

export const REVIEWS: readonly { name: string; quote: string }[] = [];

export const QUICK_STEPS = [
  ["1", "Start with ZIP", "Search a ZIP or city so listings stay tied to that area."],
  ["2", "Picture your load", "Volume and material matter more than guessing a size."],
  ["3", "Make a clear plan", "Request a quote with placement, timing, and debris notes."],
] as const;

export const MATERIALS_COLUMNS = [
  {
    title: "Describe the load",
    copy: "Household junk, remodel debris, and yard waste are common. Name the material and a rough amount so a provider can recommend a container.",
  },
  {
    title: "Ask first",
    copy: "Dirt, concrete, shingles, and mixed loads often have different rules. Ask the listed provider before you fill the box.",
  },
  {
    title: "Keep hazardous out",
    copy: "Paint, solvents, batteries, tires, and other restricted items usually cannot go in a roll-off. See prohibited materials and confirm locally.",
  },
] as const;

export const REQUEST_BRIEF = [
  ["Address & placement", "Driveway, street, or lot — plus overhead wires and surface."],
  ["Material & rough amount", "What is going in, and about how much."],
  ["Preferred timing", "Flexible dates help; providers set delivery windows."],
] as const;

export const states = [
  {
    slug: "texas",
    name: "Texas",
    cities: [
      { slug: "austin", name: "Austin" },
      { slug: "dallas", name: "Dallas" },
      { slug: "round-rock", name: "Round Rock" },
    ],
  },
  {
    slug: "florida",
    name: "Florida",
    cities: [
      { slug: "tampa", name: "Tampa" },
      { slug: "clearwater", name: "Clearwater" },
      { slug: "st-petersburg", name: "St. Petersburg" },
    ],
  },
  {
    slug: "georgia",
    name: "Georgia",
    cities: [
      { slug: "atlanta", name: "Atlanta" },
      { slug: "savannah", name: "Savannah" },
      { slug: "marietta", name: "Marietta" },
    ],
  },
];

export const faqs = [
  {
    q: "Is this a dumpster rental company?",
    a: "No. Yard Relay is a request and referral service. We help you share project details with listed local providers, and any rental agreement is made directly with the provider.",
  },
  {
    q: "Does it cost anything to request a quote?",
    a: "No. Submitting a request is free, and we do not ask for payment details or require an account.",
  },
  {
    q: "Am I guaranteed to receive a quote?",
    a: "No. We review each request and may connect it with a provider, but availability and response times depend on local companies.",
  },
  {
    q: "What dumpster size should I choose?",
    a: "If you are unsure, select “Not sure.” A provider can recommend a size after learning about your project and debris.",
  },
  {
    q: "Can I request a specific company?",
    a: "Yes. Use the request button on a company profile and its name will be included with your request.",
  },
  {
    q: "What happens after I submit?",
    a: "Our team reviews the details. A listed provider may then contact you directly to discuss availability, pricing, and terms.",
  },
  {
    q: "How long is a standard rental?",
    a: "The rental period is set by the provider and can differ by area. Ask how many days are included, when delivery and pickup happen, and what an extra day costs if your project may run long.",
  },
  {
    q: "Can I put a dumpster on the street?",
    a: "Placing a container on public space can require a local permit. Check the spot with your city or the managing authority, and tell the provider where you plan to put it before anything is scheduled.",
  },
  {
    q: "What can I put in the container?",
    a: "Accepted materials vary by provider and container. Name the exact items in your request, especially anything dense, liquid, hazardous, or unusual, and ask for the provider's current list before you load.",
  },
  {
    q: "Does Yard Relay cover my city?",
    a: "City pages are planning aids, not a promise of coverage. Send your ZIP code with a request and we will match it to listed providers that serve that area, where one is available.",
  },
  {
    q: "How soon can a dumpster arrive?",
    a: "Delivery depends on the address and what the provider has open. Give a preferred day and say whether you are flexible, and the provider will confirm a real option.",
  },
  {
    q: "What if I have concrete, brick, or dirt?",
    a: "Heavy material needs specific handling, and some providers refuse dirt altogether. Describe the exact load in your request so the provider can suggest a suitable container, or tell you it cannot be taken.",
  },
  {
    q: "What should I have ready when I send a request?",
    a: "A ZIP code, the project type, a list of materials, a rough volume, where the container would sit, and your timing. If one detail is unknown, send what you have and the provider can ask for the rest.",
  },
];

export const steps = [
  ["01", "Tell us what you need", "Share your ZIP code, project, debris, and timing."],
  ["02", "We review your request", "We look for relevant listed companies serving your area."],
  [
    "03",
    "A provider may contact you",
    "Discuss size, availability, exact pricing, and rental terms directly.",
  ],
  [
    "04",
    "Choose what works",
    "If you receive a quote, you decide whether to book with that provider.",
  ],
] as const;

export function getState(slug: string) {
  return states.find((state) => state.slug === slug);
}

/** True when `query` looks like the user is typing a ZIP rather than a name. */
export function looksLikeZip(query: string): boolean {
  const t = query.trim();
  return /^\d{1,5}$/.test(t);
}

/** Browse pages for dumpster sizes. Kept here so copy is one replaceable seam. */
export const SIZE_PAGES = [
  {
    slug: "3-yard",
    yards: "3",
    band: "other",
    title: "3-yard dumpster",
    blurb: "A small cleanup when the pile is only a few bulky items. Confirm the container with the provider.",
    image: "/assets/images/dumpster-size-3.jpg?v=3",
    useCase: "Small cleanups",
    pickupLoads: 1,
    length: "Confirm",
    width: "Confirm",
    height: "Confirm",
  },
  {
    slug: "10-yard",
    yards: "10",
    band: "fit",
    title: "10-yard dumpster",
    blurb: "Garage or basement cleanouts and small remodels. About four pickup-truck loads.",
    image: "/assets/images/dumpster-residential.jpg?v=3",
    useCase: "Garage or basement cleanouts",
    pickupLoads: 4,
    length: "12 ft",
    width: "8 ft",
    height: "4 ft",
  },
  {
    slug: "12-yard",
    yards: "12",
    band: "other",
    title: "12-yard dumpster",
    blurb: "Between a 10 and a 15 when the pile is a bit more than a small cleanout. Confirm the container with the provider.",
    image: "/assets/images/dumpster-size-12.jpg?v=3",
    useCase: "Cleanouts and compact remodels",
    pickupLoads: 5,
    length: "Confirm",
    width: "Confirm",
    height: "Confirm",
  },
  {
    slug: "15-yard",
    yards: "15",
    band: "other",
    title: "15-yard dumpster",
    blurb: "Smaller renovations and mixed household debris when a 10-yard is tight.",
    image: "/assets/images/dumpster-size-15.jpg?v=3",
    useCase: "Smaller remodels and mixed household debris",
    pickupLoads: 6,
    length: "16 ft",
    width: "8 ft",
    height: "4 ft",
  },
  {
    slug: "20-yard",
    yards: "20",
    band: "fit",
    title: "20-yard dumpster",
    blurb: "Larger cleanouts, flooring, and deck tear-offs. About eight pickup-truck loads.",
    image: "/assets/images/dumpster-size-20.jpg?v=3",
    useCase: "Larger cleanouts and flooring tear-offs",
    pickupLoads: 8,
    length: "22 ft",
    width: "8 ft",
    height: "4.5 ft",
  },
  {
    slug: "30-yard",
    yards: "30",
    band: "fit",
    title: "30-yard dumpster",
    blurb: "Additions, siding, and demolition debris. About twelve pickup-truck loads.",
    image: "/assets/images/dumpster-construction.jpg?v=3",
    useCase: "Additions, siding, and demolition debris",
    pickupLoads: 12,
    length: "22 ft",
    width: "8 ft",
    height: "6 ft",
  },
  {
    slug: "40-yard",
    yards: "40",
    band: "fit",
    title: "40-yard dumpster",
    blurb: "Large construction and demolition. About sixteen pickup-truck loads.",
    image: "/assets/images/dumpster-size-40.jpg?v=3",
    useCase: "Large construction and demolition",
    pickupLoads: 16,
    length: "22 ft",
    width: "8 ft",
    height: "8 ft",
  },
  {
    slug: "10-yard-lowboy",
    yards: "10",
    band: "other",
    title: "10-yard lowboy",
    blurb: "A shorter heavy-load option for dense material such as concrete or block. Describe the material and ask the provider before you load.",
    image: "/assets/images/dumpster-size-lowboy.jpg?v=3",
    useCase: "Heavy loads: concrete, block, or dirt",
    pickupLoads: 2,
    length: "Confirm",
    width: "Confirm",
    height: "Confirm",
  },
] as const;

/** Project / debris browse pages. `quoteProject` is the quote-form value when one maps cleanly. */
export const PROJECT_PAGES = [
  {
    slug: "residential",
    title: "Residential cleanouts",
    blurb: "Household clutter, garage piles, and move-outs. Share ZIP and timing for a local quote.",
    image: "/assets/images/dumpster-residential.jpg?v=3",
    quoteProject: "cleanout",
  },
  {
    slug: "renovation",
    title: "Renovation and remodel",
    blurb: "Cabinets, drywall, flooring, and mixed remodel debris. Confirm size with the provider.",
    image: "/assets/images/dumpster-construction.jpg?v=3",
    quoteProject: "construction",
  },
  {
    slug: "roofing",
    title: "Roofing tear-off",
    blurb: "Shingles are dense. Ask the provider about weight limits before you load.",
    image: "/assets/images/dumpster-hauler.jpg?v=3",
    quoteProject: "construction",
  },
  {
    slug: "construction",
    title: "Construction debris",
    blurb: "Framing offcuts, job-site waste, and bulky renovation material.",
    image: "/assets/images/dumpster-construction.jpg?v=3",
    quoteProject: "construction",
  },
  {
    slug: "yard-waste",
    title: "Yard waste",
    blurb: "Branches, brush, and green waste. Some providers restrict dirt or mixed loads.",
    image: "/assets/images/dumpster-delivery.jpg?v=3",
    quoteProject: "yard",
  },
  {
    slug: "concrete",
    title: "Concrete and heavy material",
    blurb: "Concrete, block, and dirt often need a different container. Describe the material on the request.",
    image: "/assets/images/dumpster-hauler.jpg?v=3",
    quoteProject: "other",
  },
  {
    slug: "house-cleanout",
    title: "House cleanout",
    blurb: "Walk the space first. Note the largest pieces, the likely number of truckloads, and anything that needs separate disposal.",
    image: "/assets/images/dumpster-residential.jpg?v=3",
    quoteProject: "cleanout",
  },
  {
    slug: "dirt",
    title: "Dirt and soil",
    blurb: "Many providers do not take dirt in a dumpster. Say exactly what you have and ask before you plan around a container.",
    image: "/assets/images/dumpster-hauler.jpg?v=3",
    quoteProject: "other",
  },
] as const;

/** Container sizes worth asking about for each service, as quote-form-safe labels. */
export const SERVICE_SIZES: Record<string, readonly string[]> = {
  residential: ["3 yd", "10 yd", "15 yd", "20 yd"],
  "house-cleanout": ["10 yd", "20 yd"],
  renovation: ["10 yd", "15 yd", "20 yd", "30 yd"],
  roofing: ["10 yd", "20 yd", "40 yd"],
  construction: ["30 yd", "40 yd"],
  concrete: ["10 yd lowboy"],
  "yard-waste": ["10 yd", "15 yd", "20 yd"],
  dirt: [],
};

export function getSizePage(slug: string) {
  return SIZE_PAGES.find((s) => s.slug === slug);
}

export function getProjectPage(slug: string) {
  return PROJECT_PAGES.find((p) => p.slug === slug);
}

/** State directory entries for nav + browse pages. Slugs match `/dumpster-rental/$state`. */
const DIRECTORY_STATE_ROWS: [string, string][] = [
  ["Alabama", "AL"],
  ["Alaska", "AK"],
  ["Arizona", "AZ"],
  ["Arkansas", "AR"],
  ["California", "CA"],
  ["Colorado", "CO"],
  ["Connecticut", "CT"],
  ["Delaware", "DE"],
  ["District of Columbia", "DC"],
  ["Florida", "FL"],
  ["Georgia", "GA"],
  ["Hawaii", "HI"],
  ["Idaho", "ID"],
  ["Illinois", "IL"],
  ["Indiana", "IN"],
  ["Iowa", "IA"],
  ["Kansas", "KS"],
  ["Kentucky", "KY"],
  ["Louisiana", "LA"],
  ["Maine", "ME"],
  ["Maryland", "MD"],
  ["Massachusetts", "MA"],
  ["Michigan", "MI"],
  ["Minnesota", "MN"],
  ["Mississippi", "MS"],
  ["Missouri", "MO"],
  ["Montana", "MT"],
  ["Nebraska", "NE"],
  ["Nevada", "NV"],
  ["New Hampshire", "NH"],
  ["New Jersey", "NJ"],
  ["New Mexico", "NM"],
  ["New York", "NY"],
  ["North Carolina", "NC"],
  ["North Dakota", "ND"],
  ["Ohio", "OH"],
  ["Oklahoma", "OK"],
  ["Oregon", "OR"],
  ["Pennsylvania", "PA"],
  ["Rhode Island", "RI"],
  ["South Carolina", "SC"],
  ["South Dakota", "SD"],
  ["Tennessee", "TN"],
  ["Texas", "TX"],
  ["Utah", "UT"],
  ["Vermont", "VT"],
  ["Virginia", "VA"],
  ["Washington", "WA"],
  ["West Virginia", "WV"],
  ["Wisconsin", "WI"],
  ["Wyoming", "WY"],
];

export const DIRECTORY_STATES = DIRECTORY_STATE_ROWS.map(([name, code]) => ({
  name,
  code,
  slug: name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, ""),
}));

/** Home "Find your area" cards. Same eight states and order as the reference layout.
 *  City links are only slugs already confirmed to return a city page. */
export const FEATURED_STATES = [
  {
    code: "CA",
    slug: "california",
    name: "California",
    cities: [{ slug: "los-angeles", name: "Los Angeles" }],
  },
  {
    code: "FL",
    slug: "florida",
    name: "Florida",
    cities: [{ slug: "tampa", name: "Tampa" }],
  },
  {
    code: "GA",
    slug: "georgia",
    name: "Georgia",
    cities: [
      { slug: "atlanta", name: "Atlanta" },
      { slug: "savannah", name: "Savannah" },
    ],
  },
  {
    code: "IL",
    slug: "illinois",
    name: "Illinois",
    cities: [{ slug: "chicago", name: "Chicago" }],
  },
  { code: "MA", slug: "massachusetts", name: "Massachusetts", cities: [] },
  { code: "NC", slug: "north-carolina", name: "North Carolina", cities: [] },
  { code: "OH", slug: "ohio", name: "Ohio", cities: [] },
  {
    code: "TX",
    slug: "texas",
    name: "Texas",
    cities: [
      { slug: "dallas", name: "Dallas" },
      { slug: "houston", name: "Houston" },
      { slug: "austin", name: "Austin" },
    ],
  },
] as const;

/** Footer only. Ten largest US cities by 2024 Census population, largest first. */
export const MAJOR_CITIES = [
  { href: "/dumpster-rental/new-york/new-york", label: "New York, New York" },
  { href: "/dumpster-rental/california/los-angeles", label: "Los Angeles, California" },
  { href: "/dumpster-rental/illinois/chicago", label: "Chicago, Illinois" },
  { href: "/dumpster-rental/texas/houston", label: "Houston, Texas" },
  { href: "/dumpster-rental/arizona/phoenix", label: "Phoenix, Arizona" },
  { href: "/dumpster-rental/pennsylvania/philadelphia", label: "Philadelphia, Pennsylvania" },
  { href: "/dumpster-rental/texas/san-antonio", label: "San Antonio, Texas" },
  { href: "/dumpster-rental/california/san-diego", label: "San Diego, California" },
  { href: "/dumpster-rental/texas/dallas", label: "Dallas, Texas" },
  { href: "/dumpster-rental/florida/jacksonville", label: "Jacksonville, Florida" },
] as const;

export type GuidePage = {
  slug: string;
  href: string;
  navTitle: string;
  title: string;
  blurb: string;
  takeaways: readonly string[];
  sections: readonly { heading: string; body: string }[];
  /** Hero photo (one of our own roll-off photos) and its alt text. */
  image: string;
  imageAlt: string;
  /** Grouped bullet lists shown after the sections, like the reference's "lanes". */
  lists?: readonly { title: string; items: readonly string[]; tone?: "ok" | "ask" | "no" }[];
  /** `faqs` entries to show at the bottom, by question text prefix. */
  faqKeys?: readonly string[];
};

export const GUIDE_PAGES: readonly GuidePage[] = [
  {
    slug: "materials",
    href: "/guides/materials",
    navTitle: "Materials",
    title: "What can go in a dumpster",
    blurb: "Typical household and job-site debris, plus what to describe on your request.",
    image: "/assets/images/dumpster-residential.jpg?v=3",
    imageAlt: "Roll-off dumpster beside a house with cleanout debris",
    faqKeys: ["What can I put", "What if I have concrete"],
    lists: [
      {
        title: "Common debris to describe",
        tone: "ok",
        items: [
          "Furniture and household items",
          "Wood and lumber",
          "Flooring, drywall, and cabinets",
          "Roofing shingles",
          "Branches and brush",
          "Mixed renovation debris",
        ],
      },
      {
        title: "Ask before loading",
        tone: "ask",
        items: [
          "Concrete, block, and brick",
          "Dirt, soil, and sod",
          "Tile and other dense material",
          "Mattresses",
          "Appliances",
          "Tires, electronics, and railroad ties",
        ],
      },
      {
        title: "Keep these out",
        tone: "no",
        items: [
          "Asbestos",
          "Chemical and medical waste",
          "Paint, fuels, oils, and other liquids",
          "Batteries and propane tanks",
          "Fluorescent tubes",
        ],
      },
    ],
    takeaways: [
      "Name the material and a rough amount on the quote request.",
      "Mixed loads and heavy material often need a different container.",
      "Rules vary by provider and city — confirm before you load.",
    ],
    sections: [
      {
        heading: "Common accepted debris",
        body: "Many listed providers accept household junk, furniture, wood, drywall, and general remodel debris. That is a starting point, not a promise. The company that delivers the container sets the accepted list for that load.",
      },
      {
        heading: "What to write on the request",
        body: "A short list beats a vague “misc junk.” Example: “kitchen cabinets, old flooring, and boxed household items from a 2-bedroom cleanout.” The more specific you are, the easier it is for a provider to recommend a size.",
      },
      {
        heading: "Know the load before it goes in",
        body: "There is no one material list that fits every container and every city. Describe the load in plain words, and flag anything hazardous, liquid, very dense, or unusual before a delivery is scheduled. Keep hazardous items out of the box unless the provider tells you in writing that a specific item is accepted.",
      },
      {
        heading: "Separate what you are unsure about",
        body: "If you cannot tell whether an item is allowed, set it aside and ask. It is simpler to hold back a few things than to pay a fee, or have a load refused, because one item should not have been inside.",
      },
    ],
  },
  {
    slug: "weight",
    href: "/guides/weight",
    navTitle: "Weight",
    title: "Weight limits and heavy loads",
    blurb: "Volume is not the same as weight. Dense debris can fill a small box and still exceed a limit.",
    image: "/assets/images/dumpster-hauler.jpg?v=3",
    imageAlt: "Roll-off truck handling a container loaded with heavy debris",
    faqKeys: ["What if I have concrete"],
    lists: [
      {
        title: "Projects where weight comes first",
        tone: "ask",
        items: [
          "Roofing: shingles and tear-off feel light in a pile but add up fast. Ask about 10, 20, and 40 yard sizes.",
          "Concrete: concrete and masonry reach a weight limit quickly. Ask about a 10 yard lowboy.",
          "Renovation: cabinets, flooring, drywall, and fixtures mix bulky and heavy debris. Ask about 10 to 30 yard sizes.",
          "Construction: the debris changes from framing to finishing. Ask about 30 and 40 yard sizes.",
        ],
      },
    ],
    takeaways: [
      "Shingles, dirt, concrete, and brick are dense.",
      "Overweight fees, if any, are set by the provider — we do not publish prices.",
      "Ask about tons included before you book.",
    ],
    sections: [
      {
        heading: "Volume versus weight",
        body: "A 20-yard container describes space, not how heavy the contents may be. Roofing shingles or concrete can hit a weight cap long before the box looks full.",
      },
      {
        heading: "What we cannot tell you",
        body: "Included tonnage, overweight fees, and local landfill rules are not listed on Yard Relay. Confirm those numbers with the provider who quotes you.",
      },
      {
        heading: "Heavy-load note",
        body: "Dense material such as clean concrete or block can need a dedicated low-sided container with its own rules, and many providers refuse dirt altogether. Name the exact material when you send the request so the provider can say what is possible.",
      },
    ],
  },
  {
    slug: "permits",
    href: "/guides/permits",
    navTitle: "Permits",
    title: "Street placement and permits",
    blurb: "A driveway drop is different from a street drop. Permit rules vary by city.",
    image: "/assets/images/dumpster-construction.jpg?v=3",
    imageAlt: "Roll-off container placed beside a work site",
    faqKeys: ["Can I put a dumpster on the street", "How long is a standard"],
    lists: [
      {
        title: "Questions to settle before delivery",
        tone: "ask",
        items: [
          "Will the box sit on your own property or on the street?",
          "Does your city, county, or HOA require a permit for that spot?",
          "Who applies for the permit, and how long does it take?",
          "Are there overhead wires, low branches, or a steep slope at the drop point?",
          "Is the surface strong enough to take a loaded truck and container?",
        ],
      },
    ],
    takeaways: [
      "Ask whether the box will sit on private property or the street.",
      "Cities set their own permit rules — we do not invent municipal codes.",
      "Mention overhead wires, slopes, and HOA rules on the request.",
    ],
    sections: [
      {
        heading: "Where the truck can place the box",
        body: "Providers need a clear path, enough overhead room, and a surface that can take the weight. If the only option is the street, ask the listed company whether a permit is required at your address.",
      },
      {
        heading: "No invented local rules",
        body: "Yard Relay does not publish city-by-city permit codes. Confirm placement and any permit with the provider and, if needed, your city.",
      },
      {
        heading: "Describe the exact spot",
        body: "A driveway and a public street are two different placement questions. City rules can apply when a container takes up a street, a sidewalk, or other public space. Say exactly where you want it, then check the current requirement with the local authority before the delivery date.",
      },
    ],
  },
  {
    slug: "capacity",
    href: "/guides/capacity",
    navTitle: "Capacity",
    title: "How to picture dumpster capacity",
    blurb: "Pickup-truck analogies help, but the provider still confirms the container.",
    image: "/assets/images/dumpster-delivery.jpg?v=3",
    imageAlt: "White roll-off truck with a container ready for delivery",
    faqKeys: ["What dumpster size", "How long is a standard"],
    takeaways: [
      "Pickup-load counts are planning analogies, not a guarantee.",
      "Bulky items waste space even when they are light.",
      "Compare sizes, then request a quote for the size you think you need.",
    ],
    sections: [
      {
        heading: "A planning picture, not a spec sheet",
        body: "We describe sizes with typical uses and pickup-truck analogies so you can start a request. Actual interior dimensions and load height vary by fleet. Confirm the container with the provider.",
      },
      {
        heading: "When to size up",
        body: "If you are between two sizes, describe the pile on the request and choose “Not sure.” Overfilling or stacking above the rim is usually not allowed.",
      },
      {
        heading: "Which size fits the job?",
        body: "Estimate the pile, name the heaviest material, and check how much space you have for placement. Those three details help more than counting rooms. The bars below compare nominal cubic yards, not interior dimensions.",
      },
    ],
  },
  {
    slug: "how-pricing-works",
    href: "/dumpster-rental-prices",
    navTitle: "How pricing works",
    title: "How dumpster pricing usually works",
    blurb: "We do not publish rental prices. Here is what a provider typically quotes.",
    image: "/assets/images/dumpster-residential.jpg?v=3",
    imageAlt: "Roll-off dumpster at a home project",
    faqKeys: ["Does it cost anything", "How long is a standard", "How soon"],
    lists: [
      {
        title: "Six details that move a quote",
        tone: "ask",
        items: [
          "Where the container goes: the delivery address and distance from the yard.",
          "Which container fits: the size and type that suits the load.",
          "What goes inside: general debris, or heavy material with its own rules.",
          "How heavy the load is: included weight and what happens above it.",
          "How long you need it: rental days included and the cost of an extra day.",
          "Where the truck can work: access, overhead room, and the drop surface.",
        ],
      },
      {
        title: "Ask what the number covers",
        tone: "ok",
        items: [
          "Delivery and pickup",
          "Rental days included",
          "Weight included, and the overage terms",
          "Disposal charges and any environmental fee",
          "Permits, if one is needed at your address",
        ],
      },
      {
        title: "Questions to bring to the provider",
        tone: "ok",
        items: [
          "Which size do you suggest for this load?",
          "How many days are included, and what is an extra day?",
          "How much weight is included?",
          "Is anything I plan to load not accepted?",
          "What is the total, written out, with every charge?",
        ],
      },
    ],
    takeaways: [
      "Yard Relay is a request service — we do not list dollar prices.",
      "Quotes usually cover a size, rental days, and a weight allowance.",
      "Delivery distance, permits, and heavy material can change the number.",
    ],
    sections: [
      {
        heading: "Why this site has no price list",
        body: "Local companies set their own rates. Publishing a national price would be invented. Request a quote and discuss the number directly with the provider.",
      },
      {
        heading: "What a quote often includes",
        body: "Ask what size they recommend, how many rental days are included, what weight is included, and what happens if the load is heavier or stays longer. Fees for permits or extra trips, if any, belong in that conversation.",
      },
      {
        heading: "Why a bigger box does not always cost more",
        body: "Price follows more than size. Distance, material, weight, and rental days all matter, so a larger container is not automatically the more expensive option and a small one is not always the cheapest. Compare written quotes that list the same things.",
      },
      {
        heading: "A short rental or a long one",
        body: "A shorter rental can lower the price, but only if the job actually finishes in time. Ask how an extra day is charged before you decide, and plan loading so the box is ready for pickup on schedule.",
      },
    ],
  },
  {
    slug: "prohibited-materials",
    href: "/prohibited-materials",
    navTitle: "Prohibited materials",
    title: "Items that usually cannot go in a dumpster",
    blurb: "Hazardous and restricted items are commonly refused. Confirm the list with your provider.",
    image: "/assets/images/dumpster-hauler.jpg?v=3",
    imageAlt: "Roll-off truck handling a loaded container",
    takeaways: [
      "Paint, solvents, batteries, tires, and appliances are often restricted.",
      "The listed provider’s list wins over this overview.",
      "When in doubt, ask before you load.",
    ],
    sections: [
      {
        heading: "Commonly restricted items",
        body: "Many haulers refuse wet paint, solvents, oils, batteries, tires, propane tanks, medical waste, and some electronics. Refrigerators and other appliances may need special handling.",
      },
      {
        heading: "This is not a legal list",
        body: "Landfill and transport rules change. Treat this page as a planning reminder, then confirm the accepted and prohibited list with the company that delivers the container.",
      },
    ],
  },
];

export function getGuidePage(slug: string) {
  return GUIDE_PAGES.find((page) => page.slug === slug);
}

export function getGuideByHref(href: string) {
  return GUIDE_PAGES.find((page) => page.href === href);
}

/**
 * Approximate OSM embed bboxes [west, south, east, north] per state code.
 * postal_codes has no coordinates, so this is the map we can ship without a paid geocoder.
 */
export const STATE_BBOX: Record<string, [number, number, number, number]> = {
  AL: [-88.5, 30.1, -84.9, 35.0],
  // Stay east of the antimeridian. OSM’s embed draws a blank pane when minLng is ~-179 (BUG-095).
  AK: [-168.0, 54.0, -130.0, 71.4],
  AZ: [-114.8, 31.3, -109.0, 37.0],
  AR: [-94.6, 33.0, -89.6, 36.5],
  CA: [-124.5, 32.5, -114.1, 42.0],
  CO: [-109.1, 36.9, -102.0, 41.0],
  CT: [-73.7, 40.9, -71.8, 42.1],
  DE: [-75.8, 38.4, -75.0, 39.8],
  DC: [-77.12, 38.79, -76.91, 38.99],
  FL: [-87.6, 24.5, -80.0, 31.0],
  GA: [-85.6, 30.3, -80.8, 35.0],
  HI: [-160.3, 18.9, -154.8, 22.3],
  ID: [-117.2, 41.9, -111.0, 49.0],
  IL: [-91.5, 36.9, -87.5, 42.5],
  IN: [-88.1, 37.8, -84.8, 41.8],
  IA: [-96.6, 40.4, -90.1, 43.5],
  KS: [-102.1, 36.9, -94.6, 40.0],
  KY: [-89.6, 36.5, -81.9, 39.1],
  LA: [-94.0, 28.9, -88.8, 33.0],
  ME: [-71.1, 43.0, -66.9, 47.5],
  MD: [-79.5, 37.9, -75.0, 39.7],
  MA: [-73.5, 41.2, -69.9, 42.9],
  MI: [-90.4, 41.7, -82.4, 48.3],
  MN: [-97.2, 43.5, -89.5, 49.4],
  MS: [-91.7, 30.1, -88.1, 35.0],
  MO: [-95.8, 36.0, -89.1, 40.6],
  MT: [-116.1, 44.4, -104.0, 49.0],
  NE: [-104.1, 40.0, -95.3, 43.0],
  NV: [-120.0, 35.0, -114.0, 42.0],
  NH: [-72.6, 42.7, -70.6, 45.3],
  NJ: [-75.6, 38.9, -73.9, 41.4],
  NM: [-109.1, 31.3, -103.0, 37.0],
  NY: [-79.8, 40.5, -71.8, 45.0],
  NC: [-84.3, 33.8, -75.5, 36.6],
  ND: [-104.1, 45.9, -96.6, 49.0],
  OH: [-84.8, 38.4, -80.5, 42.0],
  OK: [-103.0, 33.6, -94.4, 37.0],
  OR: [-124.6, 41.9, -116.5, 46.3],
  PA: [-80.5, 39.7, -74.7, 42.3],
  RI: [-71.9, 41.1, -71.1, 42.0],
  SC: [-83.4, 32.0, -78.5, 35.2],
  SD: [-104.1, 42.5, -96.4, 45.9],
  TN: [-90.3, 34.9, -81.6, 36.7],
  TX: [-106.6, 25.8, -93.5, 36.5],
  UT: [-114.1, 37.0, -109.0, 42.0],
  VT: [-73.4, 42.7, -71.5, 45.0],
  VA: [-83.7, 36.5, -75.2, 39.5],
  WA: [-124.8, 45.5, -116.9, 49.0],
  WV: [-82.6, 37.2, -77.7, 40.6],
  WI: [-92.9, 42.5, -86.8, 47.1],
  WY: [-111.1, 41.0, -104.1, 45.0],
};

