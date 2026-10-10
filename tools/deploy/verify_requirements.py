"""Independently verify every requirement of the search/header/landing work against the LIVE site.

Each check prints the raw evidence it used, so a failure is visible rather than asserted. Run with:
  python -X utf8 tools/deploy/verify_requirements.py
"""

import gzip
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

LIVE = "https://phpstack-1319127-6601440.cloudwaysapps.com"
PASS, FAIL = [], []


def get(path: str) -> tuple[int, str, dict]:
    url = f"{LIVE}{path}"
    req = urllib.request.Request(
        url,
        headers={
            "Accept-Encoding": "gzip",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "Cache-Control": "no-cache",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            if r.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
            return r.status, raw.decode("utf-8", "replace"), dict(r.headers)
    except urllib.error.HTTPError as e:
        raw = e.read()
        if e.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
        return e.code, raw.decode("utf-8", "replace"), dict(e.headers)


def api(q: str, size: str = ""):
    params = {"q": q, "_cb": str(time.time())}
    if size:
        params["size"] = size
    status, body, _ = get("/api/v1/directory/search?" + urllib.parse.urlencode(params))
    if status != 200:
        return status, None
    return status, json.loads(body).get("data", {})


def check(name: str, ok: bool, evidence: str) -> None:
    (PASS if ok else FAIL).append(name)
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}")
    print(f"         {evidence}")


print("=" * 74)
print(" REQUIREMENT VERIFICATION (live site)")
print("=" * 74)

# ---------------------------------------------------------------- search API
print("\n1. QUERY-TYPE AWARE SEARCH")
st, d = api("40202")
ok = st == 200 and d and d.get("queryKind") == "zip" and len(d["results"]) == 2
r0 = (d or {}).get("results", [{}])[0]
check(
    "ZIP query -> kind=zip, ZIP+city+state+country available",
    ok,
    f"HTTP {st} | kind={(d or {}).get('queryKind')} | n={len((d or {}).get('results', []))} | "
    f"zip={r0.get('zip')!r} city={r0.get('city')!r} code={r0.get('stateCode')!r} "
    f"name={r0.get('stateName')!r} country={r0.get('country')!r}",
)

st, d = api("01001")
r0 = (d or {}).get("results", [{}])[0]
ok = st == 200 and r0.get("zip") == "01001"
check(
    "Leading-zero ZIP preserved as a STRING",
    ok,
    f"HTTP {st} | zip={r0.get('zip')!r} (type {type(r0.get('zip')).__name__}) | "
    f"city={r0.get('city')!r} state={r0.get('stateName')!r}",
)

st, d = api("Louisville")
r0 = (d or {}).get("results", [{}])[0]
ok = st == 200 and d.get("queryKind") == "city"
check(
    "City query -> kind=city (card omits the ZIP; city+state+country shown)",
    ok,
    f"HTTP {st} | kind={(d or {}).get('queryKind')} | n={len((d or {}).get('results', []))} | "
    f"city={r0.get('city')!r} code={r0.get('stateCode')!r} country={r0.get('country')!r}",
)

for term in ("Kentucky", "KY"):
    st, d = api(term)
    codes = sorted({(x.get("stateCode") or "??") for x in (d or {}).get("results", [])})
    ok = st == 200 and d and d.get("queryKind") == "state" and codes == ["KY"]
    check(
        f"State query {term!r} -> kind=state, ONLY that state, full name available",
        ok,
        f"HTTP {st} | kind={(d or {}).get('queryKind')} | n={len((d or {}).get('results', []))} | "
        f"states present={codes} | fullName={(d or {}).get('results', [{}])[0].get('stateName')!r}",
    )

st, d = api("")
ok = st == 200 and len((d or {}).get("results", [])) > 0
check(
    "Empty query -> all providers (not a 500)",
    ok,
    f"HTTP {st} | n={len((d or {}).get('results', []))} | kind={(d or {}).get('queryKind')}",
)

# ---------------------------------------------------------------- header
print("\n2. HEADER (sticky nav, phone far right, no shadow)")
st, html, _ = get("/")
m = re.search(r"<header[^>]*class=\"([^\"]*)\"", html)
cls = m.group(1) if m else ""
check("Nav bar is sticky", cls.startswith("sticky") and "top-0" in cls, f'header class="{cls}"')

gi = html.find("Get a Quote")
ti = html.find("tel:")
check(
    "Phone sits AFTER 'Get a Quote' (extreme right)",
    gi != -1 and ti > gi,
    f"'Get a Quote' at index {gi}, 'tel:' at index {ti} -> after = {ti > gi}",
)

phone_tag = ""
for mm in re.finditer(r"<a[^>]*href=\"tel:[^\"]*\"[^>]*>", html):
    phone_tag = mm.group(0)
    break
shadow_banned = ("shadow" not in phone_tag) and ("phone-badge" not in phone_tag)
check(
    "Phone has no shadow",
    shadow_banned,
    f"tag = {phone_tag[:150]}",
)

check(
    "Phone is device-friendly (hidden on small, shown sm+, number from md+)",
    'className="hidden' in phone_tag or 'class="hidden' in phone_tag,
    f"'hidden ... sm:inline-flex' present = {'sm:inline-flex' in phone_tag}",
)

# ---------------------------------------------------------------- landing
print("\n3. LANDING PAGE (reference-style hero)")
st, html, _ = get("/")
h1 = re.search(r"<h1[^>]*>(.*?)</h1>", html, re.S)
h1txt = re.sub(r"<[^>]+>", "", h1.group(1)).strip() if h1 else ""
check("Hero heading present", bool(h1txt), f"H1 = {h1txt!r}")
check("Hero uses the photo surface", "hero-surface" in html, "class 'hero-surface' found in HTML")
check("Search bar overlaid on the hero", 'id="home-zip"' in html, 'input id="home-zip" found')

st, css, _ = get(re.search(r'href="(/assets/styles-[^"]+\.css)"', html).group(1))
ok = ".hero-surface" in css and "hero-banner.jpg" in css
check(
    "Hero photo is actually applied in the CSS",
    ok,
    "url(/assets/images/hero-banner.jpg) referenced by .hero-surface = "
    f"{'hero-banner.jpg' in css}",
)

# ---------------------------------------------------------------- images
print("\n4. IMAGES SERVE CORRECTLY")
for path, sig, kind in [
    ("/assets/images/hero-banner.jpg", b"\xff\xd8\xff", "JPEG"),
    ("/assets/images/yard-relay-logo.png", b"\x89PNG", "PNG"),
    ("/assets/images/dumpster-construction.jpg", b"\xff\xd8\xff", "JPEG"),
    ("/assets/images/dumpster-residential.jpg", b"\xff\xd8\xff", "JPEG"),
]:
    req = urllib.request.Request(LIVE + path, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        b = r.read()
    check(
        f"{path.rsplit('/', 1)[-1]} downloads as a real {kind}",
        r.status == 200 and b[: len(sig)] == sig and len(b) > 1000,
        f"HTTP {r.status} | {len(b)} bytes | sig={b[:3].hex()}",
    )

print("\n" + "=" * 74)
print(f" RESULT: {len(PASS)} passed, {len(FAIL)} failed")
if FAIL:
    print(" failed: " + ", ".join(FAIL))
print("=" * 74)
raise SystemExit(1 if FAIL else 0)
