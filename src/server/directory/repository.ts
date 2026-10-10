// Company search queries against the DB of record (server-only).
//
// Replaces the hardcoded demo array that used to live in src/lib/site-data.ts. Every field the user
// can type is matched with a LIKE '%term%' across name, city, state and ZIP, so a bare "8" finds
// every listing whose ZIP or address contains an 8 -- the owner's explicit requirement.
import type { PoolLike } from "../identity/service";
import { slugify } from "@/lib/place-path";

/** State codes and names, mirroring the `state_names` table (migration 004). */
export const US_STATES: { code: string; name: string }[] = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
];

export type ListingRow = {
  id: number;
  name: string;
  slug: string;
  website: string | null;
  business_zip: string | null;
  city: string | null;
  state_code: string | null;
  state_name: string | null;
  sizes: string | null;
};

/**
 * What the user's query looked like, which decides which location fields a card shows:
 *   zip   -> "40202, Louisville, KY, United States"
 *   city  -> "Louisville, KY, United States"          (no ZIP)
 *   state -> "Kentucky, United States"                (full name, no abbreviation)
 *   other -> the listing's own ZIP location, as for `zip`
 */
export type QueryKind = "zip" | "city" | "state" | "other";

export type Listing = {
  id: number;
  name: string;
  slug: string;
  website: string | null;
  zip: string | null;
  city: string | null;
  stateCode: string | null;
  /** Full state name ("Kentucky"). Null only if the listing's ZIP has no postal_codes row. */
  stateName: string | null;
  /** Country label for display; always "United States" for this data set. */
  country: string;
  yards: number[];
};

export const COUNTRY = "United States";

/**
 * Classify the term so the caller knows which location fields to display.
 *
 * A ZIP query is 1-5 digits. Leading zeros matter: '01001' is a real Massachusetts ZIP, so the
 * test is on the raw digits and the value is never coerced to a number.
 *
 * A term counts as a STATE query only when the WHOLE term is a state. A state word merely PRESENT
 * in a longer term does not make it one: "Los Angeles, CA" names a city and qualifies it with its
 * state, which is the exact string the suggestion dropdown writes into the box for every city it
 * offers. Classifying that as a state collapsed 21 Los Angeles companies into a single "California"
 * card -- the user picked a city and was shown a state (BUG-074).
 *
 * Testing the whole term rather than each word also lets a MULTI-WORD state name be recognised:
 * neither "north" nor "carolina" is a state on its own, so per-word testing called "North Carolina"
 * a city.
 */
export function classifyQuery(term: string): QueryKind {
  const words = tokenize(term);
  if (words.length === 0) return "other";
  if (isStateTerm(words)) return "state";
  if (words.length > 1) {
    // A ZIP anywhere in a longer term still deserves the ZIP fields.
    if (words.some((w) => /^\d{3,5}$/.test(w))) return "zip";
    return "city";
  }
  const t = words[0] ?? "";
  // Any all-digit term is a ZIP lookup, including a bare "8". It must agree with the ZIP branch
  // in wordCondition(): if the SQL treats "8" as a ZIP prefix, the label has to say so too, or a
  // ZIP search would render city-style cards.
  if (/^\d{1,5}$/.test(t)) return "zip";
  // Anything left is a city, including a comma-separated "city, st".
  return "city";
}

/**
 * The state the tokens name, when joined back together they ARE one -- otherwise null.
 *
 * Joining matters: "north" and "carolina" are not states on their own, so testing word by word
 * cannot recognise any of the eight two-word state names.
 */
function matchStateTerm(words: string[]): { name: string; code: string } | null {
  const joined = words.join(" ").toLowerCase();
  return (
    US_STATES.find(
      (s) => s.name.toLowerCase() === joined || s.code.toLowerCase() === joined,
    ) ?? null
  );
}

/** True when the tokens, joined back together, ARE a state's full name or its 2-letter code. */
function isStateTerm(words: string[]): boolean {
  return matchStateTerm(words) !== null;
}

/** True when the word is a full state name or a 2-letter state code. */
function isStateWord(word: string): boolean {
  const lower = word.toLowerCase();
  return US_STATES.some((s) => s.name.toLowerCase() === lower || s.code.toLowerCase() === lower);
}

/**
 * Escape LIKE wildcards so a user typing "%" searches for a literal percent sign instead of
 * matching every row. The VALUE is escaped (not the pattern), which is what `ESCAPE` expects.
 */
function escForLike(v: string): string {
  return v.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/**
 * Split a free-text query into search words.
 *
 * "Dumpster Rental Louisville" and "louisville dumpster" must find the same listings, so every word is
 * matched separately and the words may appear in any order. Commas also separate, so a pasted
 * "Louisville, KY" searches for "Louisville" and "KY" rather than the literal "louisville, ky".
 */
export function tokenize(term: string): string[] {
  return term
    .split(/[,\s]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
}

/**
 * One SQL fragment per search word; the caller ANDs them together.
 *
 * Each word is matched in its own domain rather than the whole phrase being compared against each
 * column. That is what makes "Louisville Dumpster" work: "Louisville" may match the *city* while
 * "Dumpster" matches the *name*. The old phrase-exact behaviour found almost nothing for that query,
 * because no single column contains "louisville dumpster": it returned one unrelated Colorado company
 * whose name held that exact phrase, and missed every real Louisville provider.
 *
 * An all-digit word is a ZIP prefix and is anchored at the start, so "4" cannot match the 4 inside
 * "94033". Any other word may match anywhere in the listing.
 */
function wordCondition(word: string): { sql: string; params: unknown[] } {
  const like = `%${escForLike(word)}%`;
  const startsWith = `${escForLike(word)}%`;

  // An all-digit word is a ZIP prefix, anchored at the start so "4" cannot match the 4 in "94033".
  if (/^\d{1,5}$/.test(word)) {
    return {
      sql: "(c.business_zip LIKE ? ESCAPE '\\\\' OR p.zip LIKE ? ESCAPE '\\\\')",
      params: [startsWith, startsWith],
    };
  }

  // A state word matches the STATE COLUMNS ONLY -- never the company name. Searching names here
  // would make "KY" match "Funky Junk Dumpsters" and "Kyle Dumpster Rental", burying the real
  // Kentucky listings under unrelated ones. A 2-letter code is compared exactly for the same
  // reason, so "KY" cannot match the state name "Kentucky" as a substring.
  if (isStateWord(word)) {
    if (word.length === 2) {
      return { sql: "COALESCE(p.state_code,'') = ?", params: [word.toUpperCase()] };
    }
    return {
      sql: "(sn.state_name LIKE ? ESCAPE '\\\\' OR COALESCE(p.state_code,'') = ?)",
      params: [like, word.toUpperCase()],
    };
  }

  // Anything else is a place or name word: match it anywhere across the listing's text, with the
  // ZIP anchored at the start so a short fragment cannot match mid-ZIP.
  const parts = [
    "COALESCE(p.city,'') LIKE ? ESCAPE '\\\\'",
    "sn.state_name LIKE ? ESCAPE '\\\\'",
    "c.name LIKE ? ESCAPE '\\\\'",
    "c.business_zip LIKE ? ESCAPE '\\\\'",
    "COALESCE(p.state_code,'') LIKE ? ESCAPE '\\\\'",
  ];
  const params: unknown[] = [like, like, like, startsWith, like];

  return { sql: `(${parts.join(" OR ")})`, params };
}

const SELECT_COLS = `c.id, c.name, c.slug, c.website, c.business_zip,
            p.city, p.state_code, sn.state_name,
            (SELECT GROUP_CONCAT(REPLACE(cs2.size_code,'syn_','') ORDER BY cs2.size_code)
               FROM company_sizes cs2 WHERE cs2.company_id = c.id) AS sizes`;

const JOINS = `FROM companies c
       LEFT JOIN postal_codes p ON p.zip = c.business_zip
       LEFT JOIN state_names sn ON sn.state_code = p.state_code`;

/**
 * Search published listings.
 *
 * Matching is a substring search over every searchable column, with results ranked so the most
 * specific hits come first:
 *   3  name equals the term, or a ZIP equals the term
 *   2  name starts with the term, or the ZIP starts with it
 *   1  the term appears anywhere in name, city, state or ZIP
 *
 * `yard` filters to companies offering that size. Blank term returns everything, which the
 * "show all providers" state needs.
 */
export async function searchListings(
  db: PoolLike,
  term: string,
  yard: string | null,
  limit: number,
): Promise<{ listings: Listing[]; kind: QueryKind }> {
  const t = term.trim();
  const kind = classifyQuery(t);

  const where: string[] = ["c.status = 'published'"];
  const params: unknown[] = [];

  // Every word must match (AND), but each word may match any field. So "Louisville Dumpster"
  // finds listings where "Dumpster" is in the name AND "Louisville" is the city, and word order
  // does not matter. For a single-word query the condition is identical to the previous
  // per-kind branching, so existing one-word searches are unchanged.
  const words: string[] = [];
  const seen = new Set<string>();
  for (const w of tokenize(t)) {
    const key = w.toLowerCase();
    if (seen.has(key)) continue; // "Dumpster dumpster" must not search the same word twice
    seen.add(key);
    words.push(w);
  }

  // A query that IS a state is matched as ONE condition on that state, not as its words ANDed
  // together. Per-word matching is wrong here and measurably so: "North Carolina" became
  // `(... LIKE '%north%') AND (... LIKE '%carolina%')`, which a North Charleston listing in SOUTH
  // Carolina satisfies -- it has "north" in its city and "carolina" in its state name. The query
  // returned 117 rows spanning two states while the page labelled them all North Carolina. "New
  // York" had the same fault, leading with a West New York listing in New Jersey.
  const stateTerm = matchStateTerm(words);
  if (stateTerm) {
    where.push("(sn.state_name = ? OR COALESCE(p.state_code,'') = ?)");
    params.push(stateTerm.name, stateTerm.code);
  } else {
    for (const word of words) {
      const cond = wordCondition(word);
      where.push(cond.sql);
      for (const v of cond.params) params.push(v);
    }
  }
  if (yard) {
    where.push(
      "EXISTS (SELECT 1 FROM company_sizes cs WHERE cs.company_id = c.id AND cs.size_code = ?)",
    );
    params.push(`syn_${yard}yd`);
  }

  // Ranking, bound before the LIMIT so the order of `?` placeholders matches the SQL text.
  // Rank on the WHOLE query first, then on the first word: typing a full company name should put
  // that company on top, while for a place search like "Louisville Dumpster" the first word is
  // the best available signal. The default must be a real expression: a bare "0" becomes
  // `ORDER BY 0`, which MariaDB rejects with "Unknown column '0' in 'ORDER BY'", so an empty
  // term keeps the constant "1".
  let rank = "1";
  if (t) {
    const exact = t;
    const likeT = `%${escForLike(t)}%`;
    const first = words[0] ?? t;
    const likeFirst = `%${escForLike(first)}%`;
    const startsFirst = `${escForLike(first)}%`;
    rank =
      "CASE WHEN c.name = ? OR c.business_zip = ? THEN 4 " +
      "WHEN c.name LIKE ? ESCAPE '\\\\' THEN 3 " +
      "WHEN c.business_zip LIKE ? ESCAPE '\\\\' OR COALESCE(p.city,'') LIKE ? ESCAPE '\\\\' " +
      "OR c.name LIKE ? ESCAPE '\\\\' THEN 2 ELSE 1 END";
    params.push(exact, exact, likeT, startsFirst, likeFirst, likeFirst);
  }
  params.push(limit);

  const [rows] = (await db.query(
    `SELECT ${SELECT_COLS}
       ${JOINS}
      WHERE ${where.join(" AND ")}
      ORDER BY ${rank} DESC, c.name ASC
      LIMIT ?`,
    params,
  )) as [ListingRow[], unknown];

  return { listings: rows.map(toListing), kind };
}

function toListing(r: ListingRow): Listing {
  // sizes is stored as "10yd,15yd,20yd"; expose the numeric part for the yard filter.
  const yards = (r.sizes ?? "")
    .split(",")
    .map((s) => Number(s.replace(/[^0-9]/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    website: r.website,
    // ZIP stays a STRING end to end: char(5) columns such as "01001" must not become 1001.
    zip: r.business_zip,
    city: r.city,
    stateCode: r.state_code,
    stateName: r.state_name,
    country: COUNTRY,
    yards: [...new Set(yards)].sort((a, b) => a - b),
  };
}

/** One published listing by slug, for the company profile page. */
export async function findListingBySlug(db: PoolLike, slug: string): Promise<Listing | null> {
  const [rows] = (await db.query(
    `SELECT ${SELECT_COLS}
       ${JOINS}
      WHERE c.slug = ? AND c.status = 'published'
      LIMIT 1`,
    [slug],
  )) as [ListingRow[], unknown];
  return rows[0] ? toListing(rows[0]) : null;
}

/**
 * A place the directory has listings in, for the search box's suggestion list.
 *
 * `kind` separates the two shapes so the UI can label them: a city carries its state, a state stands
 * alone. `count` is how many published companies sit in that place.
 */
export type PlaceSuggestion = {
  kind: "city" | "state" | "zip";
  /** What the box is set to when the row is chosen: "Dallas, TX" or "Texas". */
  label: string;
  city: string;
  stateCode: string;
  stateName: string;
  /** Full-name URL slug (`california`). */
  stateSlug: string;
  /** Set only for a ZIP suggestion. */
  zip: string;
  count: number;
};

/**
 * Places matching a partial term, for the search box's live suggestions.
 *
 * Deliberately separate from `searchListings`: that answers "which companies match?", this answers
 * "which places match?". The box needs the second so it can offer somewhere to search instead of
 * naming a single business.
 *
 * A partial word is the normal input here, so matching is a plain contains on the place name rather
 * than anything tokenised -- "dal" must suggest Dallas. An empty term returns the largest places,
 * which is what the box shows when it is first focused.
 */
export async function suggestPlaces(
  db: PoolLike,
  term: string,
  limit: number,
): Promise<PlaceSuggestion[]> {
  const t = term.trim().toLowerCase();
  const contains = `%${t}%`;
  const prefix = `${t}%`;

  // Cities: distinct (city, state) pairs that actually have published listings.
  const [cityRows] = (await db.query(
    `SELECT p.city AS city, p.state_code AS stateCode, sn.state_name AS stateName,
            sn.slug AS stateSlug, COUNT(*) AS n
       FROM companies c
       JOIN postal_codes p ON p.zip = c.business_zip
       LEFT JOIN state_names sn ON sn.state_code = p.state_code
      WHERE c.status = 'published'
        AND (? = '' OR LOWER(p.city) LIKE ?)
      GROUP BY p.city, p.state_code, sn.state_name, sn.slug
      ORDER BY (LOWER(p.city) LIKE ?) DESC, n DESC, p.city ASC
      LIMIT ?`,
    [t, contains, prefix, limit],
  )) as [
    { city: string; stateCode: string; stateName: string | null; stateSlug: string | null; n: number }[],
    unknown,
  ];

  // States: matched on the full name, so "tex" suggests Texas.
  const [stateRows] = (await db.query(
    `SELECT p.state_code AS stateCode, sn.state_name AS stateName, sn.slug AS stateSlug,
            COUNT(*) AS n
       FROM companies c
       JOIN postal_codes p ON p.zip = c.business_zip
       LEFT JOIN state_names sn ON sn.state_code = p.state_code
      WHERE c.status = 'published'
        AND sn.state_name IS NOT NULL
        AND (? = '' OR LOWER(sn.state_name) LIKE ? OR LOWER(p.state_code) = ?)
      GROUP BY p.state_code, sn.state_name, sn.slug
      ORDER BY (LOWER(sn.state_name) LIKE ?) DESC, n DESC, sn.state_name ASC
      LIMIT ?`,
    [t, contains, t, prefix, limit],
  )) as [{ stateCode: string; stateName: string; stateSlug: string | null; n: number }[], unknown];

  // ZIPs, matched by PREFIX: a user types a ZIP from the left, so "752" must suggest every 752xx.
  // Only looked up once the term looks like a ZIP, so ordinary words never pull in numbered rows.
  const looksLikeZip = /^[0-9]{2,5}$/.test(t);
  const empty: {
    zip: string;
    city: string | null;
    stateCode: string;
    stateName: string | null;
    stateSlug: string | null;
    n: number;
  }[] = [];
  const [zipRows] = looksLikeZip
    ? ((await db.query(
        `SELECT p.zip AS zip, p.city AS city, p.state_code AS stateCode,
                sn.state_name AS stateName, sn.slug AS stateSlug, COUNT(*) AS n
           FROM companies c
           JOIN postal_codes p ON p.zip = c.business_zip
           LEFT JOIN state_names sn ON sn.state_code = p.state_code
          WHERE c.status = 'published'
            AND p.zip LIKE ?
          GROUP BY p.zip, p.city, p.state_code, sn.state_name, sn.slug
          ORDER BY p.zip ASC
          LIMIT ?`,
        [`${t}%`, limit],
      )) as [typeof empty, unknown])
    : ([empty, null] as [typeof empty, unknown]);

  const zips: PlaceSuggestion[] = zipRows.map((r) => ({
    kind: "zip" as const,
    label: r.zip,
    city: r.city ?? "",
    stateCode: r.stateCode,
    stateName: r.stateName ?? "",
    stateSlug: r.stateSlug || slugify(r.stateName ?? ""),
    zip: r.zip,
    count: Number(r.n),
  }));

  const cities: PlaceSuggestion[] = cityRows.flatMap((r) =>
    r.city
      ? [
          {
            kind: "city" as const,
            label: `${r.city}, ${r.stateCode}`,
            city: r.city,
            stateCode: r.stateCode,
            stateName: r.stateName ?? "",
            stateSlug: r.stateSlug || slugify(r.stateName ?? ""),
            zip: "",
            count: Number(r.n),
          },
        ]
      : [],
  );

  const states: PlaceSuggestion[] = stateRows.map((r) => ({
    kind: "state" as const,
    label: r.stateName,
    city: "",
    stateCode: r.stateCode,
    stateName: r.stateName,
    stateSlug: r.stateSlug || slugify(r.stateName),
    zip: "",
    count: Number(r.n),
  }));

  // A ZIP leads when the term is numeric, since nothing else could have been meant. Otherwise a city
  // is the narrower, more useful answer. Ties break on size.
  return [...zips, ...cities, ...states]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

export type DirectoryState = {
  code: string;
  name: string;
  slug: string;
  cityCount: number;
  listingCount: number;
};

export type DirectoryCity = {
  name: string;
  slug: string;
  listingCount: number;
};

export type ResolvedPlace = {
  stateCode: string;
  stateName: string;
  stateSlug: string;
  cityName: string | null;
  citySlug: string | null;
  zip: string | null;
  listingCount: number;
};

export async function listDirectoryStates(db: PoolLike): Promise<DirectoryState[]> {
  const [rows] = (await db.query(
    `SELECT sn.state_code AS code, sn.state_name AS name, sn.slug AS slug,
            COUNT(*) AS listingCount, COUNT(DISTINCT p.city) AS cityCount
       FROM companies c
       JOIN postal_codes p ON p.zip = c.business_zip
       JOIN state_names sn ON sn.state_code = p.state_code
      WHERE c.status = 'published'
      GROUP BY sn.state_code, sn.state_name, sn.slug
      ORDER BY sn.state_name ASC`,
  )) as [DirectoryState[], unknown];
  return rows.map((r) => ({
    ...r,
    listingCount: Number(r.listingCount),
    cityCount: Number(r.cityCount),
  }));
}

export async function findDirectoryState(
  db: PoolLike,
  stateParam: string,
): Promise<DirectoryState | null> {
  const key = stateParam.trim().toLowerCase();
  const [rows] = (await db.query(
    `SELECT sn.state_code AS code, sn.state_name AS name, sn.slug AS slug,
            COUNT(*) AS listingCount, COUNT(DISTINCT p.city) AS cityCount
       FROM state_names sn
       LEFT JOIN postal_codes p ON p.state_code = sn.state_code
       LEFT JOIN companies c ON c.business_zip = p.zip AND c.status = 'published'
      WHERE LOWER(sn.slug) = ? OR LOWER(sn.state_code) = ?
      GROUP BY sn.state_code, sn.state_name, sn.slug
      LIMIT 1`,
    [key, key],
  )) as [DirectoryState[], unknown];
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    listingCount: Number(row.listingCount),
    cityCount: Number(row.cityCount),
  };
}

export async function listDirectoryCities(db: PoolLike, stateSlug: string): Promise<DirectoryCity[]> {
  const [rows] = (await db.query(
    `SELECT p.city AS name, COUNT(*) AS listingCount
       FROM companies c
       JOIN postal_codes p ON p.zip = c.business_zip
       JOIN state_names sn ON sn.state_code = p.state_code
      WHERE c.status = 'published' AND sn.slug = ? AND p.city IS NOT NULL AND p.city <> ''
      GROUP BY p.city
      ORDER BY listingCount DESC, p.city ASC
      LIMIT 200`,
    [stateSlug],
  )) as [{ name: string; listingCount: number }[], unknown];
  return rows.map((r) => ({
    name: r.name,
    slug: slugify(r.name),
    listingCount: Number(r.listingCount),
  }));
}

export async function findDirectoryCity(
  db: PoolLike,
  stateSlug: string,
  citySlug: string,
): Promise<DirectoryCity | null> {
  const [rows] = (await db.query(
    `SELECT p.city AS name, COUNT(c.id) AS listingCount
       FROM postal_codes p
       JOIN state_names sn ON sn.state_code = p.state_code
       LEFT JOIN companies c ON c.business_zip = p.zip AND c.status = 'published'
      WHERE sn.slug = ?
        AND LOWER(REPLACE(REPLACE(REPLACE(p.city, '.', ''), '''', ''), ' ', '-')) = ?
      GROUP BY p.city
      LIMIT 1`,
    [stateSlug, citySlug.toLowerCase()],
  )) as [{ name: string; listingCount: number }[], unknown];
  const row = rows[0];
  if (!row) return null;
  return { name: row.name, slug: slugify(row.name), listingCount: Number(row.listingCount) };
}

export async function findDirectoryZip(db: PoolLike, zip: string): Promise<ResolvedPlace | null> {
  const [rows] = (await db.query(
    `SELECT p.zip AS zip, p.city AS cityName, p.state_code AS stateCode,
            sn.state_name AS stateName, sn.slug AS stateSlug,
            (SELECT COUNT(*) FROM companies c WHERE c.business_zip = p.zip AND c.status = 'published') AS listingCount
       FROM postal_codes p
       JOIN state_names sn ON sn.state_code = p.state_code
      WHERE p.zip = ?
      LIMIT 1`,
    [zip],
  )) as [
    {
      zip: string;
      cityName: string | null;
      stateCode: string;
      stateName: string;
      stateSlug: string;
      listingCount: number;
    }[],
    unknown,
  ];
  const row = rows[0];
  if (!row) return null;
  return {
    stateCode: row.stateCode,
    stateName: row.stateName,
    stateSlug: row.stateSlug,
    cityName: row.cityName,
    citySlug: row.cityName ? slugify(row.cityName) : null,
    zip: row.zip,
    listingCount: Number(row.listingCount),
  };
}

/** Turn a typed search into a place URL, or null when it is a company name. */
export async function resolvePlaceTerm(db: PoolLike, term: string): Promise<PlaceSuggestion | null> {
  const t = term.trim();
  if (!t) return null;
  if (/^\d{5}$/.test(t)) {
    const zip = await findDirectoryZip(db, t);
    if (!zip || !zip.cityName) return null;
    return {
      kind: "zip",
      label: t,
      city: zip.cityName,
      stateCode: zip.stateCode,
      stateName: zip.stateName,
      stateSlug: zip.stateSlug,
      zip: t,
      count: zip.listingCount,
    };
  }
  const places = await suggestPlaces(db, t, 8);
  const lower = t.toLowerCase();
  return (
    places.find(
      (p) =>
        p.label.toLowerCase() === lower ||
        p.stateName.toLowerCase() === lower ||
        `${p.city}, ${p.stateCode}`.toLowerCase() === lower,
    ) ?? null
  );
}

/** Total published listings, for the "all providers" count. */
export async function countListings(db: PoolLike): Promise<number> {
  const [rows] = (await db.query(
    "SELECT COUNT(*) AS n FROM companies WHERE status = 'published'",
  )) as [{ n: number }[], unknown];
  return Number(rows[0]?.n ?? 0);
}
