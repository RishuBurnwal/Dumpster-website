"""Dump structure (headings, paragraph text, images, section classes) of reference and local pages.

Output goes to memory/page-compare/ref-*.txt and local-*.txt for side-by-side reading.
Reference text is for comparison only; it is never copied into the site.
"""
import re
import subprocess
import sys
from html import unescape
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "memory" / "page-compare"
OUT.mkdir(parents=True, exist_ok=True)

REF = "https://rentyourdumpster.com"
LOCAL = "http://127.0.0.1:8080"

PAGES = [
    ("about", "/about/", "/about"),
    ("contact", "/contact/", "/contact"),
    ("faq", "/faq/", "/faqs"),
    ("privacy", "/privacy/", "/privacy"),
    ("terms", "/terms/", "/terms"),
    ("prohibited-materials", "/prohibited-materials/", "/prohibited-materials"),
    ("prices", "/dumpster-rental-prices/", "/dumpster-rental-prices"),
    ("guides", "/guides/", "/guides"),
    ("guides-capacity", "/guides/capacity/", "/guides/capacity"),
    ("guides-materials", "/guides/materials/", "/guides/materials"),
    ("guides-permits", "/guides/permits/", "/guides/permits"),
    ("guides-weight", "/guides/weight/", "/guides/weight"),
    ("services", "/services/", "/services"),
    ("sizes", "/dumpster-sizes/", "/dumpster-sizes"),
    ("accessibility", "/accessibility/", "/accessibility"),
    ("privacy-request", "/privacy-request/", "/privacy/request"),
    ("privacy-settings", "/privacy-settings/", "/privacy"),
]


def fetch(url):
    r = subprocess.run(
        ["curl.exe", "-sSL", "-m", "40", "-A", "Mozilla/5.0", "-w", "\n__HTTP__%{http_code}", url],
        capture_output=True,
    )
    body = r.stdout.decode("utf-8", "replace")
    code = body.rsplit("__HTTP__", 1)[-1].strip()
    return body.rsplit("__HTTP__", 1)[0], code


def main_html(html):
    m = re.search(r"<main\b.*?</main>", html, re.S | re.I)
    return m.group(0) if m else html


def clean(s):
    s = re.sub(r"<script\b.*?</script>|<style\b.*?</style>|<svg\b.*?</svg>", "", s, flags=re.S | re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", unescape(s)).strip()


def summarise(html):
    main = main_html(html)
    lines = []
    for m in re.finditer(r"<(h[1-4]|p|li|summary|a class=\"[^\"]*btn[^\"]*\"|img)\b([^>]*)>(.*?)(?=<(?:h[1-4]|p|li|summary|img|/main)\b|$)", main, re.S | re.I):
        tag, attrs, inner = m.group(1).lower(), m.group(2), m.group(3)
        if tag == "img":
            src = re.search(r'(?:data-src|src)="([^"]+)"', attrs)
            alt = re.search(r'alt="([^"]*)"', attrs)
            if src:
                lines.append(f"[IMG] {src.group(1)} | alt={alt.group(1) if alt else ''}")
            continue
        text = clean(inner)
        if text:
            lines.append(f"[{tag}] {text[:400]}")
    sections = re.findall(r"<(?:section|nav|aside|div)\b[^>]*class=\"([^\"]+)\"", main)
    seen = []
    for s in sections:
        c = s.split()[0]
        if c not in seen:
            seen.append(c)
    return lines, seen[:60], len(clean(main).split())


def dump(prefix, base, key, path):
    html, code = fetch(base + path)
    lines, classes, words = summarise(html)
    out = [f"URL {base + path}  HTTP {code}  words={words}", "CLASSES " + ", ".join(classes), ""]
    out += lines
    (OUT / f"{prefix}-{key}.txt").write_text("\n".join(out), encoding="utf-8")
    return code, words


def run():
    only = set(sys.argv[1:])
    for key, ref_path, local_path in PAGES:
        if only and key not in only:
            continue
        rc, rw = dump("ref", REF, key, ref_path)
        lc, lw = dump("local", LOCAL, key, local_path)
        print(f"{key:22s} ref {rc} {rw:5d} words | local {lc} {lw:5d} words")


run()
