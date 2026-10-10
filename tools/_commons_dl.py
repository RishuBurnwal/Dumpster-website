import pathlib
import subprocess
import sys
import urllib.parse

OUT = pathlib.Path(r"C:\Users\rishu\AppData\Local\Temp\yr-cand")
OUT.mkdir(exist_ok=True)

for title in sys.argv[1:]:
    name = title.replace("File:", "")
    url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(name) + "?width=900"
    safe = "".join(c if c.isalnum() else "_" for c in name)[:60] + ".jpg"
    dest = OUT / safe
    r = subprocess.run(["curl.exe", "-sSL", "-m", "60", "-A", "YardRelayResearch/1.0", "-o", str(dest), "-w", "%{http_code}", url], capture_output=True)
    print(r.stdout.decode().strip(), dest.stat().st_size if dest.exists() else 0, dest)
