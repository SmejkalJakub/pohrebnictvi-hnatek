---
name: site-mirror
description: Copy a client's existing website 1:1 (same pages, URLs, menu, layouts and text) into the template system with the client's new brand board applied, as a "mirror" site (template-contract §11). Photos stay placeholders with their original address recorded, so a later step fetches them. Use when the user runs /site-mirror <id> <url>, or asks to copy, mirror or rebuild an existing website with a new brand / brand board.
argument-hint: <client-id> <url> [--max 60] [--skip /a,/b]
---

# /site-mirror <id> <url>

Arguments: `$ARGUMENTS`. Run npm scripts with Node from `.nvmrc` (`source ~/.nvm/nvm.sh && nvm use`).

## Inputs

| Input | Example | Required |
| --- | --- | --- |
| Client id (ASCII slug, new) | `novak-kopie` | yes |
| Old website URL | `https://www.pohrebnictvi-novak.cz` | yes |
| Brand board: a pasted image or a file path | the board with logo, palette (hex) and typefaces | yes |
| Pages to leave out | `--skip /stara-akce,/test` | no (default: every same-site page) |
| Page limit of the crawl | `--max 60` | no (default 60) |

Nothing else is taken from the repository: treat the site as a new client even if another client folder covers the same business. Do not reuse its facts, brand package or config.

Before you start, confirm the client has agreed to the copy and to automated processing of their site. A client who has asked not to have their site processed by AI is never mirrored.

Read first: `docs/template-contract.md` §8a and §11, `docs/content-contract.md` §6.21, `docs/client-workflow.md` ("Copied sites").

## Steps

1. **Copy template and client.** `npm run mirror:template -- <site> --source <url>` (creates `templates/zrcadlo-<site>/` from the starter), then `npm run client:new -- <id> --template zrcadlo-<site> --mirror <url>`.
2. **Capture.** `npm run mirror:capture -- <id> <url> [--max N] [--skip …]`. This writes `clients/<id>/mirror/capture/` (Git-ignored): `pages.json` (pages, duplicates, other spellings), one JSON per page (regions, items in reading order including collapsed accordion text, menu, colours, fonts, boxes, image URLs and sizes, `layers`: every wash, translucent panel, shadow and rounded corner, and `lightboxes`: the image groups that open full size) and screenshots at 1440 and 375 px with every photo blanked. No photo is saved. Check one screenshot: if it is blank, a cookie banner or a body class fooled the overlay detection (`tools/mirror/extract.ts`).
3. **Facts** (site-research rules). From the capture only, plus public registers (ARES for IČO, DIČ, registry entry, registered office). Each fact `EXISTING_WEBSITE` with `source` and `retrievedAt`, the rest `UNKNOWN`. Write the ledger (`provenance/facts.json`, keys follow the content ids) and the singletons `src/content/site/{company,contact,office-hours,emergency}.json` with exactly the ledger values.
4. **Brand, from the board only.** Copy the board to `clients/<id>/brand/preview/`. In `site.config.ts` set `brand`: the printed hex values (primary, secondary, neutral, ground), the board's typefaces when core has them (`core/brand/fonts.ts`), `mark` and `source`. Cut the monogram and the horizontal logo as transparent PNGs (crop, then a flood-fill background removal; check them on the page ground and on the deep colour). The horizontal logo becomes `company.logo` (`source: "client"`, `rightsConfirmed: false`).
   **Favicon:** cut the board's favicon / app icon as a full square (crop inside its rounded corners so no board background or shadow is left; keep the whole symbol), save it as `clients/<id>/brand/app-icon.png`, then `npm run brand:icons -- <id> clients/<id>/brand/app-icon.png`. This writes `public/` (favicon.ico 16/32/48, touch icon, Android and maskable icons, site.webmanifest); every page links them. Without it the gate warns (G-104) and production stays blocked. Check the 16 and 32 px sizes are still readable.
5. **Pages.** One `src/content/mirror/<name>.md` per captured page (skip duplicates; record them and other spellings as `aliases`). Generate them with a script that reads the capture JSON, so the text is never retyped:
   - text verbatim, typos included; restore emphasis and line breaks the capture flattened from the screenshots;
   - one block per old section; the section's background photo is the block `image`;
   - every photo is a placeholder of the original's proportion (`placeholder-WxH.svg` from `tools/mirror/placeholders.ts`) with `originalUrl`; background photos `decorative: true`; others get a short alt;
   - internal links use the canonical path; iframes (maps, videos) become links, never embeds;
   - the header and footer's own content (their photos, the footer box titles) goes into one entry with `layout: "chrome"` (`path: "/_chrome/"`), read by the template through `getMirrorChrome()`.
6. **Style the copy template** (`templates/zrcadlo-<site>/`) against the capture screenshots: layout, sizes and spacing from the capture; colours and fonts only through the brand tokens (`global.css`, `[data-brand]`). Add each distinct page shape to `mirrorLayouts`. Header and footer facts come from the singletons.
   - Go through every page's `layers` and reproduce each one: the white washes over photos and the translucent panels behind text decide whether text over a photo is readable, and the capture screenshots cannot show them (photos are blanked). Rounded corners and shadows belong to the look.
   - Every entry in `lightboxes` is a gallery whose photos open full size: keep that (the starter's `Lightbox.astro`: previous/next within the gallery, counter, caption). Thumbnails cropped to one frame on the old site (all the same size in the capture) stay cropped.
   - Which page titles sit on a band, and which section titles have one, also comes from `layers`.
7. **Photo plan.** `npm run mirror:media-plan -- <id>` writes `mirror/media-plan.json` (every placeholder, its original address and future file name). Downloads nothing.
8. **Check.** After the owner has the photos fetched (`mirror:media`), compare again: overlays that looked fine over placeholders can leave text unreadable over the real photo.
   **Build and compare.** `npm run client:validate -- <id>` (prototype must pass), `npm run client:build -- <id>` (every captured path, plus a redirect page per alias), `npm run mirror:compare -- <id>` (new screenshots next to the old ones in the capture folder). Look at every page at 1440 and 375 px against the capture, fix and repeat.

## Report

Pages and their old URLs, the aliases and redirects, every deliberate deviation (an empty link fixed, an embed made a link, a logo swapped for the brand logo), the facts still `UNKNOWN`, the stand-ins and the production blockers (placeholder photos G-032, image rights G-033, the placeholder domain G-012, copy approval). Also the later step for the photos: `npm run mirror:media -- <id>` fetches every `originalUrl` (`--dry-run` first), with rights still unconfirmed until the client confirms them.

## Never

- Save, download or embed a photo from the old site during the copy (only `mirror:media` does, when the owner asks for it).
- Change the copied text, invent content, or add sections the old site does not have.
- Commit, push or deploy.
