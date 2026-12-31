# Vibe Code Play

**Vibe it. Code it. Play it.** · [www.vibecodeplay.co.uk](https://www.vibecodeplay.co.uk)

> Early preview, not a launched product. Previously called PlayTinker, then Vibe Build Play. The Fly apps were `playtinker-concept` and `playtinker-concept-staging` until 28 December 2026.

A free place to **play** original browser games, **create** your own with AI as a helper, and **master** real software skills. It's designed with children in mind, especially for getting better at prompting, but it's open to any age.

**The child is the creator. AI is the tool. Learning is the product.**

## What's in this concept

| Page | What it shows |
|---|---|
| `/` | Vision, the three steps (Vibe, Code, Play), Creator's Check, promises |
| `/play` | Game library with eight working games (Hedgehog Hop, Star Catcher, Pop Block Puzzle, Caterpillar Crunch, Moon Post, Puddle Rally, Hover Racer, The Enchanted Forest). Each has **Play**, **Inspect** (real code and explanations) and **Remix** (change settings and see the lines of code they change) |
| `/create` | How creating works, plus a working **Prompt Builder** demo with an explained check report |
| `/studio` | The **Creator Studio**: make and test a real game (see below) |
| `/academy` | The seven levels, XP, and a working **Creator's Check** demo |
| `/build-your-own` | How to build your own projects with **ChatGPT** (images), **Claude** (building), **GitHub** (files) and **Fly.io** (hosting) |
| `/parents` | Free, all ages, parent controls, public sharing with permission, classroom ideas, FAQ |
| `/safety` | Privacy and safety commitments, honest AI use, sandboxing |
| `/about` | Why it exists, status, how to help |

## Run it locally

```bash
npm install
npm run dev        # http://localhost:8080 (auto-reloads)
npm test           # Node's built-in test runner
```

Requires Node 22.13 or later. No AI key is needed. The database (SQLite, built into Node) is kept in memory unless you set `DATA_DIR=./data`.

## Creator Studio (`/studio`)

Pick a starter (Catcher, Runner, Gem Dash, Hover Racer or Blank), then make it your own:

- **Chat with Pip.** Every message gets a prompt score and a tip. Pip's changes are saved as a version automatically.
- **Code view** with Pip's lines highlighted in lilac and your own in orange. You can edit it directly (`Ctrl+Enter` runs, `Ctrl+S` saves).
- **Safe preview** at phone, phone sideways, tablet and desktop sizes, plus full screen.
- **Automatic tests** on every Run, in a hidden second sandbox: runs without errors, draws, animates, keyboard, touch, and stays inside the sandbox.
- **Checks**: the game check record (code + sandbox results + your test plan) with reasoning and a review flag.
- **Upgrades** (Versions tab): five big ready-made features at a time, built in as a new version. They live in `lib/upgrades.js` and need no AI.
- **Test plan**: starter tests, Pip's ideas and your own, each marked Works or Broken.
- **Versions**: see what changed and go back to any version.
- **Technical view**: console, `index.html` view, full check JSON and **Export** (ZIP ready for GitHub Pages).

Projects are saved in the browser (localStorage) only. Nothing is uploaded.

### Turning on AI mode for Pip

Without a key, Pip runs in **practice mode**: it changes the Settings block, explains each section, helps with error messages and suggests tests. To let Pip write real code with Claude, set the key as a Fly secret (never in the code):

```bash
fly secrets set ANTHROPIC_API_KEY=sk-ant-... --app vibe-code-play-staging
fly secrets set ANTHROPIC_API_KEY=sk-ant-... --app vibe-code-play
```

Optional: `PIP_MODEL` (default `claude-sonnet-5-5`) and `PIP_RATE_LIMIT` (requests per 10 minutes per visitor, default 30). Messages that look like they contain personal information are never sent to the AI.

### Costs, limits and the admin portal (`/admin`)

Set the admin password as a Fly secret (12 characters or more). Until then the portal stays closed:

```bash
fly secrets set ADMIN_PASSWORD=... --app vibe-code-play-staging
```

- **Costs:** estimate and real cost of every AI request, spending per day and month. Numbers only: messages, code and replies are never stored.
- **Users:** make accounts (nickname plus a generated sign-in code), pause, give a new code, set a personal daily limit, delete. People sign in at `/sign-in`.
- **Settings:** AI on or off, who can use it (signed-in users by default), dollars per day (default $1), messages per user per day (default 20).

Creators see a job size (small, medium, big) before they send, never money. `lib/costs.js` holds the prices and estimate rules. Update `PRICES` there if Anthropic changes them or you change `PIP_MODEL`; a model that isn't listed is counted at a high price. Estimates correct themselves after 20 real requests.

Data lives on a 1 GB Fly volume (`vcp_data`, mounted at `/data`), which the deploy workflow creates. **Keep each app on one machine:** a second would have its own separate database.

## Branches and deployment

| Branch | Purpose | Deploys to |
|---|---|---|
| `staging` | Work in progress. Test changes here first | Fly app `vibe-code-play-staging` (`fly.staging.toml`) |
| `main` | Live site. Only merge from `staging` once checked | Fly app `vibe-code-play` (`fly.toml`) |

Workflow: branch from `staging`, open a pull request into `staging`, check the staging site, then open a pull request from `staging` into `main`.

### Domain

The address is set by `SITE_HOST` in `server.js`. `vibecodeplay.co.uk` always forwards to `www.vibecodeplay.co.uk`. Any other host (staging, `fly.dev`) sends `X-Robots-Tag: noindex`.

1. Add both certificates, and create the DNS records each command prints:
   ```bash
   fly certs add www.vibecodeplay.co.uk --app vibe-code-play
   fly certs add vibecodeplay.co.uk --app vibe-code-play
   ```
2. Check them with `fly certs check www.vibecodeplay.co.uk --app vibe-code-play`.
3. Once the domain works, forward the old address by adding this under `[env]` in `fly.toml`: `REDIRECT_HOSTS = 'vibe-code-play.fly.dev'`. If you also own `vibebuildplay.co.uk`, add it and its `www` to the same comma-separated list (each needs its own certificate). Studio projects are saved per address, so export any made on the old one first.

### One-time Fly.io setup

1. Install flyctl and sign in: `fly auth login`.
2. Create both apps (names must be unique on Fly; if taken, change `app` in both toml files):
   ```bash
   fly apps create vibe-code-play
   fly apps create vibe-code-play-staging
   ```
3. Create a token that can deploy both apps and add it in GitHub (*Settings → Secrets and variables → Actions*) as `FLY_API_TOKEN`:
   ```bash
   fly tokens create org -x 999999h
   ```
   Copy the whole output, including the `FlyV1 ` prefix.
4. Push to `staging` or `main`. `.github/workflows/fly-deploy.yml` runs the tests, then deploys to the matching app.

Manual deploys: `fly deploy` (production) or `fly deploy --config fly.staging.toml` (staging).

Both apps run in London (`lhr`) on one small shared machine that stops when idle, which keeps costs minimal. Check Fly.io's current pricing and set a spending limit.

## Project structure

```
server.js            Express server: layout, security headers, demo API
layout.html          Shared header/footer
pages/               One HTML fragment per page
lib/checks.js        Prompt Builder and Creator's Check logic (explainable output)
lib/prompt-reader.js Works out the game type, features and gaps in a prompt
lib/pip.js           Pip: Claude gateway (when ANTHROPIC_API_KEY is set) + PII filter + rate limit
lib/costs.js         Cost estimates, real costs and the daily limit
lib/accounts.js      Creator and admin sign-in, managing users
lib/portal.js        /api/account and /api/admin
lib/db.js            SQLite database and settings
lib/pip-demo.js      Pip practice mode (rule-based, same response shape)
lib/game-check.js    Automatic game checks for the Studio
lib/upgrades.js        Ready-made upgrades for the starter games
lib/studio-templates.js, templates/   Starter games
sandbox/runner.html  Safe preview runner (strict CSP, loop guard, automatic tests)
public/js/studio/    Studio front end (editor, versions, zip export)
public/css, js       Styles and small browser scripts (no frameworks)
public/games/        Each game = index.html + game.js; games.json = library metadata
public/img           Artwork (made with ChatGPT), optimised to WebP
public/fonts         Self-hosted Fredoka, Nunito Sans, JetBrains Mono (no Google calls)
test/                Automated tests
Dockerfile, fly.toml Fly.io packaging and config
docs/                Architecture and decisions
```

## Adding a game

1. Create `public/games/<id>/index.html` and `game.js` (copy an existing game).
2. Read remixable settings from `URLSearchParams` at the top of `game.js`.
3. Add an entry to `public/games/games.json` with `params` (Remix sliders) and `explain` (Inspect notes).

Games load in `<iframe sandbox="allow-scripts">`, so they can't access the site, cookies or accounts.

See `docs/ARCHITECTURE.md` for how the real platform will grow from here.

## Adding a game to the library

Each game lives in `public/games/<id>/` as `index.html` plus `game.js` (the site's security policy blocks inline scripts, so the code must be in `game.js`; that is also the file **Inspect** shows). Then add an entry to `public/games/games.json`:

- `params`: the **Remix** settings. Each one is added to the game's web address (`?key=value`) and the game reads it with `URLSearchParams`. Types: number slider (`min`, `max`, `step`), `"type": "color"`, or `"type": "select"` with `options` as `[value, label]` pairs.
- `explain`: the **Inspect** notes, matched to numbered `// ---- N. ... ----` sections in `game.js`.
- `aspect` (optional): the frame shape, e.g. `"3 / 5"` for a tall puzzle. Default is 16 / 10.
- `namedTitle` (optional): for games that star the player, e.g. `"{name}'s Enchanted Forest"`. The Play page then asks **Who's playing?** and passes the name after the `#` in the game's address (`#name=Lily`), so it never reaches the server. When accounts arrive, change `playerName()` in `public/js/play.js` to return the logged-in player.
- `minHeight` (optional): the smallest frame height in pixels, for games with buttons that need room on a phone.

Read each setting on its own line of `game.js` with its key in single quotes, e.g. `num('speed', 6, 2, 14)`. The Remix panel finds that line to show players **Your changes in the code**.

`test/games.test.js` checks every listed game's files and settings. Pop Block Puzzle also has tests that its 15 photo pieces fill 7×8 exactly and that `generate()` always makes a solvable puzzle for every level size, difficulty and remix piece range.
