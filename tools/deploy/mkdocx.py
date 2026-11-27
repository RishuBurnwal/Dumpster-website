"""Generate the full deployment handover DOCX.

Everything in the document was verified on 2026-09-26 against the live server and the local repo; the
numbers (byte counts, hashes, versions, port lists) come from tools/deploy/collectfacts.py output.
"""
import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(r"C:\Users\rishu\Desktop\Dumpster")
OUT = ROOT / "Docs" / "Deployment-Handover.docx"
URL = "phpstack-1319127-6601440.cloudwaysapps.com"

doc = Document()

# ---- base styles ----------------------------------------------------------
normal = doc.styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(10.5)
for style_name in ("Heading 1", "Heading 2", "Heading 3"):
    st = doc.styles[style_name]
    st.font.color.rgb = RGBColor(0x1A, 0x1A, 0x1A)
    st.font.name = "Calibri"

MONO = "Consolas"


def h(text, level=1):
    doc.add_heading(text, level=level)


def p(text="", bold=False, italic=False, size=None):
    par = doc.add_paragraph()
    run = par.add_run(text)
    run.bold = bold
    run.italic = italic
    if size:
        run.font.size = Pt(size)
    return par


def bullet(text, level=0):
    return doc.add_paragraph(text, style="List Bullet" if level == 0 else "List Bullet 2")


def numbered(text):
    return doc.add_paragraph(text, style="List Number")


def code(text):
    """Monospaced block with a light grey background so commands are unmistakable."""
    par = doc.add_paragraph()
    par.paragraph_format.left_indent = Pt(14)
    par.paragraph_format.space_before = Pt(4)
    par.paragraph_format.space_after = Pt(8)
    run = par.add_run(text)
    run.font.name = MONO
    run.font.size = Pt(9)
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:fill"), "F2F2F2")
    par._p.get_or_add_pPr().append(shd)
    return par


def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Light Grid Accent 1"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, head in enumerate(headers):
        cell = t.rows[0].cells[i]
        cell.text = ""
        run = cell.paragraphs[0].add_run(head)
        run.bold = True
        run.font.size = Pt(9.5)
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ""
            run = cells[i].paragraphs[0].add_run(str(val))
            run.font.size = Pt(9)
            if i == 0 and len(str(val)) < 40:
                run.font.name = MONO
    if widths:
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Pt(w)
    doc.add_paragraph()
    return t


# ==========================================================================
# TITLE
# ==========================================================================
title = doc.add_heading("HaulMatch — Server Deployment Handover", level=0)
sub = doc.add_paragraph()
sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
r = sub.add_run(f"Live site: https://{URL}/\n"
                "Documented and verified: 26 September 2026\n"
                "Status: LIVE and serving traffic")
r.italic = True
r.font.size = Pt(10)

doc.add_paragraph()

# ==========================================================================
h("1. Executive summary", 1)
p("The TanStack Start application is deployed and live on Cloudways. It is served through a small PHP "
  "front controller, because this app slot is a PHP slot and nginx only ever opens the PHP-FPM door.")
p("Two things about this deployment are unusual and are the cause of most of the difficulty documented "
  "below. Both are explained in full in section 5.")

bullet("The application is compiled locally (Node 24) and the built artifact is uploaded. The server "
       "only runs it (Node 20). Source files are never built on the server.")
bullet("The build runs on Windows but the server is Linux. Native modules must be shipped for the "
       "server's platform, not the build machine's.")

p("End state, measured on the live server:", bold=True)
table(
    ["Check", "Result"],
    [
        ("GET /", "200 — 27,165 bytes"),
        ("GET /about", "200 — 11,845 bytes"),
        ("GET /how-it-works", "200 — 11,445 bytes"),
        ("GET /dumpster-rental", "200 — 11,279 bytes"),
        ("GET /api/v1/auth/me", "401 — correct, authentication required"),
        ("Page title", "HaulMatch — Request Local Dumpster Quotes"),
        ("Node process", "running, port 3000 listening"),
        ("Files deployed", "114 files, 5 MB"),
    ],
    widths=[190, 280],
)

# ==========================================================================
h("2. Scope rules — which folder may be touched", 1)
p("This is the single most important constraint. The host at your-server-host runs several live "
  "customer websites. Three of them are production sites that have nothing to do with this project.")

h("2.1 The only folder you may write to", 2)
code("/home/1319127.cloudwaysapps.com/msscjqwszv/public_html/")

h("2.2 Never touch these", 2)
table(
    ["Path", "Why it must not be touched"],
    [
        (".../ccyfuqzvfj/", "A different live application"),
        (".../hhebenzcms/", "A different live application"),
        (".../pnrnggsdug/", "A LIVE WooCommerce store — production, real orders"),
        (".../msscjqwszv/logs/", "Shared log directory; chmod/find here can break log writing"),
        (".../msscjqwszv/tmp/", "Shared temp directory used by other app processes"),
        (".../msscjqwszv/conf/", "Server configuration, owned by root"),
        (".../msscjqwszv/ssl/", "TLS certificates, owned by root"),
        (".../msscjqwszv/private_html/", "Cloudways-managed private document root"),
    ],
    widths=[190, 280],
)

p("Verified after deployment: the modification times of ccyfuqzvfj, hhebenzcms and pnrnggsdug were "
  "unchanged, confirming nothing outside the permitted folder was written.", italic=True)

h("2.3 A trap worth calling out", 2)
p("Never run find or chmod across */logs or */tmp. Those directories are shared with the running "
  "WooCommerce and other live sites. A recursive permission change there can take a production store "
  "offline. This was deliberately avoided throughout.")

# ==========================================================================
h("3. Connection and access details", 1)
h("3.1 SSH", 2)
table(
    ["Item", "Value"],
    [
        ("Host", "(set via SSH_HOST)"),
        ("Port", "22"),
        ("User", "(set via SSH_USER)"),
        ("Shell", "/bin/bash"),
    ],
    widths=[120, 350],
)
p("SSH is the only administrative way in on this host. The Cloudways panel is not required for "
  "deployment, and nginx configuration cannot be edited by this user.")

h("3.2 SFTP is chrooted — an important gotcha", 2)
p("SFTP logins are jailed to the home directory. Absolute paths that work fine over SSH fail over SFTP.")
table(
    ["Context", "Path form", "Example"],
    [
        ("SFTP upload", "Relative", "applications/msscjqwszv/public_html/index.php"),
        ("SSH command", "Absolute", "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"),
    ],
    widths=[110, 80, 280],
)
p("Using an absolute path over SFTP fails with ENOENT, which looks like a missing file rather than a "
  "chroot restriction. Also note the real path behind /home/master/applications is "
  "/home/1319127.cloudwaysapps.com.", italic=True)

h("3.3 Where secrets live", 2)
bullet("Credentials are supplied to scripts through environment variables (SSH_HOST, SSH_PORT, "
       "SSH_USER, SSH_PASS) by tools/deploy/sshgo.py. They are never written into a script or a log.")
bullet("The server's own secrets live only in public_html/.env (mode 644) and were never copied back "
       "to the development machine.")
bullet(".env is gitignored. No secret is reproduced anywhere in this document.")

# ==========================================================================
h("4. What was deployed, and what was created", 1)
h("4.1 Final layout inside public_html/", 2)
table(
    ["Path", "Size", "Purpose"],
    [
        ("index.php", "8,179 B", "PHP front controller — starts Node and proxies to it"),
        (".env", "853 B", "Runtime configuration and secrets"),
        ("deploy.json", "115 B", "Build metadata (timestamp, file counts, preset)"),
        ("_cloudways-index-php.original", "36,019 B", "The stock Cloudways index.php, renamed as a rollback copy"),
        ("public/", "32 files", "Static assets: CSS, JS chunks, favicon, robots.txt"),
        ("server/", "72 files", "Node SSR bundle (index.mjs, _libs/, _ssr/, _chunks/)"),
        ("server/node_modules/", "6 files", "Argon2 native bindings for both platforms"),
    ],
    widths=[190, 80, 200],
)

h("4.2 Files created during this work — local repository", 2)
table(
    ["File", "What it does"],
    [
        ("tools/deploy/front-controller.php", "Source of the PHP front controller deployed as index.php"),
        ("tools/deploy/pack.py", "Builds the upload tarball; injects the Linux argon2 binding"),
        ("tools/deploy/push.py", "Scoped upload into public_html/ only"),
        ("tools/deploy/purge.py", "Purges the Varnish cache for this host"),
        ("tools/deploy/sshgo.py", "Runs any deploy script with SSH credentials in the environment"),
        ("tools/deploy/replica.py", "Rebuilds the offline replica and verifies every file hash"),
        ("tools/deploy/verifyreplica.py", "Runs the replica locally and compares it with the live site"),
        ("tools/deploy/finalcheck.py", "Closing gate: replica, process, live URLs, scope, hygiene"),
        ("tools/deploy/manifest.py", "Writes the deployed file manifest with SHA-256 hashes"),
        ("tools/deploy/setenv.py", "Installs the required runtime keys into the server .env"),
        ("_replica/", "Byte-identical offline copy of the deployed app code"),
        ("_replica/README-REPLICA.md", "How the production layout works and how to run it locally"),
        ("_replica/HOW-TO-UPDATE.md", "Update procedure for the live site"),
        ("memory/deployed-state.md", "Live reference sheet: targets, flow, invariants"),
        ("memory/deployed-manifest.txt", "SHA-256 of every deployed file"),
        ("Docs/Deployment-Handover.docx", "This document"),
    ],
    widths=[200, 270],
)

h("4.3 Note on the replica", 2)
p("_replica/public_html/ is a byte-identical copy of the deployed application: 106 of 106 file hashes "
  "match. The three deliberate exclusions are .env (contains secrets), deploy.json (build metadata) "
  "and server/node_modules (platform-native binaries pulled in by the packer).")
p("It does not merely look the same — it behaves the same. Running it locally and comparing with the "
  "live server produced identical status codes and identical byte counts for every page, including "
  "/ at 27,165 bytes on both sides.")

# ==========================================================================
h("5. Why the deployment looks like this", 1)

h("5.1 Why a PHP front controller at all", 2)
p("This application slot is a PHP slot. nginx is configured with "
  "fastcgi_pass unix:/var/run/fpm-cloudways.sock, and the SSH user cannot edit nginx configuration. "
  "PHP is therefore the only door nginx already opens.")
p("The application itself still runs in its real Node runtime. The PHP file is a thin bridge: it reads "
  ".env, starts the Node server if it is not already running, and reverse-proxies the request to it. "
  "Nothing about the application is rewritten in PHP.")

h("5.2 Why the build happens locally", 2)
table(
    ["", "Build machine (local)", "Server"],
    [
        ("Node", "v24.12.0", "v20.5.1"),
        ("npm", "11.6.2", "9.8.0"),
        ("Python", "3.14.0", "3.11.2"),
        ("PHP", "—", "8.3.33"),
    ],
    widths=[90, 190, 190],
)
p("Running npm run build on the server was rejected deliberately. The server has Node 20 while the "
  "toolchain expects Node 24, so the build is built locally and only the artifact is shipped. This is "
  "why source files cannot simply be copied to the server and expected to run.")

h("5.3 Why native bindings must be shipped for Linux", 2)
p("Argon2 is a native module. npm installs only the binding matching the machine doing the install — "
  "on Windows that is @node-rs/argon2-win32-x64-msvc. Uploading such a build to Linux produces a "
  "server where every dynamic page returns HTTP 500 while static files still return 200, because the "
  "static path never touches argon2.")
p("The Linux binding (@node-rs/argon2-linux-x64-gnu) is therefore packed into the artifact. Using "
  "npm install --os=linux was rejected because it evicts rolldown's win32 binding and breaks the local "
  "build toolchain. npm pack is used instead.")

# ==========================================================================
h("6. How to deploy — step by step", 1)

h("6.1 Normal path: one command (recommended)", 2)
p("From the repository root:")
code("python main.py --only deploy")
p("This runs: build → pack → upload → Varnish purge. It is the safe, repeatable path.")
p("The deploy step is deliberately opt-in. A plain python main.py does not deploy, so a routine "
  "pipeline run can never publish to a public URL by accident.", italic=True)

h("6.2 Why the purge step is not optional", 2)
p("Varnish sits in front of nginx, listening on port 8080. It caches by host plus URL. A deploy "
  "changes files on disk but not the URL, so without a purge the browser keeps receiving the previous "
  "response. During this work that produced a convincing illusion of a failed deployment: the live URL "
  "returned the old Cloudways landing page while the origin was already serving the new application "
  "correctly.")

h("6.3 Manual equivalent", 2)
code("npm run build\n"
     "python tools\\deploy\\pack.py\n"
     "python tools\\deploy\\push.py\n"
     "python tools\\deploy\\purge.py")
p("To run the individual tools directly, wrap them so the SSH credentials are present:")
code("python tools\\deploy\\sshgo.py tools\\deploy\\purge.py")

h("6.4 Verifying a deploy", 2)
code("python tools\\deploy\\sshgo.py tools\\deploy\\finalcheck.py")
p("This confirms, in one pass: the replica is still byte-identical, the Node process is alive, all "
  "five live URLs answer correctly, no sibling directory was modified, and the repository is clean.")

h("6.5 Rolling back", 2)
p("The stock Cloudways index.php was renamed rather than deleted, so rollback is a two-step, "
  "reversible operation on the server:")
code("cd /home/1319127.cloudwaysapps.com/msscjqwszv/public_html\n"
     "cp index.php index.php.app-bridge        # keep the bridge\n"
     "cp _cloudways-index-php.original index.php")
p("To go live again, copy index.php.app-bridge back over index.php.")

# ==========================================================================
h("7. How it actually runs", 1)
p("The request path in production:")
code("browser\n"
     "  -> Varnish          (port 8080, caches by host + URL)\n"
     "  -> nginx            (ports 80 / 443)\n"
     "       fastcgi_pass unix:/var/run/fpm-cloudways.sock\n"
     "  -> PHP-FPM  ->  public_html/index.php   (front controller)\n"
     "        reads .env\n"
     "        starts `node server/index.mjs` once (flock-guarded, setsid + nohup)\n"
     "        curl http://127.0.0.1:3000<uri>        <-- LOOPBACK ONLY\n"
     "  -> Node SSR (TanStack Start)\n"
     "  -> MariaDB 10.11.19 on 127.0.0.1:3306")

h("7.1 Ports observed on the host", 2)
table(
    ["Port", "Binding", "Role"],
    [
        ("80", "0.0.0.0", "nginx HTTP"),
        ("443", "0.0.0.0", "nginx HTTPS"),
        ("8080", "0.0.0.0", "Varnish — the cache in front of everything"),
        ("8082", "0.0.0.0", "nginx HTTPS (origin side)"),
        ("8086", "0.0.0.0", "nginx HTTP (origin side) — used for isolated testing"),
        ("6082", "127.0.0.1", "Varnish admin interface"),
        ("3000", "*", "Node SSR application"),
    ],
    widths=[70, 110, 290],
)

h("7.2 The two invariants that must not be changed", 2)
p("These two are the difference between a working site and a site that times out or returns blank "
  "500s. Both were discovered the hard way.", bold=True)
numbered("The front controller must proxy to 127.0.0.1 on the Node port — never to the public "
         "hostname. Pointing it at the public hostname sends the request back through nginx and "
         "Varnish, which is the very path the controller is already inside. The request then waits on "
         "itself until the 60-second timeout.")
numbered("APP_MASTER_KEY must exist, as 64 hex characters. The application fails closed in production "
         "by design. Without it every request returns HTTP 500 with an empty body and an empty log, "
         "which looks like a crash on startup rather than a configuration error.")

# ==========================================================================
h("8. Expected errors and their solutions (FAQ)", 1)

faqs = [
    ("The live page still shows the old content after a deploy — the files on disk are definitely new.",
     "Varnish is serving a cached copy. Run python tools\\deploy\\purge.py. Varnish caches by host and "
     "URL, so a deploy that changes files but not the URL keeps serving the previous response. This "
     "was the single most confusing problem during this deployment."),

    ("Every page returns HTTP 500 with an empty body and the server log is also empty.",
     "A required environment variable is missing, most often APP_MASTER_KEY. The application fails "
     "closed in production, meaning it refuses to start rather than inventing a key. Generate one and "
     "add it to .env:\n"
     "node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"\n"
     "An empty body together with an empty log is the signature of this class of error — it points at "
     "a thrown-before-logging startup guard, not at a network problem."),

    ("The request hangs for about 60 seconds and then fails with 0 bytes received.",
     "Almost certainly a proxy loop. Confirm the front controller builds its upstream URL from the "
     "loopback address, not from $_SERVER['HTTP_HOST']. A request to the public hostname re-enters "
     "nginx and Varnish and waits on itself."),

    ("Some deployment script fails to find a file that clearly exists over SSH.",
     "SFTP is chrooted to the home directory. Use relative paths for SFTP "
     "(applications/msscjqwszv/...) and absolute paths for shell commands. An absolute path over SFTP "
     "produces ENOENT, which looks like a missing file."),

    ("varnishadm exits with a usage error even though the secret file is correct.",
     "The -n flag is mutually exclusive with -S and -T. Do not combine them. The correct invocation is:\n"
     "/usr/bin/varnishadm -S /etc/varnish/secret -T 127.0.0.1:6082 'ban req.http.host == \"...\"'"),

    ("The Node process is not running, and it keeps dying shortly after being started.",
     "The process was tied to the SSH session and received SIGHUP when the session closed. Launch it "
     "so that it survives, with all three streams redirected and stdin closed:\n"
     "cd <app root> && PORT=3000 NODE_ENV=production setsid nohup node server/index.mjs "
     "> /tmp/dumpster.log 2>&1 < /dev/null &\n"
     "Then verify from a fresh SSH connection, not the one that started it."),

    ("Dynamic pages return 500 but CSS and images load fine.",
     "The Linux native binding for argon2 is missing from the artifact. Static files never touch argon2, "
     "which is why they still work. Check with:\n"
     "ls <app root>/public_html/server/node_modules/@node-rs/\n"
     "Both argon2-linux-x64-gnu and argon2-win32-x64-msvc should be present."),

    ("The whole document body is JSON that says unhandled: true.",
     "That is the application's own error envelope from its server-side handler, not a platform error. "
     "The real cause is written to the log file the launcher redirects to (/tmp/dumpster.log). Read "
     "that file rather than the response body."),

    ("The site is slow on the very first request after a restart.",
     "Expected, and not a fault. There is no process supervisor, so the Node server is started by the "
     "front controller on the first request. That first request pays the startup cost. See section 10 "
     "for how to remove this."),

    ("Varnish reports the ban was accepted, but the correct generation time is not obvious.",
     "Confirm it landed: run the ban.list command and check that your ban appears. If a ban seems to "
     "have no effect, remember that bans are checked against the time they were issued — an entry with "
     "a generation timestamp after a given request will not apply to that request."),

    ("I edited src/ on the server and nothing changed.",
     "Source files are not what runs. The server runs the compiled bundle. Always change the source "
     "locally, rebuild, and deploy the artifact."),

    ("npm install --os=linux was used to fetch the Linux binding locally and now the local build breaks.",
     "That command evicts rolldown's win32 binding, which breaks the local toolchain. Reinstall "
     "normally to repair the development machine, and obtain the Linux binding with npm pack instead."),
]

for i, (q, a) in enumerate(faqs, start=1):
    par = doc.add_paragraph()
    par.paragraph_format.space_before = Pt(8)
    run = par.add_run(f"Q{i}. {q}")
    run.bold = True
    for para_text in a.split("\n"):
        if para_text.strip().startswith(("node -e", "/usr/bin", "cd <", "ls <", "python ", "cp ")):
            code(para_text.strip())
        else:
            par2 = doc.add_paragraph()
            par2.paragraph_format.left_indent = Pt(14)
            par2.add_run(para_text.strip())

# ==========================================================================
h("9. Every problem encountered, and how it was found", 1)
p("Recorded in full because each one cost real time, and several produced a convincing wrong answer "
  "first. Full detail with raw output lives in memory/bugs.md.")

table(
    ["ID", "Problem", "Root cause", "Fix"],
    [
        ("BUG-012", "Production build failed in the nitro environment",
         "The nitro preset defaulted to cloudflare-module, which cannot bundle the native argon2 addon",
         "Set nitro: { preset: \"node-server\" } in vite.config.ts"),
        ("BUG-014", "Every dynamic page returned 500 on the server",
         "The artifact shipped only the Windows argon2 binding; Linux had none",
         "Pack the Linux binding via npm pack and include it in the upload"),
        ("BUG-015", "Deploys had no visible effect on the live site",
         "Varnish cached the response by host and URL",
         "Purge after every deploy; automated as tools/deploy/purge.py"),
        ("BUG-017", "PHP returned the controller's own source text instead of running it",
         "The file's opening bytes were not an unambiguous script start, so PHP emitted it verbatim",
         "Keep <?php as the first five bytes with an executable guard statement immediately after"),
        ("BUG-018", "HTTP 500 with an empty body and an empty log",
         "APP_MASTER_KEY was absent and the application fails closed in production",
         "Generate a 64-hex key on the host and add it to .env"),
        ("BUG-019", "Origin requests timed out at 60 seconds with 0 bytes",
         "The front controller proxied to the public hostname, looping the request into itself",
         "Proxy to 127.0.0.1:3000 and forward the real host in a Host header"),
        ("BUG-020", "The Node server disappeared after starting it",
         "The process stayed tied to the SSH session and received SIGHUP when it closed",
         "Launch detached with setsid, nohup and closed stdin"),
    ],
    widths=[62, 130, 150, 140],
)

h("9.1 A theory that was tested and rejected", 2)
p("BUG-016 was recorded as \"Cloudways requires a trailing access code in the URL\". This was wrong and "
  "has been marked as a rejected false positive. The bare URL works correctly. What actually produced "
  "the misleading observation was the Varnish cache still holding the pre-deploy response. The theory "
  "is kept on record, with its disproof, so it is not raised again.")

h("9.2 Two of these were my own mistakes", 2)
bullet("BUG-017 was first written up as a file-permission problem. That was wrong: chmod changed "
       "nothing, and a trivial test file in the same folder executed correctly. The lesson is that a "
       "fix which has no effect proves the diagnosis is wrong.")
bullet("BUG-019 was my own faulty proxy target. It is recorded as such rather than as a platform "
       "limitation.")

# ==========================================================================
h("10. Known limitation — please read", 1)
p("The Node server currently has no process supervisor. It is started on demand by the PHP front "
  "controller and then left detached.", bold=True)
p("What this means in practice:")
bullet("After a server reboot the application is not running until the first visitor arrives. That "
       "request pays the startup cost and may take noticeably longer than usual.")
bullet("If the Node process ever exits unexpectedly, the next request restarts it automatically. The "
       "site self-heals, but with a slow first request.")
bullet("There is no health monitoring and no automatic restart on crash.")
p("The durable fix is to change this application's type to a Node application in the Cloudways panel. "
  "That provides real process management, and once it exists the PHP bridge can be removed entirely, "
  "leaving a simpler architecture with one less moving part.")
p("This requires Cloudways panel access, which is why it was left as a recommendation rather than "
  "being done.", italic=True)

# ==========================================================================
h("11. Database — verified state", 1)
table(
    ["Item", "Value"],
    [
        ("Engine", "MariaDB 10.11.19"),
        ("Host / port", "127.0.0.1:3306 (module listens on loopback)"),
        ("Schema", "msscjqwszv"),
        ("Tables", "34 — matches db/migrations/001_baseline.sql exactly"),
        ("Columns", "310 / 310 verified"),
        ("Foreign keys", "62 / 62 exact"),
        ("Seed reference codes", "12 / 12"),
        ("Charset", "utf8mb4_unicode_ci on all 34 tables"),
    ],
    widths=[150, 320],
)

h("11.1 Reaching the database from a development machine", 2)
p("Port 3306 is closed to the outside by the Cloudways firewall, so it is not directly dialable. Use "
  "one of these two routes.")
p("Run the application on the server (which it already does), or open an SSH tunnel:")
code("ssh -N -L 3306:127.0.0.1:3306 your-ssh-user@your-server-host")
p("Then set DB_HOST=127.0.0.1 in the local .env.")
p("Note the engine is MariaDB, not MySQL 8.4. Backend code must stay MariaDB-compatible. Port 3306 on "
  "the host itself was confirmed open on loopback.", italic=True)

# ==========================================================================
h("12. File deletion review", 1)
p("Every candidate was checked against the running application before removal. The guiding rule: a "
  "file may be deleted only if nothing at runtime reads it.")

h("12.1 Already deleted, and why it was safe", 2)
table(
    ["Removed", "Reason it was safe"],
    [
        ("24 scratch .log files at repo root", "Raw command output from debugging. Reproducible at any "
         "time by re-running the matching tool. Nothing reads them."),
        ("15 one-off probe scripts in tools/deploy/", "Each answered a single diagnostic question that "
         "is now written up in memory/bugs.md. Their questions are closed."),
        ("_deploy.tar.gz at repo root", "Staging tarball left over from packing. The packer creates it "
         "fresh on every run, so a stale copy is only a trap."),
    ],
    widths=[200, 270],
)

h("12.2 Deliberately NOT deleted", 2)
p("These look like candidates but are load-bearing. Removing them would break the live site.")
table(
    ["Kept", "Why it must stay"],
    [
        ("_cloudways-index-php.original (36,019 B)", "The rollback copy. Without it there is no way "
         "back to the stock index.php."),
        ("deploy.json", "Build metadata describing what is deployed."),
        ("server/node_modules/@node-rs/* (both bindings)", "Both are required. index.js chooses one at "
         "runtime based on process.platform. The win32 binding is harmless on Linux and useful if the "
         "artifact is ever run locally."),
        ("Every file under public/ and server/", "This is the running application. Nothing here is "
         "spare."),
        ("memory/*.md and Docs/*", "Project record and specifications."),
        ("_replica/", "The offline reference copy, verified byte-identical to the server."),
    ],
    widths=[200, 270],
)

h("12.3 A note on .env.local and .env.example", 2)
p("A grep shows the deployed SSR bundle mentioning both filenames, which initially looked like a "
  "reason to keep copies. It is not. The bundle only attempts to read them, and the dotenv "
  "implementation explicitly tolerates a missing file (an ENOENT error is not rethrown). Neither file "
  "is present in the deployed directory anyway, and the server boots and serves correctly in that "
  "state — verified directly. .env.example appears only inside an error message string.")
p("Conclusion: neither file is needed on the server, and no deletion is blocked by them.")

h("12.4 On the server", 2)
p("Nothing inside public_html/ was deleted. The staging tarball was removed after unpacking, and "
  "msscjqwszv/tmp/ is empty. There are no stray probe files left behind: a search for __*.php and "
  "*.tar.gz across the app directory returns nothing.")

# ==========================================================================
h("13. Recreating this deployment from scratch", 1)
numbered("Confirm scope. Work only inside msscjqwszv/public_html/. Do not touch sibling directories.")
numbered("Build locally: npm run build. Never build on the server.")
numbered("Ensure vite.config.ts sets nitro: { preset: \"node-server\" }.")
numbered("Pack the artifact, including the Linux argon2 binding obtained via npm pack.")
numbered("Back up the existing index.php by renaming, then upload the front controller as index.php.")
numbered("Write .env with DB settings, the app keys, and the front controller settings.")
numbered("Start the Node server detached, and verify it survives closing the SSH session.")
numbered("Purge Varnish, or the previous response keeps being served.")
numbered("Verify all five URLs and confirm the sibling directories are untouched.")

h("13.1 The .env keys the server expects", 2)
table(
    ["Key", "Purpose"],
    [
        ("DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASS", "Database connection"),
        ("APP_ENV", "Set to production"),
        ("APP_NODE_HOST / APP_NODE_PORT", "Where the front controller proxies to (loopback, 3000)"),
        ("APP_NODE_BIN", "Node binary path, /usr/bin/node"),
        ("APP_PROXY_TIMEOUT", "Proxy timeout in seconds, 60"),
        ("APP_MASTER_KEY", "64 hex characters. Required — the app fails closed without it"),
        ("PII_KEY_REFERENCE", "Key reference for PII envelopes"),
        ("CONTACT_FINGERPRINT_KEY_REFERENCE", "Key reference for contact fingerprinting"),
    ],
    widths=[210, 260],
)
p("Values are never reproduced in documentation. This table lists key names only.", italic=True)

# ==========================================================================
h("14. Verification checklist", 1)
p("Run this after any change. python tools\\deploy\\sshgo.py tools\\deploy\\finalcheck.py performs "
  "most of it automatically.")
for item in [
    "GET / returns 200 and about 27,165 bytes",
    "GET /about, /how-it-works and /dumpster-rental all return 200",
    "GET /api/v1/auth/me returns 401 (this is correct — it means authentication is enforced)",
    "Response headers include x-served-by: php-fpm->node",
    "The Node process is running and port 3000 is listening",
    "The replica still matches the deployed files on every hash",
    "Sibling directories ccyfuqzvfj, hhebenzcms and pnrnggsdug are unmodified",
] :
    bullet(item)

# ==========================================================================
h("15. Summary of key facts", 1)
table(
    ["Item", "Value"],
    [
        ("Live URL", f"https://{URL}/"),
        ("Document root", "/home/1319127.cloudwaysapps.com/msscjqwszv/public_html"),
        ("Server Node / PHP", "v20.5.1 / 8.3.33"),
        ("Local Node / npm", "v24.12.0 / 11.6.2"),
        ("Database", "MariaDB 10.11.19, schema msscjqwszv"),
        ("Deployed size", "114 files, 5 MB"),
        ("Nitro preset", "node-server"),
        ("Deploy command", "python main.py --only deploy"),
        ("Verify command", "python tools\\deploy\\sshgo.py tools\\deploy\\finalcheck.py"),
        ("Purge command", "python tools\\deploy\\purge.py"),
        ("Rollback", "Copy _cloudways-index-php.original over index.php"),
        ("Known gap", "No process supervisor; see section 10"),
    ],
    widths=[150, 320],
)

doc.add_paragraph()
final = doc.add_paragraph()
final.alignment = WD_ALIGN_PARAGRAPH.CENTER
fr = final.add_run("End of document.\n"
                   "All statements verified against the live server on 26 September 2026.")
fr.italic = True
fr.font.size = Pt(9)

OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(str(OUT))
print(f"written: {OUT}")
print(f"size: {OUT.stat().st_size} bytes")
print(f"paragraphs: {len(doc.paragraphs)}, tables: {len(doc.tables)}")
