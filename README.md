# Funeral site system

A private template system for Czech funeral-home websites. One shared core (schemas, publication gate, SEO, safety components) and eight structurally different Astro templates. Each client is a folder of content and a fact ledger; Claude Code skills do the research and content work, npm scripts do the mechanical work, and every client site is exported as its own standalone repository with a Decap CMS editor.

`clients/` starts empty: every site you make begins with `npm run client:new` (section 4).

## 1. Requirements

| Tool | Version | Used for |
| --- | --- | --- |
| Node.js | `24.21.0` (from `.nvmrc`; use [nvm](https://github.com/nvm-sh/nvm)) | everything |
| npm | `11.19.0` (ships with that Node) | everything |
| Git | any recent | |
| [Claude Code](https://claude.com/claude-code) | current | the `/site-*` skills |
| Playwright Chromium | installed by `npm run qa:install` | browser QA, mirror capture and compare |
| GitHub CLI `gh` | any recent | shipping only |
| Accounts: GitHub, [DecapBridge](https://decapbridge.com), Netlify (or Cloudflare) | free plans are enough | shipping only |

## 2. Set up a fresh clone

```bash
git clone <this-repository-url> funeral-sites
```

```bash
cd funeral-sites && nvm install && nvm use
```

```bash
npm ci
```

```bash
npm run qa:install
```

Check that everything works (lint, typecheck, unit, tool and harness tests; about a minute):

```bash
npm run check
```

Optional, slower (about 5 minutes): builds all eight templates and runs the cross-template browser QA.

```bash
npm run qa
```

Run every npm script from the repository root with the Node version from `.nvmrc`.

## 3. Pick a template

| | Template id | Best for |
| --- | --- | --- |
| A | `rodinna-tradice` | traditional family firm; serif, long-form, letterhead tone |
| B | `dustojna-jednoduchost` | practical, sober; sans-serif, phased guide, mobile action bar, service detail pages |
| C | `nocni-linka` | the night call first; dark, very sparse, sticky nonstop rail |
| D | `rodinny-rozhovor` | small family firm with a warm voice; every heading is the family's question |
| E | `krok-za-krokem` | the home page is a step-by-step guide for the family |
| F | `zpravodaj` | a calm local newsletter: masthead, live dateline, columns |
| G | `lide-a-misto` | known through real people and places; documentary photo essay |
| H | `v-kapse` | phone-first: one question, large rows, the answer in one tap |
| – | `zrcadlo-<site>` | a 1:1 copy of the client's existing site with the new brand (section 6) |

Options, image slots and supported content per template: `templates/<id>/template.manifest.ts` and `.claude/skills/site-build/SKILL.md` §2. Design rationale: `docs/design-differentiation.md`.

To see a template before choosing, run it with the neutral sample content (`fixtures/neutral/`) and open http://localhost:4321:

```bash
npm run dev -w templates/v-kapse
```

In the Claude desktop app, `.claude/launch.json` has a preview for each template (ports 4801–4808).

## 4. Build a new client site

Open Claude Code in the repository root (`claude`). The five project skills in `.claude/skills/` load automatically. `<id>` is an ASCII slug such as `novak-brno`.

**Step 1. Scaffold the client.**

```bash
npm run client:new -- <id> --template <template-id>
```

Creates `clients/<id>/` from the neutral fixture: placeholder content, the template's default options, a fact ledger with every fact `UNKNOWN`, and draft approvals. It already passes prototype validation. (`/site-research` does this for you if the folder is missing.)

**Step 2. Add the brand (if the client has one).** Put the brand package in `clients/<id>/brand/`: `preview/` (the brand board image), `logos/svg/`, optionally `web/*-tokens.css` and `README.md`. You can also paste the brand board into the chat in step 4.

**Step 3. Research.** In Claude Code:

```
/site-research <id> https://old-website.cz
```

Reads the old website, ARES and the commercial register, fills `provenance/facts.json` (every fact `EXISTING_WEBSITE` with its source, or `UNKNOWN`), and writes `notes/research.md` with services, prices, images and numbered open questions for the client.

**Step 4. Build the prototype.**

```
/site-build <id>
```

Turns the ledger into content, chooses template options, applies the brand board (colours, fonts, mark, logo), places the client's photos and iterates until `client:validate` prints `PROTOTYPE: PASS`. It reports the remaining production blockers and open questions.

**Step 5. Review it locally.**

```bash
npm run client:dev -- <id>
```

Open http://localhost:4321 and check `/`, `/kontakt/`, `/sluzby/`, `/cenik/`, `/jak-postupovat/` on a phone width and a desktop width. The prototype shows a banner and is `noindex`.

**Step 6. Revise (repeat with the owner's and the client's feedback).**

```
/site-revise <id> <feedback in plain words>
```

Sorts the feedback into facts, sign-offs, copy, design and brand, updates the ledger and `approvals.json` first, records the round in `notes/feedback.md`, and re-validates. Client confirmations ("Mr Novák confirmed the number by phone on 3 Dec") are what turn facts into `VERIFIED` and copy, prices, guidance and image rights into approved.

Repeat steps 5–6 until the owner is happy. Go-live additionally needs every displayed fact confirmed:

```bash
npm run client:validate -- <id>
```

```bash
npm run check:launch -- clients/<id>
```

The site is ready for the public when validate shows no production errors and the launch check prints `PASSED: ready for public launch.`

**Step 7. Ship.**

```
/site-ship <id>
```

Prints a checklist filled in for this client and runs nothing: you do every step by hand. In short:

1. Create an empty private repository `<owner>/<id>-web` and fill `clients/<id>/publishing.json` (repository, DecapBridge site id, Netlify project id or Cloudflare Worker name; never secrets).
2. Create the DecapBridge site (fine-grained GitHub token for that one repository, Contents read/write only) and the Netlify project (deploy manually, builds stopped, forms enabled).
3. Export and verify; this must end with `RESULT: PASS`:

   ```bash
   npm run client:export -- <id> --out ../<id>-web
   ```

4. Push the export to `main` and `content`, make `content` the default branch, add the deploy secrets and the variable `DEPLOY=true`, run `preview.yml`, invite the client's editors in DecapBridge.
5. Go-live: set the real domain as `siteUrl` in `clients/<id>/src/site.config.ts`, re-export over the repository without touching `.git`, remove `PUBLISH_MODE`, run `publish.yml`, connect the domain.

Full detail: `docs/cms/setup.md` (setup), `docs/cms/publishing.md` (preview, publish, discard, rollback), `docs/cms/handover.md` (the client's guide, in Czech).

## 5. How the client edits afterwards

Editors log in at `https://<domain>/admin/` with e-mail and password (DecapBridge; no GitHub account). "Uložit do náhledu" saves to branch `content` and rebuilds the noindex preview; the last menu entry "Zveřejnit změny" runs `publish.yml`, which checks integrity, runs the production gate, deploys and fast-forwards `main`. A failing check publishes nothing and names the field in Czech. Template updates reach a client only when the agency re-exports and pushes.

## 6. Copy an existing site with a new brand (`/site-mirror`)

For a client who wants their current site kept page for page, only rebranded. Confirm first that the client agreed to the copy and to automated processing of their site.

```
/site-mirror <id> https://old-website.cz
```

and give it the brand board. The skill runs these steps; you can run them by hand too (`<site>` is a short slug for the old website, e.g. `novak`; `templates/zrcadlo-ukazka/` is an untouched example of what the first command creates):

```bash
npm run mirror:template -- <site> --source https://old-website.cz
```

```bash
npm install
```

```bash
npm run client:new -- <id> --template zrcadlo-<site> --mirror https://old-website.cz
```

```bash
npm run mirror:capture -- <id> https://old-website.cz --max 60
```

Then the skill writes the facts, the brand, the favicon set (`npm run brand:icons -- <id> clients/<id>/brand/app-icon.png`) and one `src/content/mirror/<page>.md` per captured page (text verbatim, photos as placeholders with their `originalUrl`), and styles `templates/zrcadlo-<site>/` against the capture. Check and compare:

```bash
npm run client:build -- <id>
```

```bash
npm run mirror:compare -- <id>
```

`mirror:compare` writes new screenshots beside the old ones in `clients/<id>/mirror/capture/`. When the owner wants the real photos: `npm run mirror:media-plan -- <id>`, then `npm run mirror:media -- <id> --dry-run`, then without `--dry-run`. Image rights stay unconfirmed until the client confirms them. Shipping is the same as section 4, step 7.

The capture folder is Git-ignored working material; re-run `mirror:capture` on a new machine before `mirror:compare`.

## 7. Rules that keep the sites honest

- **No invention.** A fact appears in content only if the ledger has it, with the same value. Unknown stays `UNKNOWN`; required fields keep an obviously fake stand-in (`Vzor`, `+420000000…`, `*.invalid`) until the client answers.
- **Statuses.** The agent writes only `EXISTING_WEBSITE` and `UNKNOWN`. `VERIFIED` and `CLIENT_PROVIDED` need a named person and a date, relayed through `/site-revise`.
- **Prototype vs production.** Placeholder copy, demo prices, unreviewed guidance, placeholder images and unconfirmed image rights pass in prototype mode and block a production build.
- **Design levers are the manifest options and the brand block** in `site.config.ts`. No per-client CSS or template edits; a request that needs them is a template change for the owner.
- **No realistic generated imagery.** Real photos only from the client or their site.

The rules in full: `docs/content-contract.md` (schemas, provenance, gate), `docs/template-contract.md` (templates, brand profile §8a, export §9, mirror sites §11), `docs/editable-fields.md` (what the agent and the CMS may change).

## 8. Command reference

| Command | What it does |
| --- | --- |
| `npm run client:new -- <id> --template <t> [--mirror <url>]` | scaffold a client |
| `npm run client:validate -- <id> [--json]` | schemas and publication gate in both modes; exit 1 only when prototype fails |
| `npm run client:dev -- <id> [--port N]` | local preview (prototype mode) |
| `npm run client:build -- <id> [--production]` | render check; output in `templates/<t>/dist/` |
| `npm run client:export -- <id> [--out <dir>] [--force]` | standalone repository with the CMS, then `export:verify` |
| `npm run check:launch -- clients/<id>` | go-live check (L-001 … L-008) |
| `npm run brand:icons -- <id> <square.png>` | favicon, touch and Android icons, web manifest |
| `npm run cms:config -- --template <t> --client clients/<id>` | print the generated Decap `config.yml` |
| `npm run mirror:template` / `mirror:capture` / `mirror:media-plan` / `mirror:media` / `mirror:compare` | copied sites (section 6) |
| `npm run check` | lint, typecheck, unit, tool and harness tests |
| `npm run qa` | build every template and run the Playwright QA |
| `npm run format` | Prettier |

Claude Code skills (`.claude/skills/`):

| Skill | Does |
| --- | --- |
| `/site-research <id> <url>` | fills the fact ledger and research notes |
| `/site-build <id>` | content, template options, brand, media; iterates to `PROTOTYPE: PASS` |
| `/site-revise <id> [feedback]` | one round of feedback; ledger and approvals in sync |
| `/site-mirror <id> <url>` | 1:1 copy of an existing site with a new brand |
| `/site-ship <id>` | prints the shipping checklist; you run it by hand (only you can start this one) |

## 9. Repository layout

```
core/            shared schemas, loaders, gate, formatting, SEO, brand, headless components (no layout)
templates/       one Astro project per template (A–H), plus zrcadlo-* copy templates
                 (zrcadlo-ukazka is the starter example, also used by the tests)
clients/<id>/    one folder per client site (empty at first): src/site.config.ts, src/content/, src/assets/, public/, brand/,
                 provenance/facts.json + approvals.json, publishing.json, notes/ (never exported)
fixtures/neutral the neutral placeholder content every new client starts from
tools/           client, export, cms, mirror and brand scripts
harness/         a minimal Astro site that tests core in isolation
qa/              Playwright cross-template QA
docs/            contracts, CMS setup, design notes, QA reports
exports/         client:export output (Git-ignored)
```

`clients/` is tracked on purpose: the ledger is the record of who confirmed what. Never put credentials or private correspondence in it.

## 10. Troubleshooting

- **Need a worked example?** Scaffold a throwaway client (`npm run client:new -- ukazka --template v-kapse`), look around, then delete `clients/ukazka/`.
- **`npm ci` fails or a script behaves oddly:** check `node -v` is `v24.21.0` (`nvm use`).
- **`client:validate` fails:** every error names the file, the field and the rule (G-0xx); fix that field. `G-090` lines are informational colour adjustments.
- **`client:new` refuses:** the client folder already exists, the id is not an ASCII slug, or a copy template was used without `--mirror <url>`.
- **A new `zrcadlo-*` template is not found:** run `npm install` after `mirror:template` so the workspace is registered.
- **`mirror:compare` says `dist/index.html` is missing:** build first, and make sure the client has a mirror page with path `/`.
- **`mirror:capture` screenshots are blank:** a cookie banner fooled the overlay detection; see `tools/mirror/extract.ts`.
- **Export verify reports the production build passing or failing unexpectedly:** it expects the production build to fail while the gate has errors and to pass once it has none; run `client:validate` to see which rules remain.
