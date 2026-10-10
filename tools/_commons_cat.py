import json
import re
import subprocess
import sys
import time
import urllib.parse

API = "https://commons.wikimedia.org/w/api.php"


def api(params):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"})
    for _ in range(3):
        r = subprocess.run(["curl.exe", "-sS", "-m", "40", "-A", "YardRelayResearch/1.0", url], capture_output=True)
        try:
            return json.loads(r.stdout.decode("utf-8", "replace"))
        except json.JSONDecodeError:
            time.sleep(2)
    return {}


def members(cat):
    data = api({
        "action": "query",
        "generator": "categorymembers",
        "gcmtitle": cat,
        "gcmtype": "file",
        "gcmlimit": "60",
        "prop": "imageinfo",
        "iiprop": "size|extmetadata",
    })
    for page in data.get("query", {}).get("pages", []):
        info = (page.get("imageinfo") or [{}])[0]
        meta = info.get("extmetadata", {})
        lic = meta.get("LicenseShortName", {}).get("value", "?")
        desc = re.sub(r"<[^>]+>", "", meta.get("ImageDescription", {}).get("value", ""))[:90].replace("\n", " ")
        print(f"{page['title']} | {info.get('width')}x{info.get('height')} | {lic} | {desc}")


for cat in sys.argv[1:]:
    print("== ", cat)
    members(cat)
