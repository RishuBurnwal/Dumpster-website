# Yard Relay

Yard Relay is a request-and-referral site for dumpster quotes. Visitors compare sizes, look up a city, and send a quote request to a listed local provider. Yard Relay is not a dumpster rental company, and it does not take payment on the site.

**Live site:** [https://phpstack-1319127-6601440.cloudwaysapps.com/](https://phpstack-1319127-6601440.cloudwaysapps.com/)

## Stack

- [TanStack Start](https://tanstack.com/start) with React 19 and file-based routes
- Vite and Nitro (`node-server`)
- Tailwind CSS 4
- MySQL (Cloudways in production; MariaDB-compatible)
- TypeScript

Public copy, sizes, services, and guides live in `src/lib/site-data.ts`. That file is the seam for a future API. Shared page pieces live in `src/components/site`.

## Run it locally

Requirements: Node.js 22+, npm, and Python 3.

```sh
npm install
copy .env.example .env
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
| `python -X utf8 main.py --only deploy` | Build and publish to the live host |

When this machine cannot reach the production database, `main.py` skips the remote database steps and still starts the local site. Directory pages then read the live directory API, with `src/lib/directory-counts.json` as the last resort for state city counts.

Fill `.env` from `.env.example`. Real values stay in `.env` and `.env.local`. Neither file is committed.

Quote mail uses `SMTP_*`, `MAIL_FROM`, and `ADMIN_1_EMAIL`, `ADMIN_2_EMAIL`, and so on. A failed send does not fail the lead.

## What the site does

- Home, services, sizes (3, 10, 12, 15, 20, 30, 40, and a 10-yard lowboy), guides, FAQ, contact, and legal pages
- State and city directory under `/dumpster-rental`
- Quote form as the primary call to action. A request stores a lead (`YR-######`) and emails the admins and the customer when SMTP is reachable
- Staff and customer accounts, with separate cookies
- Google Maps embed on place pages

Photos in `public/assets/images` are credited in `public/assets/images/CREDITS.md`.

## Layout

```
src/routes          pages
src/components/site shared public UI
src/lib/site-data.ts  replaceable content
src/server          leads, directory, mail, auth
db/migrations       MySQL schema
db/seeds            synthetic seed data — never run this on production
tools/deploy        pack and publish
main.py             local pipeline
```

## Deploy

Deploy is opt-in. A normal `python main.py` does not publish.

```sh
python -X utf8 main.py --only build
python -X utf8 main.py --only deploy
```

The publish scripts read `SSH_HOST`, `SSH_USER`, and `SSH_PASS` from the environment. Do not put those values in the repo. `tools/deploy/sshgo.py` is a local launcher and is gitignored for that reason.

The live app is served from the Cloudways application at the URL above.
