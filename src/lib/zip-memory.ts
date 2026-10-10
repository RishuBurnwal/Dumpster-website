const KEY = "yardrelay.zip";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

type Stored = { zip: string; savedAt: number };

function readRaw(): Stored | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Stored;
    if (!parsed || typeof parsed.zip !== "string" || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > TTL_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    if (!/^\d{5}$/.test(parsed.zip)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readRememberedZip(): string {
  return readRaw()?.zip ?? "";
}

export function rememberZip(zip: string) {
  if (typeof window === "undefined") return;
  const value = zip.trim();
  if (!/^\d{5}$/.test(value)) return;
  window.localStorage.setItem(KEY, JSON.stringify({ zip: value, savedAt: Date.now() }));
}

export function clearRememberedZip() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}
