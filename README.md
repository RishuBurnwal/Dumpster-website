# Yard Relay

Yard Relay is a request-and-referral site for dumpster quotes. Visitors compare sizes,
look up a city, and send a quote request to a listed local provider. Yard Relay is not a
dumpster rental company, and it does not take payment on the site.

**Live site:** [https://phpstack-1319127-6601440.cloudwaysapps.com/](https://phpstack-1319127-6601440.cloudwaysapps.com/)
**Repository:** [github.com/RishuBurnwal/Dumpster-website](https://github.com/RishuBurnwal/Dumpster-website)

## What the site does

- Home, services, sizes (3, 10, 12, 15, 20, 30, 40, and a 10-yard lowboy), guides, FAQ,
  contact, and legal pages
- State and city directory under `/dumpster-rental`
- Quote form as the primary call to action. A request stores a lead (`YR-######`) and
  emails the admins and the customer when SMTP is reachable
- Staff and customer accounts with separate cookies
- Google Maps embed on place pages

Public copy, sizes, services, and guides live in `src/lib/site-data.ts`. That file is the
seam for a future API. Shared page pieces live in `src/components/site`.

## Stack

- [TanStack Start](https://tanstack.com/start) with React 19 and file-based routes
- Vite and Nitro (`node-server`)
- Tailwind CSS 4
- MySQL / MariaDB (MariaDB on the production host)
- TypeScript
- Python 3 for the local pipeline and deploy tooling

## Quick start

Requirements: Node.js 22+, npm, Python 3, and (for the database half) MySQL or MariaDB.

```sh
npm install
copy .env.example .env      # Windows
# cp .env.example .env      # macOS / Linux
python -X utf8 main.py --only check --port 8080
```

The site is then at [http://127.0.0.1:8080/](http://127.0.0.1:8080/).

`npm run dev` starts Vite on its own. `main.py` is the full local pipeline:

```
check → deps → db-check → db-provision → migrate → seed → tests → typecheck → build
```

| Command | What it does |
|---|---|
| `python -X utf8 main.py` | Run the pipeline. Deploy is not included. |
| `python -X utf8 main.py --only tests` | Run one step |
| `python -X utf8 main.py --skip build` | Skip a step |
| `python -X utf8 main.py --port 8080` | Start the dev server on that port |
| `python -X utf8 main.py --list` | Print the step names |
| `python -X utf8 main.py --only build deploy` | Build and publish to the live host |

When this machine cannot reach the production database, `main.py` skips the remote
database steps and still starts the local site. Directory pages then read the live
directory API, with `src/lib/directory-counts.json` as the last resort for state city counts.

## Environment

Copy `.env.example` to `.env` and fill it in. `.env`, `.env.local`, and
`tools/deploy/sshgo.py` are gitignored; real values never enter the repository.

| Variable | Purpose |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` | Database connection |
| `APP_MASTER_KEY` | 64 hex chars. Required at runtime; keep it stable across deploys |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Quote email |
| `ADMIN_1_EMAIL`, `ADMIN_2_EMAIL`, … | Inboxes that receive a new lead |
| `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_PASS` | Deploy target. Only `tools/deploy/sshgo.py` supplies these |

A failed quote email does not fail the lead.

## Project layout

```
src/routes             pages
src/components/site    shared public UI
src/lib/site-data.ts   replaceable content
src/server             leads, directory, mail, auth
db/migrations          MySQL schema
db/seeds               synthetic seed data — never run this on production
tools/deploy           pack and publish
main.py                local pipeline
```

Photos in `public/assets/images` are credited in `public/assets/images/CREDITS.md`.

## Deploy

Deploy is opt-in. A normal `python main.py` does not publish.

```sh
python -X utf8 main.py --only build deploy
```

The deploy step packs `.output/`, uploads the tarball over SSH, restarts the Node SSR
process, purges the Varnish cache, and verifies the live responses. The SSH password is
read from the environment by `tools/deploy/sshgo.py`, which is a local launcher and is
gitignored. Copy `tools/deploy/sshgo.example.py` to `tools/deploy/sshgo.py` and fill in
your own values to deploy. No script in the repository contains a real credential.

The live app is served from the Cloudways application at the URL above.

## Security notes

- Never commit `.env`, `.env.local`, or `tools/deploy/sshgo.py`.
- The deploy scripts read `SSH_HOST`, `SSH_PORT`, `SSH_USER`, and `SSH_PASS` from the
  environment; only the gitignored launcher holds real values.
- The first-run admin account is created once, only while no active administrator exists.
  Change its password immediately after the first sign-in.
- `db/seeds` is synthetic sample data. Do not run it against production.
