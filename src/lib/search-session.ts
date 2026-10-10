// Keeps the last search in the session, not in the URL.
//
// The owner asked for the query parameters to be gone from the address bar. Dropping them entirely
// would mean a refresh (F5) loses the search, so the value is remembered in sessionStorage instead --
// per-tab, cleared when the tab closes, and never sent to the server.
//
// sessionStorage access is wrapped because it throws in private-mode Safari and when storage is
// disabled; a failure to remember the search must never break the page.
const KEY = "yardrelay:last-search";

export type StoredSearch = { q: string; size: string };

export function readStoredSearch(): StoredSearch {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return { q: "", size: "" };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return { q: "", size: "" };
    const o = parsed as Record<string, unknown>;
    return {
      q: typeof o["q"] === "string" ? o["q"] : "",
      size: typeof o["size"] === "string" ? o["size"] : "",
    };
  } catch {
    return { q: "", size: "" };
  }
}

export function writeStoredSearch(value: StoredSearch): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable or full: the search still works this session, it just will not survive F5.
  }
}
