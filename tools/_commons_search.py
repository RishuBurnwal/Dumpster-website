import json
import re
import subprocess
import sys
import urllib.parse

API = "https://commons.wikimedia.org/w/api.php"


def api(params):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"})
    r = subprocess.run(["curl.exe", "-sS", "-m", "40", "-A", "YardRelayResearch/1.0", url], capture_output=True)
    return json.loads(r.stdout.decode("utf-8", "replace"))


def search(term, limit=14):
    data = api({
        "action": "query",
        "generator": "search",
        "gsrsearch": term + " filetype:bitmap",
        "gsrnamespace": "6",
        "gsrlimit": str(limit),
        "prop": "imageinfo",
        "iiprop": "url|size|extmetadata",
        "iiurlwidth": "900",
    })
    rows = []
    for page in data.get("query", {}).get("pages", []):
        info = (page.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata", {})
        lic = meta.get("LicenseShortName", {}).get("value", "?")
        desc = re.sub(r"<[^>]+>", "", meta.get("ImageDescription", {}).get("value", ""))[:110]
        rows.append((page["title"], info.get("width"), info.get("height"), lic, desc, info.get("thumburl")))
    return rows


for term in sys.argv[1:]:
    print("== ", term)
    for title, w, h, lic, desc, thumb in search(term):
        print(f"{title} | {w}x{h} | {lic} | {desc}")
