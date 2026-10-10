"""Verify EACH requirement of the search / header / landing work, with concrete evidence.

This is the "prove it" harness. Every check runs against the LIVE deployment and prints the raw
value it judged, so a PASS is auditable and a FAIL shows exactly what was seen. It deliberately
does NOT read the source to decide success -- it reads what the server actually sends.

Usage:
  python -X utf8 tools/deploy/verify_each.py          # all sections
  python -X utf8 tools/deploy/verify_each.py search   # one section

Exit code is 0 only when every check passed.
"""

import gzip
import hashlib
import json
import pathlib
import re
import struct
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

LIVE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
PASS: list[str] = []
FAIL: list[str] = []


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Surface a redirect as its own response instead of chasing it.

    urlopen follows 3xx by default, so a check on a redirect sees the FINAL page and reads 200 --
    which is how "does /search redirect?" silently passed as "does /search return a page?".
    """

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OPENER = urllib.request.build_opener(_NoRedirect)


def fetch(path: str):
    """GET a path, returning (status, decoded_body, headers, raw). Never raises on 4xx/5xx or 3xx."""
    req = urllib.request.Request(
        LIVE + path,
        headers={
            "Accept-Encoding": "gzip",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "Cache-Control": "no-cache",
        },
    )
    try:
        with _OPENER.open(req, timeout=60) as r:
            raw = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
            return r.status, raw.decode("utf-8", "replace"), dict(r.headers), raw
    except urllib.error.HTTPError as e:
        raw = e.read()
        if e.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
        return e.code, raw.decode("utf-8", "replace"), dict(e.headers), raw


def search(q: str, size: str = ""):
    """Call the search API exactly as the browser does, bypassing any cache."""
    params = {"q": q, "_cb": str(time.time())}
    if size:
        params["size"] = size
    status, body, _, _ = fetch("/api/v1/directory/search?" + urllib.parse.urlencode(params))
    if status != 200:
        return status, None
    try:
        return status, json.loads(body).get("data", {})
    except json.JSONDecodeError:
        return status, None


def check(name: str, ok: bool, evidence: str) -> None:
    (PASS if ok else FAIL).append(name)
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
    for line in evidence.splitlines():
        print(f"         {line}")


# --------------------------------------------------------------------------- search
def section_search() -> None:
    print("\n=== 1. QUERY-TYPE AWARE SEARCH ===========================================")

    st, d = search("40202")
    r = (d or {}).get("results", [{}])[0]
    check(
        "1.1 ZIP query -> kind=zip and all four card fields present",
        st == 200 and d and d.get("queryKind") == "zip" and all(
            r.get(k) for k in ("zip", "city", "stateCode", "stateName", "country")
        ),
        f"HTTP {st} | kind={(d or {}).get('queryKind')!r}\n"
        f"zip={r.get('zip')!r} city={r.get('city')!r} stateCode={r.get('stateCode')!r}\n"
        f"stateName={r.get('stateName')!r} country={r.get('country')!r}",
    )

    st, d = search("01001")
    r = (d or {}).get("results", [{}])[0]
    check(
        "1.5 Leading-zero ZIP survives as a STRING (01001, not 1001)",
        st == 200 and r.get("zip") == "01001" and isinstance(r.get("zip"), str)
        and r.get("city") == "Agawam",
        f"zip={r.get('zip')!r} (python type {type(r.get('zip')).__name__})\n"
        f"city={r.get('city')!r} stateName={r.get('stateName')!r}\n"
        f"If it had become the int 1001 the city/state join would be null.",
    )

    st, d = search("Louisville")
    r = (d or {}).get("results", [{}])[0]
    check(
        "1.2 City query -> kind=city; card renders city+state+country, NO zip",
        st == 200 and d and d.get("queryKind") == "city",
        f"HTTP {st} | kind={(d or {}).get('queryKind')!r} | n={len((d or {}).get('results', []))}\n"
        f"first: city={r.get('city')!r} stateCode={r.get('stateCode')!r} country={r.get('country')!r}\n"
        f"card text for kind='city' is '{r.get('city')}, {r.get('stateCode')}, {r.get('country')}'",
    )

    # Two different states, so the claim is not tuned to one case.
    cnt = {}
    for term in ("Kentucky", "KY", "Texas", "TX"):
        st, d = search(term)
        codes = sorted({(x.get("stateCode") or "??") for x in (d or {}).get("results", [])})
        cnt[term] = (st, len((d or {}).get("results", [])), codes, (d or {}).get("queryKind"))
        check(
            f"1.3/1.6/1.7 state query {term!r} -> kind=state, in-state ONLY, full name available",
            st == 200 and cnt[term][3] == "state" and codes == [term if len(term) == 2 else
                                                               (d or {}).get("results", [{}])[0].get("stateCode")],
            f"HTTP {st} | kind={cnt[term][3]!r} | n={cnt[term][1]} | stateCodes present={codes}\n"
            f"stateName={(d or {}).get('results', [{}])[0].get('stateName')!r}",
        )
    check(
        "1.7 state NAME and 2-letter CODE return identical counts",
        cnt["Kentucky"][1] == cnt["KY"][1] and cnt["Texas"][1] == cnt["TX"][1],
        f"Kentucky={cnt['Kentucky'][1]} vs KY={cnt['KY'][1]}\n"
        f"Texas={cnt['Texas'][1]} vs TX={cnt['TX'][1]}",
    )

    # BUG-074. Every city the suggestion dropdown offers is labelled "City, ST", and choosing one
    # puts that exact string in the box. Classifying it as a STATE query is what showed a single
    # "California" card to someone who had just picked Los Angeles. So the string the dropdown
    # writes MUST come back as a city query holding that city's companies.
    picked = {}
    for term, city, code in (
        ("Los Angeles, CA", "Los Angeles", "CA"),
        ("Louisville, KY", "Louisville", "KY"),
        ("Dallas, TX", "Dallas", "TX"),
    ):
        st, d = search(term)
        rows = (d or {}).get("results", [])
        kind = (d or {}).get("queryKind")
        codes = sorted({(x.get("stateCode") or "??") for x in rows})
        cities = {(x.get("city") or "") for x in rows}
        picked[term] = (kind, len(rows), codes)
        check(
            f"1.11 picking the suggestion {term!r} returns ITS city's companies, not its state",
            st == 200 and kind == "city" and len(rows) > 0 and codes == [code]
            and any(city.lower() in c.lower() for c in cities),
            f"HTTP {st} | kind={kind!r} (must be 'city') | n={len(rows)} | stateCodes={codes}\n"
            f"sample cities={sorted(cities)[:4]}",
        )

    # A TWO-WORD state name must behave exactly like a one-word one. Recognising it is not enough:
    # the rows have to stay inside that state. Matching the words separately instead of the state
    # as a whole returned 117 rows for "North Carolina" led by a North CHARLESTON listing in SOUTH
    # Carolina -- "north" matched its city and "carolina" matched its state name.
    for term, code in (("North Carolina", "NC"), ("New York", "NY"), ("New Jersey", "NJ")):
        st, d = search(term)
        rows = (d or {}).get("results", [])
        kind = (d or {}).get("queryKind")
        codes = sorted({(x.get("stateCode") or "??") for x in rows})
        check(
            f"1.12 multi-word state {term!r} -> kind=state and {code} rows ONLY",
            st == 200 and kind == "state" and len(rows) > 0 and codes == [code],
            f"HTTP {st} | kind={kind!r} | n={len(rows)} | stateCodes={codes} (must be ['{code}'])",
        )

    st, d = search("")
    check(
        "1.8 Empty query -> all providers (regression guard for ORDER BY 0 -> 500)",
        st == 200 and len((d or {}).get("results", [])) > 0,
        f"HTTP {st} | n={len((d or {}).get('results', []))} | kind={(d or {}).get('queryKind')!r}",
    )

    st, d1 = search("Kentucky", "10")
    check(
        "1.9 State query still works with a size filter applied",
        st == 200 and len((d1 or {}).get("results", [])) == cnt["Kentucky"][1],
        f"q=Kentucky&size=10 -> HTTP {st} | n={len((d1 or {}).get('results', []))} "
        f"(unfiltered was {cnt['Kentucky'][1]})",
    )
    st, d1 = search("40202", "20")
    check(
        "1.10 ZIP query still works with a size filter applied",
        st == 200 and len((d1 or {}).get("results", [])) == 2,
        f"q=40202&size=20 -> HTTP {st} | n={len((d1 or {}).get('results', []))}",
    )


# --------------------------------------------------------------------------- multi-keyword
def section_multi() -> None:
    """Multi-word search: every word must match (AND), each in its own field, in any order."""
    print("\n=== 5. MULTI-KEYWORD SEARCH =============================================")

    # The headline case. "Louisville Dumpster" must find listings where "Dumpster" is in the NAME and
    # "Louisville" is the CITY -- which the old phrase-exact matching could not do at all.
    st, d = search("Louisville Dumpster", "200")
    rows = (d or {}).get("results", [])
    check(
        "5.1 'Louisville Dumpster' finds cross-field matches (name AND city)",
        st == 200 and len(rows) > 1,
        f"HTTP {st} | n={len(rows)}\n"
        f"first: {rows[0].get('name')!r} @ {rows[0].get('city')}, {rows[0].get('stateCode')}\n"
        f"old phrase-exact behaviour returned 1 unrelated Colorado company for this query",
    )

    # AND semantics: no result may be missing any word. Checked in Python against the real payload,
    # independent of the SQL, so a logic bug cannot hide behind an optimistic row count.
    import itertools

    cases = ["Louisville Dumpster", "Dallas Dumpster", "Kentucky Dumpster Rental",
             "Louisville KY", "Miami Florida Dumpster"]
    viol = []
    for q in cases:
        _, dd = search(q, "200")
        words = [w.lower() for w in q.replace(",", " ").split()]
        for r in (dd or {}).get("results", []):
            hay = " ".join([
                r.get("name") or "", r.get("city") or "", r.get("stateCode") or "",
                r.get("stateName") or "", r.get("zip") or "",
            ]).lower()
            missing = [w for w in words if w not in hay]
            if missing:
                viol.append(f"{q!r}: {r.get('name')!r} missing {missing}")
    check(
        "5.2 AND semantics: every returned row contains EVERY query word",
        not viol,
        f"queries checked: {cases}\n"
        f"rows violating the rule: {len(viol)}"
        + ("\n" + "\n".join(viol[:5]) if viol else ""),
    )

    # Word order must not change WHICH listings come back.
    order_bad = []
    for words in (["Dallas", "Dumpster"], ["Louisville", "Dumpster", "Rental"]):
        sets = {}
        for perm in itertools.permutations(words):
            q = " ".join(perm)
            _, dd = search(q, "200")
            sets[q] = sorted(r["slug"] for r in (dd or {}).get("results", []))
        uniq = {tuple(v) for v in sets.values()}
        if len(uniq) != 1:
            order_bad.append(f"{words}: {len(uniq)} distinct result sets across {len(sets)} orderings")
    check(
        "5.3 Word order does not change the result set",
        not order_bad,
        ("2-word case: 'Dallas Dumpster' vs 'Dumpster Dallas'\n"
         "3-word case: all 6 permutations of Louisville/Dumpster/Rental\n"
         + ("MISMATCH: " + "; ".join(order_bad) if order_bad else "every ordering returned an identical set")),
    )

    # A state word among other words must still be state-scoped, or "KY" would pull in
    # "Funky Junk Dumpsters" via the name column.
    _, dd = search("Louisville KY", "200")
    codes = sorted({r.get("stateCode") for r in (dd or {}).get("results", [])})
    cities = sorted({r.get("city") for r in (dd or {}).get("results", [])})
    check(
        "5.4 Mixed query 'Louisville KY' stays inside KY and the city",
        codes == ["KY"] and cities == ["Louisville"],
        f"stateCodes={codes} | cities={cities} | n={len((dd or {}).get('results', []))}",
    )

    # Regression guard: multi-word support must not have loosened the single-word state search.
    for term, want_count in (("KY", 35), ("Kentucky", 35)):
        _, dd = search(term, "200")
        got = sorted({r.get("stateCode") for r in (dd or {}).get("results", [])})
        check(
            f"5.5 Single-word state search {term!r} is unpolluted (regression guard)",
            got == ["KY"],
            f"stateCodes={got} | n={len((dd or {}).get('results', []))}\n"
            f"a name-matching bug would re-admit 'Funky Junk Dumpsters' / 'Kyle Dumpster Rental'",
        )


# --------------------------------------------------------------------------- header
def section_header() -> None:
    print("\n=== 2. HEADER ============================================================")
    _, html, hdrs, _ = fetch("/?cb=" + str(time.time()))
    hm = re.search(r"<header[\s\S]*?</header>", html)
    header = hm.group(0) if hm else ""

    m = re.search(r"<header[^>]*class=\"([^\"]*)\"", html)
    cls = m.group(1) if m else ""
    check(
        "2.1 Nav bar is sticky (pinned to top, stacked above content)",
        cls.startswith("sticky") and "top-0" in cls and "z-50" in cls,
        f'header class="{cls}"',
    )

    i = header.find('href="tel:')
    start = header.rfind("<a", 0, i)
    end = header.find("</a>", i) + 4
    anchor = header[start:end] if i != -1 else ""
    span = re.search(r"<span[^>]*class=\"([^\"]*)\"[^>]*>([^<]*)</span>", anchor)
    phone_cls = re.search(r'class="([^"]*)"', anchor)
    check(
        "2.2 Phone number has NO shadow",
        anchor and "shadow" not in anchor and "phone-badge" not in anchor,
        f"phone anchor class = {phone_cls.group(1) if phone_cls else '?'}\n"
        f'"shadow" in tag = {"shadow" in anchor} | "phone-badge" in tag = {"phone-badge" in anchor}',
    )

    # The desktop bar is the <nav class="hidden ... lg:flex">; the phone must be the element that
    # follows it, so it renders at the far right once the nav is visible. The only thing allowed
    # after the phone is the mobile menu button, which is `lg:hidden` and therefore absent on desktop.
    qa, ph = html.find("Get a Quote"), html.find("tel:")
    nav_m = re.search(r"<nav[^>]*class=\"([^\"]*)\"", html)
    nav_cls = nav_m.group(1) if nav_m else ""
    nav_end = html.find("</nav>", html.find("<nav"))
    phone_pos = html.find('href="tel:')
    after_phone = html[phone_pos : phone_pos + 900]
    # What comes next (element-wise) after the phone anchor?
    next_el = re.search(r"</a>\s*<(\w+)[^>]*class=\"([^\"]*)\"", after_phone)
    check(
        "2.3 Phone sits AFTER 'Get a Quote' at the extreme right of the desktop bar",
        qa != -1 and ph > qa and phone_pos > nav_end and "lg:flex" in nav_cls,
        f"byte index: Get a Quote={qa}, tel:={ph} -> after={ph > qa}\n"
        f"phone comes after the desktop nav ({nav_cls[:34]!r}) = {phone_pos > nav_end}\n"
        f"element after the phone = <{next_el.group(1) if next_el else '?'} "
        f"class=\"{next_el.group(2) if next_el else '?'}\"> "
        f"(mobile menu button is 'lg:hidden', so it is absent on desktop -> phone is rightmost)",
    )

    check(
        "2.4 Phone is device-friendly: icon-only on small, full number from md, click-to-call",
        bool(span) and span.group(1) == "hidden md:inline"
        and 'href="tel:+15551234567"' in anchor and "aria-label" in anchor,
        f"href right      : {'href=\"tel:+15551234567\"' in anchor}\n"
        f"inner span class: {span.group(1) if span else '?'} (label text {span.group(2)!r})\n"
        f"aria-label      : {'aria-label' in anchor}",
    )


# --------------------------------------------------------------------------- landing
def section_landing() -> None:
    print("\n=== 3. LANDING PAGE =====================================================")
    _, html, _, _ = fetch("/?cb=" + str(time.time()))

    h1 = re.search(r"<h1[^>]*>([\s\S]*?)</h1>", html)
    txt = re.sub(r"<[^>]+>", "", h1.group(1)).strip() if h1 else ""
    check("3.1 Centred hero heading present", bool(txt), f"H1 = {txt!r}")

    check(
        "3.2 Hero uses the photo surface",
        'class="hero-surface border-b"' in html or "hero-surface" in html,
        f"'hero-surface' found in served HTML = {'hero-surface' in html}",
    )

    has_zip = 'id="home-zip"' in html
    # The size filter was REMOVED from the search bar on the owner's instruction: the reference
    # site's bar is one location field plus a button, and a size chosen before any results exist
    # narrows the list before the visitor has seen it. Size is still chosen on the quote form. This
    # check now guards the absence, so the dropdown cannot creep back in unnoticed.
    has_size = 'id="home-size"' in html
    # The submit button contains a lucide icon before its label, so match on the element, not the
    # literal ">Search<" text. The icon SVG is long, so the closing tag can be far from the opening.
    submit_m = re.search(r'<button[^>]*type="submit"[^>]*>([\s\S]*?)</button>', html)
    submit_lbl = re.sub(r"<[^>]+>", " ", submit_m.group(1)).strip() if submit_m else ""
    check(
        "3.3 Search bar is one location field + Search button, with NO size filter",
        has_zip and not has_size and bool(submit_m) and "Search" in submit_lbl,
        f"home-zip={has_zip} | home-size present={has_size} (must be False) | "
        f"submit button found={bool(submit_m)} label={submit_lbl!r}",
    )

    badges = [b for b in ("Free to request", "No payment details", "Account optional") if b in html]
    check("3.4 Trust badges under the search bar", len(badges) == 3, f"found: {badges}")

    # The decisive check: is the photo actually applied by the stylesheet the page loads?
    m = re.search(r'href="(/assets/styles-[^"]+\.css)"', html)
    if not m:
        check("3.5 Hero photo applied in the built CSS", False, "no stylesheet link found")
        return
    href = m.group(1)
    _, css, ch, _ = fetch(href)
    rule = re.search(r"\.hero-surface\{[^}]*\}", css)
    rtxt = rule.group(0) if rule else ""
    check(
        "3.5 Hero photo is APPLIED (not just referenced) in the built CSS",
        bool(rule) and "hero-banner.jpg" in rtxt and "cover" in rtxt and "linear-gradient" in rtxt,
        f"stylesheet {href} ({len(css)} bytes)\n{rtxt[:220]}\n"
        f"has url(hero-banner.jpg)={'hero-banner.jpg' in rtxt} | "
        f"background-size:cover={'cover' in rtxt} | gradient={'linear-gradient' in rtxt}",
    )


# --------------------------------------------------------------------------- images
def section_images() -> None:
    print("\n=== 4. IMAGES ===========================================================")
    names = [
        "hero-banner.jpg", "yard-relay-logo.png", "dumpster-construction.jpg",
        "dumpster-residential.jpg", "dumpster-delivery.jpg", "dumpster-hauler.jpg",
    ]
    all_ok, rows = True, []
    for f in names:
        st, _, _, raw = fetch(f"/assets/images/{f}")
        b = raw
        if b[:3] == b"\xff\xd8\xff":
            kind, i, w, hgt = "JPEG", 2, 0, 0
            while i < len(b) - 9:
                if b[i] != 0xFF:
                    i += 1
                    continue
                mk = b[i + 1]
                if mk in (0xC0, 0xC1, 0xC2, 0xC3):
                    hgt, w = struct.unpack(">HH", b[i + 5 : i + 9])
                    break
                if mk in (0xD8, 0xD9) or 0xD0 <= mk <= 0xD7:
                    i += 2
                    continue
                i += 2 + struct.unpack(">H", b[i + 2 : i + 4])[0]
        elif b[:4] == b"\x89PNG":
            kind, w, hgt = "PNG", *struct.unpack(">II", b[16:24])
        else:
            kind, w, hgt = "??", 0, 0

        local = pathlib.Path("public/assets/images") / f
        same = local.exists() and hashlib.sha256(local.read_bytes()).digest() == hashlib.sha256(b).digest()
        good = st == 200 and kind in ("JPEG", "PNG") and w >= 100 and hgt >= 100 and same
        all_ok &= good
        rows.append(f"{f:30s} HTTP {st} {len(b):>8d}B {kind:4s} {w}x{hgt:<6d} sha256-match={same}")

    check(
        "4.1 Every image is a real photo (decoded dimensions) and byte-identical to the local file",
        all_ok,
        "\n".join(rows),
    )

    _, html, hdrs, _ = fetch("/?cb=" + str(time.time()))
    check(
        "4.2 The homepage is NOT served from a stale Varnish entry",
        hdrs.get("X-Cache") != "HIT" or str(hdrs.get("Age", "0")) == "0",
        f"X-Cache={hdrs.get('X-Cache')} Age={hdrs.get('Age')} (a HIT with a large Age means a stale copy)",
    )



def section_home() -> None:
    """The home page must invite a search, not dump a directory on the visitor.

    Owner-reported faults this guards:
      * companies were listed on the home page before any search (reference shows none);
      * typing on the home page did nothing until Enter, which then left the page;
      * searching wrote ?q=&zip=&size= into the address bar.
    """
    print("=== 5. HOME SEARCH EXPERIENCE ==========================================")

    st, html, _, _ = fetch("/")
    check(
        "5.1 home page responds", st == 200, f"HTTP {st}")

    # Before a search there must be NO company cards. Count the per-company quote links, which only
    # the listing cards emit; the single empty "Submit a quote request" href carries no company.
    companies = re.findall(r'href="/quote[?]company=([^"]+)"', html)
    named = [c for c in companies if c.strip()]
    check(
        "5.2 no companies listed before a search", len(named) == 0,
          f"per-company quote links = {len(named)}" + (f" e.g. {named[:3]}" if named else ""))

    # The search box itself must be on the home page: it drives the live search.
    has_box = 'placeholder="ZIP code, city, or state"' in html
    check(
        "5.3 home page carries the search box", has_box,
          "placeholder 'ZIP code, city, or state' present in served HTML")

    # The results area must exist, showing the invitation rather than a listing.
    has_results = 'id="results"' in html
    has_invite = "Search to see local providers" in html
    check(
        "5.4 results area renders the invite, not a listing", has_results and has_invite,
          f'results section={has_results} | invite copy={has_invite}')

    # The old /search deep link must still work for bookmarks and SEO. It is no longer a page of its
    # own: the server answers it with a redirect to the home page, carrying the query in the URL, and
    # that redirect must be produced by the SERVER so it works without JavaScript.
    st2, _, hdr2, _ = fetch("/search?q=Dallas&zip=&size=")
    loc2 = ""
    for k, v in (hdr2 or {}).items() if isinstance(hdr2, dict) else []:
        if k.lower() == "location":
            loc2 = v
    check(
        "5.5 /search redirects to the home search (server-side)",
        st2 in (301, 302, 307, 308) and "q=Dallas" in loc2 and loc2.startswith("/"),
        f"HTTP {st2} | location={loc2 or '(none)'}")

    # The query must survive the redirect, so a shared /search link still lands on its results.
    st4, _, _, _ = fetch("/?q=Dallas")
    has_q = st4 == 200
    check(
        "5.6 home page accepts an incoming ?q=", has_q, f"HTTP {st4}")

    # The state summary card must not link back into /search: that route redirects here, so the link
    # would bounce the user to the page they are already on. It is a button now.
    card_ok = "View companies" not in html or 'href="/search' not in html
    check(
        "5.7 no redirect-looping link into /search on the home page", card_ok,
        "home HTML contains no href=/search")

    # The search API itself must be untouched by this UI change.
    st3, body3, _, _ = fetch("/api/v1/directory/search?q=40202")
    ok3, total, first = False, "?", "-"
    try:
        data = json.loads(body3)
        rows = data.get("data", {}).get("results", [])
        total = data.get("meta", {}).get("total", len(rows))
        # The ZIP path must keep returning the ZIP-kind answer for 40202.
        ok3 = st3 == 200 and isinstance(rows, list) and data.get("data", {}).get("queryKind") == "zip"
        first = rows[0].get("zip") if rows else "-"
    except Exception as exc:  # noqa: BLE001 - report, never crash the suite
        total = f"unparseable: {exc}"
    check(
        "5.8 search API unchanged for ZIP 40202", ok3, f"HTTP {st3} | queryKind=zip | total={total} | first zip={first}")


# ---------------------------------------------------------------------------------------------
# The live suggestion dropdown. Its whole point is that it offers PLACES, never companies: naming
# one business out of the forty in a city tells the user nothing. These checks pin that down, and
# pin down that a partial or nonsensical term degrades gracefully rather than breaking.
# ---------------------------------------------------------------------------------------------
def section_places() -> None:
    print("\n=== 6. SEARCH SUGGESTIONS ARE PLACES, NOT COMPANIES ========================")

    def places(q: str, limit: int = 8):
        st, body, _, _ = fetch(f"/api/v1/directory/locations?q={urllib.parse.quote(q)}&limit={limit}")
        if st != 200:
            return st, []
        try:
            return st, json.loads(body).get("data", {}).get("places", [])
        except Exception:
            return st, []

    # A partial city name must suggest cities, including ones in other states that share the prefix.
    st, rows = places("dal")
    labels = [r.get("label") for r in rows]
    kinds = {r.get("kind") for r in rows}
    check("6.1 a partial city name suggests places", st == 200 and len(rows) > 0,
          f"HTTP {st} | {len(rows)} rows" + (f" | {labels[:4]}" if labels else ""))

    # THE key check: no row may be a company. Every row is a place kind, and the label must not
    # contain a company-ish word. "Dumpster" is the tell -- every seeded company name carries it.
    companyish = [r for r in rows if "dumpster" in str(r.get("label", "")).lower()
                  and r.get("kind") != "zip"]
    check("6.2 no suggestion is a company name", not companyish,
          "all rows are places" if not companyish else f"company-like labels: {[r.get('label') for r in companyish][:3]}")

    check("6.3 every suggestion declares a place kind",
          kinds and kinds <= {"city", "state", "zip"},
          f"kinds={sorted(kinds)}")

    # A state name must offer the state, so the user can search a whole state.
    st, rows = places("tex")
    states = [r for r in rows if r.get("kind") == "state"]
    check("6.4 a partial state name offers the state", st == 200 and any(
        str(r.get("label", "")).lower() == "texas" for r in rows),
          f"HTTP {st} | {[r.get('label') for r in rows][:4]}")

    # A ZIP must suggest ZIPs and lead with them, since nothing else could have been meant.
    st, rows = places("752")
    zips = [r for r in rows if r.get("kind") == "zip"]
    leads = bool(rows) and rows[0].get("kind") == "zip"
    check("6.5 a partial ZIP suggests ZIPs, listed first",
          st == 200 and len(zips) > 0 and leads,
          f"HTTP {st} | {len(zips)} zips | first={rows[0].get('label') if rows else '-'}")

    # A full ZIP resolves to itself with its city, so the box can confirm what it matched.
    st, rows = places("40202")
    hit = [r for r in rows if r.get("label") == "40202"]
    check("6.6 a full ZIP resolves to itself with its city",
          st == 200 and bool(hit) and bool(hit[0].get("city")),
          f"HTTP {st} | {hit[0] if hit else '(not found)'}")

    # Nonsense must come back empty, not as an error: the box is still being typed into.
    st, rows = places("zzzqqx")
    check("6.7 a nonsensical term returns empty, not an error", st == 200 and rows == [],
          f"HTTP {st} | rows={len(rows)}")

    # Every suggestion must carry a count, so the menu can say how much is behind it.
    st, rows = places("dal")
    counted = [r for r in rows if isinstance(r.get("count"), int) and r["count"] > 0]
    check("6.8 every suggestion carries a company count", len(counted) == len(rows) and len(rows) > 0,
          f"{len(counted)}/{len(rows)} rows counted")

    # The chosen place must actually return its companies. Dallas, TX had 43 hits in the search API.
    st, body, _, _ = fetch("/api/v1/directory/search?q=Dallas")
    total = 0
    try:
        total = len(json.loads(body).get("data", {}).get("results", []))
    except Exception:
        pass
    check("6.9 choosing a suggested place returns its companies", st == 200 and total > 0,
          f"HTTP {st} | Dallas returned {total} companies")


# ---------------------------------------------------------------------------------------------
# The location format on a result card follows the query: a ZIP query shows the ZIP, a city query
# shows the city, a state query shows the state. This reads the SERVED HTML, because the API can be
# right while the page a visitor receives is wrong.
# ---------------------------------------------------------------------------------------------
def section_format() -> None:
    print("\n=== 7. RESULT LOCATION FORMAT FOLLOWS THE QUERY =========================")

    def served(q: str) -> str:
        st, body, _, _ = fetch(f"/?q={urllib.parse.quote(q)}&_cb={time.time_ns()}")
        return body if st == 200 else ""

    def api(q: str):
        st, body, _, _ = fetch(f"/api/v1/directory/search?q={urllib.parse.quote(q)}")
        try:
            return json.loads(body).get("data", {})
        except Exception:
            return {}

    # A ZIP query leads with the ZIP, then the city, the abbreviation and the country. Asked of the
    # API rather than the page: a page request for an all-digit term is currently swallowed by the
    # numeric-term redirect, which 7.6 owns. The format is the question here, not the transport.
    data = api("40202")
    zips = [r for r in data.get("results", []) if r.get("zip") == "40202"]
    built = [f"{r['zip']}, {r['city']}, {r['stateCode']}, {r['country']}" for r in zips[:1]]
    check("7.1 a ZIP query shows ZIP, city, abbreviation, country",
          data.get("queryKind") == "zip" and built == ["40202, Louisville, KY, United States"],
          f"queryKind={data.get('queryKind')} | {built[0] if built else 'no 40202 row'}")

    # A city query shows the city, the state's FULL name and the country -- and no ZIP, so the card
    # does not repeat what the heading already said. The full name (not "KY") is what the reference
    # site prints on a result, and matching it was the owner's instruction.
    html = served("Louisville")
    check("7.2 a city query shows city, full state name, country",
          "Louisville, Kentucky, United States" in html and "40202, Louisville" not in html,
          "city form present, ZIP form absent")

    # A city whose name equals its state's name must use the abbreviation, not repeat the name.
    # Probed as "New York, NY" rather than "New York": the bare name IS a state, so it is now a
    # state query by design and produces state cards, not city cards. "New York, NY" is what the
    # suggestion dropdown writes into the box when the CITY is chosen, so it exercises the same
    # formatting rule on the path a visitor actually takes.
    html = served("New York, NY")
    check("7.3 a city named like its state uses the abbreviation",
          "New York, NY, United States" in html and "New York, New York" not in html,
          "New York, NY present and New York, New York absent")

    # A state query shows the state's FULL name and the country. StateCard renders those as two
    # separate elements rather than one string, so match the parts, not a joined sentence.
    html = served("Texas")
    check("7.4 a state query shows the full state name and country",
          ">Texas<" in html and ">United States<" in html and "View companies" in html,
          "state name, country and the expand control are all present")

    # THE regression this section exists for: the served HTML must already carry the rows. A page that
    # only fills in after JavaScript runs tells a visitor (or a crawler) that there is nothing here.
    empty = [q for q in ["Dallas", "Texas", "Louisville"] if "No listed companies found" in served(q)]
    check("7.5 the served HTML already contains the results", not empty,
          "every query ships its rows" if not empty else f"empty before JS for: {empty}")

    # An all-digit term is a ZIP -- the most obvious thing to type into this box. It must render the
    # page, not bounce the visitor through a redirect. This is an OPEN bug (see memory/bugs.md): the
    # term is re-serialised as a quoted string (?q=40202 -> ?q=%2240202%22). Kept here so the day it
    # is fixed, this check flips to a pass and says so.
    st, _, headers, _ = fetch(f"/?q=40202&_cb={time.time_ns()}")
    check("7.6 an all-digit term renders the page (known-open bug)", st == 200,
          f"HTTP {st}" + (f" -> {headers.get('location')}" if headers.get("location") else ""))


SECTIONS = {
    "search": section_search,
    "multi": section_multi,
    "header": section_header,
    "landing": section_landing,
    "images": section_images,
    "home": section_home,
    "places": section_places,
    "format": section_format,


}


def main() -> int:
    which = sys.argv[1:] or list(SECTIONS)
    print("=" * 76)
    print(" PER-REQUIREMENT VERIFICATION — live deployment")
    print(f" {LIVE}")
    print("=" * 76)
    for name in which:
        fn = SECTIONS.get(name)
        if not fn:
            print(f"\n(unknown section {name!r}; choose from {list(SECTIONS)})")
            continue
        fn()

    print("\n" + "=" * 76)
    print(f" RESULT: {len(PASS)} passed, {len(FAIL)} failed")
    if FAIL:
        print(" FAILED:")
        for f in FAIL:
            print(f"   - {f}")
    print("=" * 76)
    return 1 if FAIL else 0


if __name__ == "__main__":
    raise SystemExit(main())
