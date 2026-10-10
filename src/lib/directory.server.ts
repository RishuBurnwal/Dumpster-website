// Server-only: resolve a home-page search while the page is being server-rendered.
//
// This exists because `useDirectorySearch` starts its fetch in an effect, and React does not run
// effects during server rendering. Without resolving the term here, the HTML a visitor receives for a
// URL carrying a query contains "0 companies" -- wrong, and exactly what a crawler would index.
//
// `createServerFn` rather than a plain export because TanStack Start refuses to let the client graph
// reach src/server/**. A plain import -- static OR dynamic -- trips its import-protection plugin,
// since the route module is shared by both builds. This wrapper is the supported bridge: the body is
// stripped from the client bundle and only ever runs on the server.
import { createServerFn } from "@tanstack/react-start";
import type { InitialSearch, QueryKind } from "@/lib/directory";
import { DIRECTORY_STATES } from "@/lib/site-data";
import fallbackCounts from "@/lib/directory-counts.json";

const LIVE_DIRECTORY = "https://phpstack-1319127-6601440.cloudwaysapps.com";
const liveCache = new Map<string, unknown>();
// Node's fetch on this network hits UND_ERR_CONNECT_TIMEOUT (IPv4 is blocked and
// happy-eyeballs also drops the IPv6 path curl.exe completes). Remember that and
// stop paying the timeout on every later request.
let nodeFetchBlocked = false;

type LiveState = {
  code: string;
  name: string;
  slug: string;
  cityCount: number;
  listingCount: number;
};

type LiveCity = { name: string; slug: string; listingCount: number };

async function readsLiveDirectory(): Promise<boolean> {
  const { IS_PROD } = await import("@/server/env");
  return !IS_PROD;
}

async function curlJson<T>(url: string): Promise<T | null> {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { stdout } = await promisify(execFile)(
    "curl.exe",
    ["-sS", "-m", "20", "-H", "accept: application/json", url],
    { maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  );
  const body = JSON.parse(String(stdout)) as { data?: T };
  return body.data ?? null;
}

async function liveData<T>(path: string): Promise<T | null> {
  const url = `${LIVE_DIRECTORY}${path}`;
  const cached = liveCache.get(path) as T | undefined;
  if (!nodeFetchBlocked) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return cached ?? null;
      const body = (await res.json()) as { data?: T };
      if (body.data == null) return cached ?? null;
      liveCache.set(path, body.data);
      return body.data;
    } catch {
      nodeFetchBlocked = true;
    }
  }
  if (process.platform === "win32") {
    try {
      const data = await curlJson<T>(url);
      if (data != null) {
        liveCache.set(path, data);
        return data;
      }
    } catch {
      // curl missed too; the states list still has the saved counts below.
    }
  }
  return cached ?? null;
}

function countsFromSnapshot(): LiveState[] {
  const saved = fallbackCounts as Record<string, { cityCount: number; listingCount: number }>;
  return DIRECTORY_STATES.map((state) => ({
    ...state,
    cityCount: saved[state.slug]?.cityCount ?? 0,
    listingCount: saved[state.slug]?.listingCount ?? 0,
  }));
}

function staticState(param: string): LiveState | null {
  const key = param.trim().toLowerCase();
  const state = DIRECTORY_STATES.find((row) => row.slug === key || row.code.toLowerCase() === key);
  return state ? { ...state, cityCount: 0, listingCount: 0 } : null;
}

function toInitial(
  found: { results?: InitialSearch["results"]; truncated?: boolean; queryKind?: QueryKind } | null,
  fallbackKind: QueryKind,
): InitialSearch {
  return {
    results: found?.results?.slice(0, LIMIT) ?? [],
    loading: false,
    error: null,
    truncated: Boolean(found?.truncated),
    queryKind: found?.queryKind ?? fallbackKind,
  };
}

/** Same cap the API applies, so the server and the browser agree on what "all" means. */
const LIMIT = 200;

export const loadInitialSearch = createServerFn({ method: "POST" })
  .validator((input: { term: string; size: string }) => input)
  .handler(async ({ data }): Promise<InitialSearch | null> => {
    const t = data.term.trim();
    // A bare home page is the "no search yet" state and must stay cheap: a visitor who has not
    // searched should not pay for a query that fills the page with every listing in the country.
    if (!t) return null;

    // Imported here, inside the handler, so nothing above this line pulls the MySQL pool into a
    // module the client can see.
    const [{ getPool }, directory] = await Promise.all([
      import("@/server/db"),
      import("@/server/directory/service"),
    ]);

    const found = await directory.search(getPool(), t, data.size.trim() || null);
    return {
      results: found.results.slice(0, LIMIT),
      loading: false,
      error: null,
      truncated: found.truncated,
      queryKind: found.queryKind,
    };
  });

export const loadDirectoryStates = createServerFn({ method: "POST" }).handler(async () => {
  if (await readsLiveDirectory()) {
    const live = await liveData<{ states: LiveState[] }>("/api/v1/directory/states");
    if (live?.states?.length) return live.states;
    return countsFromSnapshot();
  }
  const [{ getPool }, directory] = await Promise.all([
    import("@/server/db"),
    import("@/server/directory/service"),
  ]);
  return directory.listStates(getPool());
});

export const loadStateLocation = createServerFn({ method: "POST" })
  .validator((input: { state: string }) => input)
  .handler(async ({ data }) => {
    if (await readsLiveDirectory()) {
      const live = await liveData<{ state: LiveState; cities: LiveCity[] }>(
        `/api/v1/directory/state?slug=${encodeURIComponent(data.state)}`,
      );
      const state = live?.state ?? staticState(data.state);
      if (!state) return null;
      const found = await liveData<{ results: InitialSearch["results"]; truncated: boolean; queryKind: QueryKind }>(
        `/api/v1/directory/search?q=${encodeURIComponent(state.name)}`,
      );
      return {
        state,
        cities: live?.cities ?? [],
        initial: toInitial(found, "state"),
      };
    }
    const [{ getPool }, directory] = await Promise.all([
      import("@/server/db"),
      import("@/server/directory/service"),
    ]);
    const db = getPool();
    const state = await directory.findState(db, data.state);
    if (!state) return null;
    const cities = await directory.listCities(db, state.slug);
    const initial = await directory.search(db, state.name, null);
    return {
      state,
      cities,
      initial: {
        results: initial.results.slice(0, LIMIT),
        loading: false,
        error: null,
        truncated: initial.truncated,
        queryKind: initial.queryKind,
      } satisfies InitialSearch,
    };
  });

export const loadCityLocation = createServerFn({ method: "POST" })
  .validator((input: { state: string; city: string; zipcode: string }) => input)
  .handler(async ({ data }) => {
    if (await readsLiveDirectory()) {
      const live = await liveData<{ state: LiveState; cities: LiveCity[] }>(
        `/api/v1/directory/state?slug=${encodeURIComponent(data.state)}`,
      );
      const state = live?.state ?? staticState(data.state);
      if (!state) return null;
      const city =
        live?.cities.find((row) => row.slug === data.city.toLowerCase()) ??
        null;
      if (!city) return null;
      let zipcode = data.zipcode;
      let term = city.name;
      let canonical = state.slug !== data.state;
      if (zipcode) {
        const resolved = await liveData<{ place: { stateSlug?: string; stateCode?: string; stateName?: string; city?: string; zip?: string } | null }>(
          `/api/v1/directory/resolve?q=${encodeURIComponent(zipcode)}`,
        );
        const zip = resolved?.place;
        if (zip?.stateSlug && zip.stateSlug !== state.slug) {
          const otherTerm = zip.zip || zipcode;
          const found = await liveData<{ results: InitialSearch["results"]; truncated: boolean; queryKind: QueryKind }>(
            `/api/v1/directory/search?q=${encodeURIComponent(otherTerm)}`,
          );
          return {
            kind: "zip" as const,
            state: { code: zip.stateCode ?? "", name: zip.stateName ?? "", slug: zip.stateSlug },
            city: { name: zip.city || city.name, slug: data.city, listingCount: 0 },
            cities: [] as LiveCity[],
            zipcode: zip.zip || zipcode,
            canonical: true,
            initial: toInitial(found, "zip"),
          };
        }
        term = zipcode;
      }
      const found = await liveData<{ results: InitialSearch["results"]; truncated: boolean; queryKind: QueryKind }>(
        `/api/v1/directory/search?q=${encodeURIComponent(term)}`,
      );
      return {
        kind: zipcode ? ("zip" as const) : ("city" as const),
        state: { code: state.code, name: state.name, slug: state.slug },
        city,
        cities: live?.cities ?? [],
        zipcode,
        canonical,
        initial: toInitial(found, zipcode ? "zip" : "city"),
      };
    }
    const [{ getPool }, directory] = await Promise.all([
      import("@/server/db"),
      import("@/server/directory/service"),
    ]);
    const db = getPool();
    const state = await directory.findState(db, data.state);
    if (!state) return null;
    const city = await directory.findCity(db, state.slug, data.city);
    if (!city) return null;

    let zipcode = data.zipcode;
    let term = city.name;
    let canonical = state.slug !== data.state;

    if (zipcode) {
      const zip = await directory.findZip(db, zipcode);
      if (zip && zip.stateSlug && zip.stateSlug !== state.slug) {
        const otherTerm = zip.zip ?? zipcode;
        const initial = await directory.search(db, otherTerm, null);
        return {
          kind: "zip" as const,
          state: { code: zip.stateCode, name: zip.stateName, slug: zip.stateSlug },
          city: { name: zip.cityName ?? city.name, slug: zip.citySlug ?? city.slug },
          cities: [] as { name: string; slug: string; listingCount: number }[],
          zipcode: zip.zip,
          canonical: true,
          initial: {
            results: initial.results.slice(0, LIMIT),
            loading: false,
            error: null,
            truncated: initial.truncated,
            queryKind: initial.queryKind,
          } satisfies InitialSearch,
        };
      }
      term = zipcode;
    }

    const [initial, cities] = await Promise.all([
      directory.search(db, term, null),
      directory.listCities(db, state.slug),
    ]);
    return {
      kind: zipcode ? ("zip" as const) : ("city" as const),
      state: { code: state.code, name: state.name, slug: state.slug },
      city,
      cities,
      zipcode,
      canonical,
      initial: {
        results: initial.results.slice(0, LIMIT),
        loading: false,
        error: null,
        truncated: initial.truncated,
        queryKind: initial.queryKind,
      } satisfies InitialSearch,
    };
  });

export const loadListingBySlug = createServerFn({ method: "POST" })
  .validator((input: { slug: string }) => input)
  .handler(async ({ data }) => {
    const [{ getPool }, directory] = await Promise.all([
      import("@/server/db"),
      import("@/server/directory/service"),
    ]);
    return directory.bySlug(getPool(), data.slug);
  });
