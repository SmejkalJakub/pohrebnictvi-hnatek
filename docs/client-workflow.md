# Client workflow: prompt → iterate → ship

**Status:** MVP, 2026-11-09.

How a new funeral-home site goes from a URL to a live, client-editable site. Claude Code does the research and content work through five project skills (`.claude/skills/`); npm scripts do the mechanical parts; the owner does every shipping step by hand.

Related: [content-contract.md](content-contract.md) (provenance, schemas, gate) · [template-contract.md](template-contract.md) (§2 layout, §9 export) · [editable-fields.md](editable-fields.md) (§3 agent rules) · [notes/s5-export.md](notes/s5-export.md) (export and manual tests)

## The loop

| Step | Who | Command | Result |
| --- | --- | --- | --- |
| 1. Scaffold | agent or owner | `npm run client:new -- <id> --template <template>` (one of the eight in `templates/`, not `zrcadlo-*`) | `clients/<id>/` from the neutral fixture; passes prototype validation |
| 2. Research | agent | `/site-research <id> <url>` | `provenance/facts.json` filled from the old website and public registers; `notes/research.md` |
| 3. Build | agent | `/site-build <id>` | content from the ledger, template options, the brand profile from the client's brand board (colours, fonts, mark), media; `client:validate` passes |
| 4. Review | owner | `npm run client:dev -- <id>` | local preview at `http://localhost:4321` |
| 5. Revise (repeat) | agent | `/site-revise <id> <feedback>` | content, ledger and approvals updated; `notes/feedback.md` |
| 6. Ship | owner | `/site-ship <id>` (prints a checklist) | export, GitHub repo, DecapBridge, Netlify (or Cloudflare), then go-live after `check:launch` |

Steps 4–5 repeat until the owner is happy with the prototype. Go-live additionally waits for the client's confirmations: every displayed fact `VERIFIED` (or an approved `CLIENT_PROVIDED`), copy, prices, guidance and image rights signed off.

## Scripts (`tools/client/`)

| Script | What it does |
| --- | --- |
| `npm run client:new -- <id> --template <t>` | Copies `fixtures/neutral/src/content` and its placeholder graphics into `clients/<id>/src/`, writes `src/site.config.ts` with the manifest's default options and homepage order, and writes `provenance/facts.json` (every fact the launch check tracks, all `UNKNOWN`) and `approvals.json` (all copy `DRAFT`, nothing signed off, an empty staff-consent record per person). Optional content types (notices, people, FAQ, documents with their placeholder PDFs, guest and pre-planning pages, legal information) are copied only when the template supports them; their `features` stay `false`. Refuses an existing client and ids that are not ASCII slugs. |
| `npm run client:validate -- <id> [--json]` | Schema, publication gate and G-005 against the template manifest, in both modes. Prints the prototype findings and the rules that still block production. Exit 1 only when prototype fails. |
| `npm run client:dev -- <id> [astro flags]` | `astro dev` in `templates/<template>/` with `SITE_ROOT` and `SITE_CONFIG` pointing at the client (prototype mode). |
| `npm run client:build -- <id> [--production]` | `astro build` the same way, as a render check. Output goes to the template's `dist/`. |
| `npm run client:export -- <id> [--out <dir>] [--force] [--name <pkg>] [--keep]` | Validates, checks `publishing.json` against every other client, runs `tools/export` (default output `exports/<id>/`, Git-ignored; includes the Decap admin, `wrangler.jsonc` and the workflows), then `export:verify`. The production expectation follows the client: while the gate has errors, verify requires the production build to fail and name exactly those rules; once it has none, verify requires it to pass. |

The launch check needs no wrapper: `npm run check:launch -- clients/<id>`.

## The client folder

```
clients/<id>/
  src/site.config.ts        # template, options, homepage order, brand profile, siteUrl (agent only)
  src/content/              # content-contract §2
  src/assets/media/         # client media (starts with the fixture's placeholder graphics)
  src/assets/documents/     # optional: PDFs (documents, printed parte), copied to the site as they are
  public/                   # optional: favicon.svg, favicon.ico, apple-touch-icon.png, site.webmanifest
                            #   and the icons it lists; served from the site root, linked by SeoHead
  provenance/facts.json     # fact ledger: value, status, source per fact
  provenance/approvals.json # copy, pricing, guidance and image sign-offs, staff consent (people)
  publishing.json           # CMS repository, DecapBridge site id, hosting (Netlify project or Cloudflare Worker; no secrets; docs/cms/setup.md)
  notes/                    # research.md, feedback.md (agent notes; never exported)
```

The export copies `src/content`, `src/assets/media`, `src/assets/documents` (when present), `src/site.config.ts`, `public/` and `provenance/` (to `docs/provenance/`). `notes/` stays in this repository.

**`clients/` is tracked in Git.** The content is the client's real business data, gathered from public sources and confirmed by the client, and the ledger is the record of who confirmed what. That record must survive this machine. The repository is private; do not put credentials or private correspondence in `notes/`.

## Rules the skills enforce

- **No invention.** A fact appears in content only if the ledger has it, with the same value (L-004). Unknown stays `UNKNOWN`/`null`; where the schema requires a value, the obviously fake fixture stand-in stays until the client answers (`check:launch` reports it as L-005).
- **Statuses.** The agent writes only `EXISTING_WEBSITE` (old website or public register, with `source` and `retrievedAt`) and `UNKNOWN`. `VERIFIED` and `CLIENT_PROVIDED` come only from the operator relaying the client, with a name and date (`/site-revise`).
- **Synthetic content is marked.** Placeholder copy keeps `placeholder: true`, prices are `demo`, AI-drafted copy is `DRAFT`, guidance stays unreviewed. Production builds reject all of them.
- **Design levers are the manifest's options and the brand profile.** The template is the guideline (structure, behaviour); the `brand` block personalises colour, type and the mark from the client's brand board (template-contract §8a). No per-client CSS or template edits (template-contract §8).
- **Optional content types need template support.** `features.notices`, `people`, `faq`, `documents`, `guestInfo` and `prePlanning` may be switched on only for a template whose manifest supports them (G-005); A and B support none yet. Notices and staff need recorded consent (G-070, G-074), notices carry nothing promotional (G-072), and only the client's own PDFs are published.
- **Notices expire only when the site is rebuilt.** With notices on, the client's host should run the production build daily (for example a scheduled run of `publish.yml`), so a notice disappears the day after `publishUntil`.

## Copied sites (`/site-mirror`)

For a client who wants their existing website kept as it is, only rebranded (template-contract §11). Inputs: a new client id, the old site's URL and the brand board. Confirm first that the client agreed to the copy and to automated processing of their site.

1. `npm run mirror:template -- <site> --source <url>` and `npm run client:new -- <id> --template zrcadlo-<site> --mirror <url>`.
2. `npm run mirror:capture -- <id> <url>`: page JSON and screenshots (photos blanked, none saved) in `clients/<id>/mirror/capture/` (Git-ignored).
3. Facts from the capture and public registers (`EXISTING_WEBSITE`), brand from the board (colours, fonts, mark, logo, and the favicon set: `npm run brand:icons -- <id> <app-icon.png>`), pages in `src/content/mirror/` generated from the capture (text verbatim), photos as placeholders with `originalUrl`.
4. Style the copy template against the capture; `npm run mirror:media-plan -- <id>`.
5. `client:validate`, `client:build`, `npm run mirror:compare -- <id>` (new screenshots beside the old ones).
6. Later, when the owner wants the real photos: `npm run mirror:media -- <id> --dry-run`, then without `--dry-run`. Rights stay unconfirmed (G-033) until the client confirms them.

## First run, for the pilot

`clients/hnatek/` does not exist yet. Start with:

```
npm run client:new -- hnatek --template rodinna-tradice
```

then `/site-research hnatek https://pohrebnictvihnatek.cz`. The ledger seed in content-contract §10 and the open items U1–U24 in §11 are the checklist for what research should find and what only the client can answer.
