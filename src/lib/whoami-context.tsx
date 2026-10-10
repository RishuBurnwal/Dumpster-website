// Who is signed in for the public header: customer cookie, else staff cookie, else guest.
// Always 200 from GET /api/v1/session so the bar never treats a guest 401 as a failure.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Whoami =
  | { kind: "guest" }
  | { kind: "customer" | "staff"; name: string; href: string; role: string };

const EVENT = "yard-session-changed";

export function announceSessionChanged(): void {
  window.dispatchEvent(new Event(EVENT));
}

async function fetchWhoami(): Promise<Whoami> {
  try {
    const res = await fetch("/api/v1/session", {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    });
    const parsed = (await res.json()) as { data?: Whoami };
    const data = parsed.data;
    if (!data || data.kind === "guest") return { kind: "guest" };
    if ((data.kind === "customer" || data.kind === "staff") && data.name && data.href) {
      return data;
    }
    return { kind: "guest" };
  } catch {
    return { kind: "guest" };
  }
}

const Ctx = createContext<{ whoami: Whoami; refresh: () => Promise<void> } | null>(null);

export function WhoamiProvider({ children }: { children: ReactNode }) {
  const [whoami, setWhoami] = useState<Whoami>({ kind: "guest" });
  const refresh = useCallback(async () => {
    setWhoami(await fetchWhoami());
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [refresh]);

  const value = useMemo(() => ({ whoami, refresh }), [whoami, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWhoami() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWhoami must be used inside <WhoamiProvider>");
  return v;
}
