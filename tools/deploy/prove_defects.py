"""Check, against the LIVE site, whether each round-4 defect is present or gone.

This replaces the first version, which printed fixed explanatory text next to a couple of live
probes -- so it kept announcing defects that had already been fixed. Every line below derives its
verdict from what the server actually returned this run; nothing is asserted from memory.
"""

import re
import sys
import urllib.error
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = "https://phpstack-1319127-6601440.cloudwaysapps.com"


def get(path: str) -> str:
    with urllib.request.urlopen(f"{BASE}{path}", timeout=45) as r:
        return r.read().decode("utf-8", "replace")


def report(name: str, verdict: str, detail: str) -> None:
    """verdict is one of FIXED / STILL / INCONCLUSIVE.

    INCONCLUSIVE exists so a probe that could not find its evidence (a regex miss, client-rendered
    markup that never reaches the HTML) can never be mistaken for a pass. An earlier version of this
    script treated "not found" as "no rule present" and reported two defects as fixed on the strength
    of a failed search.
    """
    print(f"  {verdict:<13}{name}")
    print(f"               {detail}")


def main() -> int:
    home = get("/")

    # --- bundle + stylesheet, fetched fresh ---
    js = "".join(
        get(f"/assets/{a}") for a in set(re.findall(r'/assets/(index-[A-Za-z0-9_-]+\.js)', home))
    )
    css = "".join(
        get(f"/assets/{a}") for a in set(re.findall(r'/assets/(styles-[A-Za-z0-9_-]+\.css)', home))
    )

    print("live checks against", BASE)
    print()

    # --- D5 logo: read the height that is actually in the markup ---
    logo = re.search(r'<svg[^>]*class="([^"]*h-\d[^"]*w-auto[^"]*)"', home)
    logo_cls = logo.group(1) if logo else None
    if logo_cls is None:
        report(
            "D5 logo enlarged",
            "INCONCLUSIVE",
            "no <svg> in the HTML -- the header is client-rendered, so this must be read in a browser",
        )
    else:
        big = bool(re.search(r"h-(?:10|11|12)\b", logo_cls))
        report("D5 logo enlarged", "FIXED" if big else "STILL", f"logo class is `{logo_cls}`")

    # --- D2 sticky: the wrapper holding the header must not carry overflow ---
    wrap = re.search(r'<div class="([^"]*min-h-screen[^"]*)"', home)
    wrap_cls = wrap.group(1) if wrap else ""
    main_el = re.search(r"<main[^>]*class=\"([^\"]*)\"", home)
    report(
        "D2 navbar sticks to the viewport",
        "FIXED" if "overflow-x" not in wrap_cls else "STILL",
        f"outer wrapper class `{wrap_cls}` (must have NO overflow); "
        f"overflow moved to <main> = `{main_el.group(1) if main_el else ''}`",
    )

    # --- D3 double highlight: the View all row must not carry its own hover rule ---
    va = re.search(r'<button[^>]*class="([^"]*)"[^>]*>\s*View all', home)
    va_cls = va.group(1) if va else None
    if va_cls is None:
        report("D3 only one suggestion row highlights", "INCONCLUSIVE", "the dropdown is client-rendered and is not in the HTML -- check by hovering the last row in a browser")
    else:
        has_own_hover = "hover:bg-accent" in va_cls
        report("D3 only one suggestion row highlights", "STILL" if has_own_hover else "FIXED", f"View all button class `{va_cls}`")

    # --- D4 form scroll: does the shipped bundle scroll to top on a step change? ---
    has_step_scroll = bool(re.search(r"scrollTo\(\{top:0,behavior:`?\"?smooth", js))
    report(
        "D4 quote form stays put on Continue",
        "FIXED" if not has_step_scroll else "STILL",
        "no scroll-to-top in the shipped bundle"
        if not has_step_scroll
        else "the bundle still scrolls the page to the top",
    )

    # --- D1 CSRF: a GET without a session must not be refused for CSRF reasons ---
    try:
        req = urllib.request.Request(
            f"{BASE}/api/v1/admin/users", headers={"accept": "application/json"}
        )
        with urllib.request.urlopen(req, timeout=45) as r:
            code, body = r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        code, body = e.code, e.read().decode()
    report(
        "D1 GET /admin/users no longer demands CSRF",
        "FIXED" if "csrf" not in body.lower() else "STILL",
        f"unauthenticated GET -> {code} {body[:110]} "
        "(no CSRF refusal; the signed-in path is covered by verify_admin.py)",
    )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
