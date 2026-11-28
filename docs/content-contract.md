# Content contract

**Status:** Phase 1 contract, draft 1 (2026-11-05). Applies to every client site built from this template system. Hnátek-specific values appear only in §10 and §11.

**Inputs:** `hnatek-business-brief.md`, `hnatek-test-plan.md`, `hnatek-claude-code-prompt.md`. The handoff prompt refers to `01-business-and-design-brief.md` and `02-pilot-test-plan.md`. Those files do not exist; the `hnatek-*` files are treated as the same documents.

Related: [template-contract.md](template-contract.md) · [editable-fields.md](editable-fields.md) · [design-differentiation.md](design-differentiation.md) · [phase-2-plan.md](phase-2-plan.md)

---

## 1. Principles

1. **One factual model, many designs.** Every template reads the same content files through the same typed loaders. Templates never hard-code business facts.
2. **Absence beats invention.** An unknown fact is `null`/absent and is not rendered in production. It is never filled with a plausible-looking value.
3. **Synthetic content is always marked.** Placeholder text, placeholder images and demo prices are flagged in data. Core components always render a visible marker for them. A production build fails if any of them remain.
4. **Provenance lives beside content, not inside it.** The render-facing content files stay flat and CMS-friendly. Where each fact came from is tracked in a separate ledger that the pipeline checks before launch (§3).
5. **Validation runs at build time, and the build is the gate.** The CMS validates only as a convenience. The authoritative check is Zod plus the publication gate during `astro build`. A failed build deploys nothing.
6. **Emergency transport is not opening hours.** They use separate files, separate schemas and separate display rules (§6.4, §6.5).

## 2. File layout (identical in the system repo template and the exported client site)

```
src/
  site.config.ts                # agent-only configuration (template options, features). Never CMS.
  content/
    site/                       # singletons (JSON), loaded + Zod-parsed by core
      company.json
      contact.json              # locations, office/department phones, e-mails
      office-hours.json
      emergency.json            # nonstop transport ONLY
      pricing.json
      legal.json                # OPTIONAL: ADR body and complaints contact (§6.17)
      landscapes.json           # OPTIONAL: commissioned landscape photos for bands (§6.18)
      places.json               # OPTIONAL: the firm's own places, photo optional (§6.19)
      illustrations.json        # OPTIONAL: commissioned pen drawings per slot (§6.20)
    pages/                      # one Markdown file per fixed route (page copy)
      home.md  jak-postupovat.md  sluzby.md  rakve.md  kvetiny.md
      o-nas.md  kontakt.md  cenik.md  ochrana-osobnich-udaju.md
      oznameni.md  pro-ucastniky.md  pohreb-predem.md  pravni-informace.md   # optional (§5)
    services/*.md               # collection
    guidance/*.md               # collection ("Jak postupovat" steps)
    coffins/*.md                # collection (catalogue)
    flowers/*.md                # collection (arrangement gallery)
    articles/*.md               # OPTIONAL collection; directory absent when feature off
    notices/*.md                # OPTIONAL: smuteční oznámení (features.notices, §6.13)
    people/*.md                 # OPTIONAL: lidé (features.people, §6.14)
    faq/*.md                    # OPTIONAL: časté otázky (features.faq, §6.15)
    documents/*.md              # OPTIONAL: dokumenty ke stažení (features.documents, §6.16)
  assets/
    media/                      # all raster images used by content (processed by astro:assets)
    documents/                  # PDFs (documents, printed parte); copied to dist as they are
provenance/                     # outside src/: never bundled, never deployed
  facts.json                    # fact ledger (Phase 0 input format, §3)
  approvals.json                # human sign-offs (copy, pricing, guidance, images, staff consent)
```

Format decisions:

- **Singletons are JSON** and are imported and parsed by `core/content/load.ts`. Using a `file()` loader for singletons would force an artificial `id` structure. Plain JSON import with `Schema.parse` gives exact error paths and needs no extra tooling.
- **Collections are Markdown with YAML frontmatter**, loaded via Astro Content Layer `glob()` loaders in `src/content.config.ts`. The body is restricted Markdown (§7.3).
- **Schemas are flat and CMS-shaped:** no discriminated unions, no deeply nested optional objects, and selects instead of free strings where meaning matters. A Git-based CMS (Decap) cannot edit unions comfortably.
- All schemas import `z` from `astro/zod` so they stay on the Zod version bundled with the pinned Astro release.

## 3. Provenance model

### 3.1 Status vocabulary (fact ledger)

| Status | Meaning | May render in prototype | May render in production |
| --- | --- | --- | --- |
| `VERIFIED` | A named human confirmed the value for publication (`verifiedBy`, `verifiedAt`). | yes | yes |
| `CLIENT_PROVIDED` | Supplied by the client but not independently checked (e.g., "about 40 years"). | yes | only with an approved public wording in `approvals.json` |
| `EXISTING_WEBSITE` | Copied from the client's current website (`source` URL + `retrievedAt`). | yes | **no**: must be re-confirmed to `VERIFIED` before launch |
| `UNKNOWN` | Not known. `value` is `null`. | marker only (`[Doplnit: …]`) | no; required → build fails, optional → section omitted |

Synthetic stand-ins are **not** a provenance status. They are content flags:

| Content flag | Where | Meaning |
| --- | --- | --- |
| `placeholder: true` | any collection entry / page | Synthetic copy used only to exercise layout. |
| `ImageRef.source = "placeholder"` | any image | Neutral placeholder graphic, never a realistic photo. |
| `PriceItem.status = "demo"` | price items | Invented demonstration price. |

This split is deliberate. `UNKNOWN` means "render nothing". A placeholder means "render something fake, loudly labelled". Merging them would either hide gaps or make fakes look like data.

### 3.2 Ledger format (`provenance/facts.json`)

This is the Phase 0 deliverable, written by the research/normalisation session and read by the content-generation session and by `npm run check:launch`.

```jsonc
{
  "client": "hnatek",
  "createdAt": "2026-11-05",
  "facts": {
    "company.legalName": {
      "value": "Pohřebnictví Hnátek s.r.o.",
      "status": "EXISTING_WEBSITE",
      "source": "https://pohrebnictvihnatek.cz",
      "retrievedAt": "2026-11-05",
      "verifiedBy": null,
      "verifiedAt": null,
      "note": "Confirm with client before launch."
    },
    "company.legalIds.ico": { "value": null, "status": "UNKNOWN", "source": null, "note": "Required on website by company law – see U10." }
  }
}
```

**Key format:** `<file>.<path>`. Array members are addressed by their `id`, never by index. Examples: `contact.phones.office-main.number`, `office-hours.weekly.weekdays` (the whole group), `emergency.phone`. A ledger key also covers everything beneath it, so `office-hours.weekly` would cover every group. The facts the launch check tracks, and at what granularity, are listed in `collectTrackedFacts()` in `core/gate/launch-check.ts`.

**Copy and asset approvals** (`provenance/approvals.json`):

```jsonc
{
  "facts":    { "company.tradition.publicWording": { "approvedBy": null, "approvedAt": null } },  // CLIENT_PROVIDED wording sign-offs
  "copy":     { "pages/o-nas.md": { "status": "DRAFT", "approvedBy": null, "approvedAt": null } },
  "pricing":  { "status": "NOT_APPROVED", "approvedBy": null, "approvedAt": null, "method": null },
  "guidance": { "guidance/umrti-doma.md": { "reviewedBy": null, "reviewedAt": null } },
  "images":   { "src/assets/media/kancelar.jpg": { "rightsEvidence": null } },
  "people":   { "people/eva-vzorova.md": { "consentAt": null, "recordedBy": null, "method": null } }  // staff consent (G-074)
}
```

`people` records that a staff member agreed to appear on the site (research L12). Only the operator fills it in, from the person's or the client's confirmation, with `consentAt`, `recordedBy` and `method` (for example "písemný souhlas"). Unlike the rest of the file, the **build reads it** (G-074): the gate looks in `provenance/approvals.json`, then in the archived `docs/provenance/approvals.json` of an exported site.

### 3.3 How the layers interact

| Check | Runs in | What it does |
| --- | --- | --- |
| Zod schema | every build (prototype, production, CMS-triggered) | Shape, formats and value ranges. Fails the build. |
| Publication gate (`core/gate`) | every build | Mode-dependent rules on content flags (§8). Fails a production build. |
| Launch check (`npm run check:launch`) | the pipeline, once before first public launch, and again before any re-launch by the agent | Cross-checks every rendered fact against the ledger: status must be `VERIFIED` or approved `CLIENT_PROVIDED`, and the **content value must equal the ledger value**. Also requires guidance review, pricing sign-off and image rights evidence. Rules L-001 to L-008 (implemented in S1): L-001 production gate passes; L-002 every displayed fact has provenance; L-003 status is VERIFIED or an approved CLIENT_PROVIDED; L-004 content equals the ledger; L-005 content has no value for a fact the ledger marks UNKNOWN (possible invention); L-006 copy approved; L-007 pricing and guidance signed off; L-008 image rights evidence recorded. |

After handover the client owns the content. CMS edits are by definition client-provided, so the ledger is **not** consulted by CMS-triggered builds; it is archived in the export as a record (see template-contract §9). The content-flag rules (no placeholders, no demo prices, schema validity) keep applying to every production build for the life of the site.

## 4. Information types → files (coverage map)

| Required business information (brief) | File | Schema |
| --- | --- | --- |
| Company identity, legal identifiers, tradition, logo | `site/company.json` | `Company` §6.1 |
| Branches / locations, addresses, map links | `site/contact.json` → `locations[]` | `Contact` §6.2 |
| Office and department phones, e-mails | `site/contact.json` → `phones[]`, `emails[]` | `Contact` §6.2 |
| Ordinary opening (office) hours | `site/office-hours.json` | `OfficeHours` §6.4 |
| Nonstop deceased transport | `site/emergency.json` | `EmergencyTransport` §6.5 |
| Services incl. ceremony types and transport | `services/*.md` | `Service` §6.7 |
| Practical guidance after a death | `guidance/*.md` + `pages/jak-postupovat.md` | `Guidance` §6.8 |
| Coffins catalogue | `coffins/*.md` + `pages/rakve.md` | `Coffin` §6.9 |
| Flowers | `flowers/*.md` + `pages/kvetiny.md` | `FlowerArrangement` §6.10 |
| Family story / About | `pages/o-nas.md` + `company.tradition` | `Page` §6.6 |
| Approved imagery | inline `ImageRef` objects wherever images appear | `ImageRef` §6.3 |
| Optional pricing | `site/pricing.json` | `Pricing` §6.11 |
| Optional articles | `articles/*.md` (absent for Hnátek) | `Article` §6.12 |
| Page copy and SEO for every route | `pages/*.md` | `Page` §6.6 |
| Optional: death notices and ceremonies | `notices/*.md` + `pages/oznameni.md` | `Notice` §6.13 |
| Optional: staff | `people/*.md` (+ consent in `approvals.json`) | `Person` §6.14 |
| Optional: frequently asked questions | `faq/*.md` | `Faq` §6.15 |
| Optional: documents for download | `documents/*.md` + PDFs in `assets/documents/` | `DocumentEntry` §6.16 |
| Optional: legal information (ADR, complaints) | `site/legal.json` + `pages/pravni-informace.md` | `LegalInfo` §6.17 |
| Optional: landscape photos for bands (template E) | `site/landscapes.json` | `LandscapeSet` §6.18 |
| Optional: the firm's places (template G) | `site/places.json` | `PlaceSet` §6.19 |
| Optional: commissioned drawings (template D Rodinný rozhovor) | `site/illustrations.json` | `IllustrationSet` §6.20 |
| Optional: guests of a funeral, planning ahead | `pages/pro-ucastniky.md`, `pages/pohreb-predem.md` | `Page` §6.6 |
| What a price includes / excludes | `site/pricing.json` → `groups[].includes`, `excludes` | `Pricing` §6.11 |

## 5. Route conventions

Owned by core; templates cannot rename them. Details of template-optional routes are in template-contract §4.

- Lowercase ASCII slugs without diacritics, words joined by hyphens.
- `trailingSlash: "always"`, `build.format: "directory"`, so every page is `/<slug>/index.html`.
- In-page anchors are ASCII (`#prevoz`, `#kremace`).
- Collection entry slugs come from file names (`services/kremace.md` → `kremace`). After launch they are stable; renaming one needs a developer-added redirect.
- Old-site URLs are mapped through `redirects` in `astro.config` after Phase 3 research (U24).

| Route | Page id | Presence |
| --- | --- | --- |
| `/` | `home` | required |
| `/jak-postupovat/` | `jak-postupovat` | required |
| `/sluzby/` | `sluzby` | required |
| `/sluzby/<slug>/` | – | only if the template declares `serviceDetailPages: true` |
| `/rakve/` | `rakve` | required |
| `/kvetiny/` | `kvetiny` | required |
| `/o-nas/` | `o-nas` | required |
| `/kontakt/` | `kontakt` | required |
| `/cenik/` | `cenik` | only if `pricing.visible` is `true` |
| `/ochrana-osobnich-udaju/` | `ochrana-osobnich-udaju` | required when the contact form, a map embed or analytics is enabled; otherwise recommended (U9) |
| `/clanky/`, `/clanky/<slug>/` | – | only if `features.articles` is `true` **and** the template supports articles. **Off for Hnátek.** |
| `/oznameni/` | `oznameni` | only if `features.notices` is `true` (then the page file is required, G-002). In the main navigation after "Jak postupovat". |
| `/oznameni/<slug>/` | – | one per **live** notice (§6.13); `/oznameni/<slug>/qr.svg` (QR code) and `/oznameni/<slug>/<parte>.pdf` beside it |
| `/pro-ucastniky/` | `pro-ucastniky` | only if `features.guestInfo` is `true` (then required). Not in the main navigation. |
| `/pohreb-predem/` | `pohreb-predem` | only if `features.prePlanning` is `true` (then required). Not in the main navigation. |
| `/pravni-informace/` | `pravni-informace` | optional, like `ochrana-osobnich-udaju`; linked from the footer of every page when `site/legal.json` exists (§6.17) |
| `/dokumenty/<file>.pdf` | – | each published document while `features.documents` is `true` (§6.16) |
| `/404.html` | – | required |

The new page ids follow the `ochrana-osobnich-udaju` pattern: they are not in the locked main navigation (except `oznameni`), and templates link them where their design puts them.

## 6. Schemas (minimal, Zod)

The snippets below are the normative contract. Phase 2 implements them in `core/content/schemas.ts`. Error messages are Czech because CMS users see them in build logs.

### 6.0 Shared primitives

```ts
import { z } from "astro/zod";

export const Id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Použijte malá písmena bez diakritiky a pomlčky.");
export const Phone = z.string().regex(/^\+[1-9]\d{7,14}$/, "Telefon zadejte ve tvaru +420123456789 (bez mezer).");
export const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Čas zadejte ve tvaru HH:MM, např. 07:00.");
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum zadejte ve tvaru RRRR-MM-DD.");
export const Day = z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
export const text = (max: number) => z.string().trim().min(1).max(max);
export const optionalText = (max: number) => z.string().trim().max(max).nullable().default(null);
```

Phones are stored in E.164 form. Core formats them for display as `+420 517 352 020`, with non-breaking spaces, and builds `tel:+420517352020` hrefs.

### 6.1 Company (`site/company.json`)

```ts
export const Address = z.object({
  street: text(120),                    // kept verbatim, e.g. "Dědická ev.č. 38/22"
  city: text(80),
  postalCode: z.string().regex(/^\d{3}\s?\d{2}$/),
  country: z.literal("CZ").default("CZ"),
});

export const Company = z.object({
  brandName: text(80),                  // public name, e.g. "Pohřebnictví Hnátek"
  legalName: text(120),                 // e.g. "Pohřebnictví Hnátek s.r.o."
  legalIds: z.object({
    ico: z.string().regex(/^\d{8}$/).nullable(),
    dic: z.string().regex(/^CZ\d{8,10}$/).nullable(),
    registryEntry: optionalText(200),   // "C ##### vedená u Krajského soudu v …"
    registeredOffice: Address.nullable(),
  }),
  tradition: z.object({
    publicWording: optionalText(120),   // the ONLY text used for tradition claims
    foundedYear: z.number().int().min(1800).max(2100).nullable(),
  }),
  familyOwned: z.preprocess(triState, z.boolean().nullable()), // stored as "yes" | "no" | "unknown"
  logo: ImageRef.nullable(),            // null → templates render a text wordmark
});
```

Rules:

- `tradition.foundedYear` is **never** derived from the commercial register incorporation date, because the family business predates the current legal entity. Templates never compute "X let" from it. If shown at all, it renders as "od roku YYYY", and only when the ledger status is `VERIFIED`.
- `tradition.publicWording` is the single approved phrase for any tradition claim (e.g. "rodinná firma s tradicí přibližně 40 let"). Templates must not paraphrase it with a number of their own.
- `legalIds.*` are required in production (gate G-011). Czech company law (zákon č. 90/2012 Sb., § 435) requires a company's website to show its name, registered office, IČO and commercial register entry. The client or their adviser must confirm the exact obligation (U10).

### 6.2 Contact (`site/contact.json`)

```ts
export const Contact = z.object({
  locations: z.array(z.object({
    id: Id,
    name: text(80),                                   // "Kancelář Vyškov"
    address: Address,
    geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable(),
    mapUrl: z.string().url().nullable(),              // e.g. a mapy.cz link
    accessNote: optionalText(400),                    // parking, entrance, accessibility
  })).min(1),
  phones: z.array(z.object({
    id: Id,
    label: text(60),                                  // "Kancelář", "Objednávky květin"
    number: Phone,
    department: z.enum(["office", "flowers", "other"]),  // "emergency" is deliberately NOT an option
    locationId: Id.nullable(),
  })).min(1),
  emails: z.array(z.object({ id: Id, label: text(60), address: z.string().email() })),
}).superRefine((contact, ctx) => {
  const officePhones = contact.phones.filter((p) => p.department === "office");
  if (officePhones.length === 0) {
    ctx.addIssue({ code: "custom", path: ["phones"], message: "Uveďte alespoň jeden telefon kanceláře." });
  }
});
```

The model supports several locations, but templates only need to handle one well in the pilot (`supports.multipleLocations` in the template manifest). The emergency number is **not** in this file and cannot be entered here.

### 6.3 Image metadata (`ImageRef`, inline everywhere)

```ts
export const ImageRef = z.object({
  file: z.string().min(1),          // file under src/assets/media/ (bare name or CMS path; core normalises)
  alt: z.string().trim().max(200).default(""),
  decorative: z.boolean().default(false),
  caption: optionalText(240),
  credit: optionalText(120),
  source: z.enum(["client", "existing-website", "own-photo", "licensed-stock", "placeholder"]),
  depicts: z.enum(["actual-business", "generic", "placeholder"]),
  rightsConfirmed: z.boolean().default(false),
  rightsConfirmedFor: optionalText(300),   // file the confirmation belongs to (written by the CMS; G-033)
  focus: z.enum(["center", "top", "bottom", "left", "right"]).default("center"),
}).superRefine((img, ctx) => {
  if (!img.decorative && img.alt.length < 5) {
    ctx.addIssue({ code: "custom", path: ["alt"], message: "Doplňte popis obrázku (alt) nebo jej označte jako dekorativní." });
  }
  const isPlaceholderSource = img.source === "placeholder";
  const isPlaceholderSubject = img.depicts === "placeholder";
  if (isPlaceholderSource !== isPlaceholderSubject) {
    ctx.addIssue({ code: "custom", path: ["depicts"], message: "Zástupný obrázek musí mít zdroj i obsah 'placeholder'." });
  }
  const canShowRealBusiness = ["client", "existing-website", "own-photo"].includes(img.source);
  if (img.depicts === "actual-business" && !canShowRealBusiness) {
    ctx.addIssue({ code: "custom", path: ["depicts"], message: "Skutečné prostory, osoby či vozidla firmy smí ukazovat jen fotografie od klienta." });
  }
});
```

Decisions and rules:

- **Inline image objects** are used instead of an id-based media registry. Clients replace an image in place (Phase 6, action 4) without managing references. The **media inventory** that Phase 0 asks for is *generated* by `npm run media:inventory`, which scans every `ImageRef` and the files in `src/assets/media/`.
- **File resolution:** core builds a map with `import.meta.glob("/src/assets/media/*", { eager: true })` and normalises `file` to a basename inside that directory. An unknown file fails the build with the content path. This keeps behaviour stable whatever path format the CMS writes.
- **Generated or AI imagery** may only ever be `source: "placeholder"`. Placeholders are flat, neutral graphics labelled "Zástupný obrázek". They are never realistic photos, and never anything that could pass as the real premises, staff or Cadillac.
- `depicts: "actual-business"` covers the real premises, staff, vehicles and products. It requires a client, existing-website or own photo, plus rights evidence in `approvals.json` before launch.
- Intrinsic width and height come from `astro:assets`, and templates always render via `<Image>`/`<Picture>`. Each template declares the aspect ratio of each image slot (template-contract §6). `focus` maps to `object-position` for cropping.

### 6.4 Office hours (`site/office-hours.json`)

```ts
export const OfficeHours = z.object({
  locationId: Id,
  label: text(60).default("Kancelář"),
  weekly: z.array(z.object({
    id: Id,                                  // e.g. "weekdays"
    days: z.array(Day).min(1),
    open: Time,
    close: Time,
    breaks: z.array(z.object({ from: Time, to: Time })).default([]),
  })),
  holidayNote: optionalText(200),            // "Ve státní svátky zavřeno." (UNKNOWN for Hnátek)
  exceptions: z.array(z.object({
    from: IsoDate, to: IsoDate, closed: z.boolean(), open: Time.nullable(), close: Time.nullable(), note: optionalText(160),
  })).default([]),
  outsideHoursNote: optionalText(200),       // must point to emergency line only for transport, see §6.5
}).superRefine((hours, ctx) => {
  const seen = new Set<string>();
  hours.weekly.forEach((group, i) => {
    if (group.open >= group.close) {
      ctx.addIssue({ code: "custom", path: ["weekly", i, "close"], message: "Konec musí být později než začátek." });
    }
    if (group.open === "00:00" && group.close >= "23:59") {
      ctx.addIssue({ code: "custom", path: ["weekly", i], message: "Nepřetržitou službu uveďte v části Nonstop převoz, ne v úředních hodinách kanceláře." });
    }
    group.breaks.forEach((b, j) => {
      const insideOpening = b.from > group.open && b.to < group.close && b.from < b.to;
      if (!insideOpening) {
        ctx.addIssue({ code: "custom", path: ["weekly", i, "breaks", j], message: "Přestávka musí ležet uvnitř otevírací doby." });
      }
    });
    group.days.forEach((d) => {
      if (seen.has(d)) {
        ctx.addIssue({ code: "custom", path: ["weekly", i, "days"], message: `Den ${d} je uveden vícekrát.` });
      }
      seen.add(d);
    });
  });
});
```

Display rules (enforced by core helpers and template review):

- Days that are not listed render explicitly as closed ("So–Ne: zavřeno"). They are never silently omitted.
- Czech format: day abbreviations `Po Út St Čt Pá So Ne`, times `7:00–15:30` with an en dash, breaks as "(polední přestávka 12:00–12:30)". Core provides `formatOfficeHours(hours): HoursRow[]`, and templates decide the markup.
- Every hours block is headed by its `label` (e.g., "Kancelář – úřední hodiny"). The word "nonstop" or "24 hodin" may never appear inside it.
- There is **no "open now" indicator** (rejected: static builds cannot know the time, and a client-side clock adds failure modes around holidays and exceptions).

### 6.5 Emergency transport (`site/emergency.json`)

```ts
export const EmergencyTransport = z.object({
  enabled: z.boolean(),
  label: text(60),                    // "Nonstop převoz zesnulých"
  phone: Phone,
  availability: z.literal("24/7"),    // pilot; a "schedule" variant is reserved for future clients
  shortNote: optionalText(160),       // e.g. "Volejte kdykoli, ve dne i v noci." (copy approval needed)
  serviceArea: optionalText(160),     // UNKNOWN for Hnátek
});
```

Display rules (mandatory for every template; tested in Phase 2 QA):

1. The emergency number appears on **every page**. At 375 px width it is reachable without scrolling: as a visible `tel:` link or button in the first viewport, or in a persistent bar.
2. The label always names the service, e.g. "Nonstop převoz zesnulých". The word "Nonstop" is never used on its own or next to office details.
3. It is never placed inside the office-hours list, table or `<dl>`, and never shares a heading with office hours. On the contact page and in the footer it has its own heading.
4. Its accessible name includes both the purpose and the number, e.g. `aria-label="Nonstop převoz zesnulých, volat +420 720 283 499"` if the visible text is shortened.
5. The tap target is at least 44 × 44 CSS px. Its contrast is AA (4.5:1 for text, 3:1 against adjacent colours for the control boundary).
6. If `enabled` is `false`, no emergency UI renders and no template falls back to an office number labelled as emergency.
7. The gate warns (it does not fail) when `emergency.phone` equals an office phone, since that may be deliberate.

### 6.6 Pages (`pages/<id>.md`)

```ts
export const PageId = z.enum([
  "home", "jak-postupovat", "sluzby", "rakve", "kvetiny", "o-nas", "kontakt", "cenik", "ochrana-osobnich-udaju", "clanky",
  "oznameni", "pro-ucastniky", "pohreb-predem", "pravni-informace",   // optional, §5
]);

export const Page = z.object({
  title: text(70),                    // H1
  navLabel: text(24),                 // label in navigation
  metaTitle: optionalText(60),        // falls back to `title | brandName`
  metaDescription: text(160),
  lead: optionalText(400),            // intro paragraph under H1
  excerpt: optionalText(400),         // teaser used on other pages (e.g. family story on home)
  heroImage: ImageRef.nullable().default(null),
  secondaryImage: ImageRef.nullable().default(null),
  placeholder: z.boolean().default(false),
});
// Markdown body = main page copy (restricted, §7.3)
```

Page files are fixed. A missing required page file fails the build, and CMS users cannot create new pages (editable-fields §4). Each template declares which page fields it renders (template-contract §6). Fields a template ignores are hidden in that client's CMS configuration.

### 6.7 Services (`services/*.md`)

```ts
export const Service = z.object({
  title: text(80),
  summary: text(240),                 // used in overviews / index lists
  category: z.enum(["ceremony", "transport", "arrangements", "cremation", "memorial", "other"]),
  order: z.number().int().min(0).max(999).default(100),
  featured: z.boolean().default(false),   // eligible for homepage overview
  published: z.boolean().default(true),
  image: ImageRef.nullable().default(null),
  priceGroupId: Id.nullable().default(null),  // link to a pricing group (render only if pricing visible)
  placeholder: z.boolean().default(false),
});
```

Ceremony types (e.g., funeral with or without a ceremony, cremation, burial) are `Service` entries with `category: "ceremony"`. Transport is `category: "transport"`. The nonstop number shown with a transport service is *read from `emergency.json`*, never typed into the service body. The gate fails if a service body contains a phone number (G-030).

### 6.8 Guidance (`guidance/*.md`)

```ts
export const Guidance = z.object({
  title: text(90),
  summary: text(240),
  phase: z.enum(["first-hours", "first-days", "arrangements", "after-funeral"]),
  situations: z.array(z.enum(["any", "home", "hospital", "care-home", "abroad"])).min(1).default(["any"]),
  order: z.number().int().min(0).max(999),
  contactPrompt: z.enum(["emergency", "office", "none"]).default("none"),
  checklist: z.array(text(160)).default([]),    // documents/things to prepare
  review: z.object({
    reviewedBy: optionalText(80),
    reviewedAt: IsoDate.nullable().default(null),
    sources: z.array(z.object({ title: text(120), url: z.string().url() })).default([]),
  }),
  published: z.boolean().default(true),   // added in S1, consistent with the other collections
  placeholder: z.boolean().default(false),
});
```

Medical, legal and procedural statements need human subject-matter review. A production build fails without `review.reviewedAt` (G-040), and warns when the review is older than 12 months (G-041, warning only, so client edits after handover are never blocked by the calendar).

### 6.9 Coffins (`coffins/*.md`)

```ts
export const Coffin = z.object({
  name: text(80),
  code: optionalText(40),             // catalogue code if the client uses one
  material: optionalText(120),
  summary: text(400),
  image: ImageRef.nullable().default(null),
  order: z.number().int().min(0).max(999).default(100),
  published: z.boolean().default(true),
  placeholder: z.boolean().default(false),
});
```

Prices are not shown on catalogue items in the pilot. Pricing lives only in `pricing.json`, so every price passes through the demo/approval gate. Urns can be added later as a sibling collection with the same shape. The pilot does not need them.

### 6.10 Flowers (`flowers/*.md`)

```ts
export const FlowerArrangement = z.object({
  title: text(80),
  type: z.enum(["wreath", "spray", "bouquet", "urn-arrangement", "other"]),
  summary: optionalText(300),
  image: ImageRef.nullable().default(null),
  order: z.number().int().min(0).max(999).default(100),
  published: z.boolean().default(true),
  placeholder: z.boolean().default(false),
});
```

`pages/kvetiny.md` carries the intro text. The ordering contact is a `contact.phones[]` entry with `department: "flowers"`. Whether flowers are in-house or a partner florist is unknown (U12). The template must not imply either.

### 6.11 Pricing (`site/pricing.json`), with robust validation of demo prices

```ts
export const PriceItem = z.object({
  id: Id,
  label: text(100),
  description: optionalText(240),
  kind: z.enum(["fixed", "from", "range", "on-request"]),
  amount: z.number().int().min(0).max(2_000_000).nullable(),     // whole CZK
  amountMax: z.number().int().min(0).max(2_000_000).nullable(),  // only for "range"
  unit: optionalText(30),                                         // "za km", "ks"
  status: z.enum(["demo", "approved"]),
});

export const Pricing = z.object({
  visible: z.boolean(),
  currency: z.literal("CZK"),
  vatNote: optionalText(120),          // "Ceny jsou uvedeny včetně DPH." – depends on VAT status (U16)
  validFrom: IsoDate.nullable(),
  generalNote: optionalText(400),
  groups: z.array(z.object({
    id: Id,
    title: text(80),
    description: optionalText(240),
    items: z.array(PriceItem).min(1),
    includes: z.array(text(160)).default([]),   // "V ceně je zahrnuto" (research §8)
    excludes: z.array(text(160)).default([]),   // "Není zahrnuto"
  })),
}).superRefine((pricing, ctx) => {
  const ids = new Set<string>();
  pricing.groups.forEach((group, g) => {
    group.items.forEach((item, i) => {
      const path = ["groups", g, "items", i];
      if (ids.has(item.id)) {
        ctx.addIssue({ code: "custom", path: [...path, "id"], message: "Duplicitní id položky." });
      }
      ids.add(item.id);
      if (item.kind === "on-request") {
        if (item.amount !== null || item.amountMax !== null) {
          ctx.addIssue({ code: "custom", path, message: "Položka 'na dotaz' nesmí mít částku." });
        }
      } else if (item.amount === null) {
        ctx.addIssue({ code: "custom", path: [...path, "amount"], message: "Doplňte částku." });
      }
      if (item.kind === "range") {
        const validRange = item.amount !== null && item.amountMax !== null && item.amountMax > item.amount;
        if (!validRange) {
          ctx.addIssue({ code: "custom", path: [...path, "amountMax"], message: "Horní mez musí být vyšší než dolní." });
        }
      } else if (item.amountMax !== null) {
        ctx.addIssue({ code: "custom", path: [...path, "amountMax"], message: "Horní mez vyplňte jen u rozpětí." });
      }
    });
  });
});
```

Demo-price safeguards, in layers:

1. **Data:** every item carries `status`. The agent may only ever write `"demo"` (editable-fields §3). Only the client sets `"approved"`, either in the CMS or through a recorded sign-off.
2. **Rendering:** templates can only output a price through the core `<PriceValue>` component. It formats the amount (`12 500 Kč`, `od 3 900 Kč`, `2 000–4 000 Kč`, `na dotaz`, with non-breaking spaces). For `demo` items it always adds the visible text "UKÁZKA" to the accessible name and visible label, plus a `data-demo` attribute for styling. Templates cannot opt out.
3. **Page-level notice:** if any visible item is `demo`, `/cenik/` renders the core `<DemoPricingNotice>` before the first price: "Ukázkový ceník – ceny jsou smyšlené a slouží pouze k vyzkoušení vzhledu webu. Nejde o skutečné ceny {brandName}." The page also gets `noindex`.
4. **Containment:** prices appear only on `/cenik/` and, if a template links services to price groups, on service detail pages through the same component. They never appear in structured data while any item is `demo`.
5. **Build gate:** a production build fails if `pricing.visible` is `true` and any item is `demo` (G-020), or if `validFrom` or `vatNote` is missing (G-021).
6. **Launch check:** requires `approvals.pricing.status = "APPROVED"` with `approvedBy` and `approvedAt`.
7. **Escape hatch:** with no approved prices at launch, the client or agent sets `visible: false`. The route, nav item and CMS teaser links all disappear.
8. **VAT (research L9):** consumer prices are final, including VAT. Wherever a price is shown, the template renders `pricing.vatNote` next to it through the core `<VatNote>` component (template-contract §6). The gate cannot see templates, so this is a template invariant; the data side is G-021 (production fails without `vatNote`).

`includes[]` / `excludes[]` list what a group's price covers and what is still to choose ("Co je v ceně"). Templates that render them declare `supports.priceInclusions`; otherwise the CMS keeps the lists hidden.

### 6.12 Articles (optional, `articles/*.md`)

```ts
export const Article = z.object({
  title: text(100),
  summary: text(240),
  publishedAt: IsoDate,
  updatedAt: IsoDate.nullable().default(null),
  image: ImageRef.nullable().default(null),
  draft: z.boolean().default(true),
  placeholder: z.boolean().default(false),
});
```

**For Hnátek: `features.articles = false`.** The result: no `/clanky/` routes are generated (the dynamic route returns no paths), there is no nav item, no sitemap entries, no CMS collection, and the `articles/` directory is absent. If the directory exists while the feature is off, the gate warns (G-050). If the feature is on but the template does not support articles, the build fails (G-051).

### 6.13 Notices: smuteční oznámení / obřady (optional, `notices/*.md`)

Switched on by `features.notices`; the template must declare `supports.notices` (G-005). Routes: §5.

```ts
export const NoticeCeremony = z.object({
  type: z.enum(["civil", "church", "without-ceremony", "private"]),
  date: IsoDate.nullable(), time: Time.nullable(),      // required for civil and church
  placeName: optionalText(120),                          // required for civil and church
  address: optionalText(200), mapUrl: Url.nullable(),
});

export const Notice = z.strictObject({                   // strict: unknown keys fail (research L1)
  fullName: text(120),
  born: YearOrDate.nullable(),                           // "1941" or "1941-04-03"
  died: YearOrDate,
  photo: ImageRef.nullable(), parteImage: ImageRef.nullable(),
  partePdf: DocumentFile.nullable(),                     // PDF in src/assets/documents/
  ceremony: NoticeCeremony.nullable(),
  livestreamUrl: HttpsUrl.nullable(),                    // link only, never an embed (L14)
  familyNote: optionalText(600),
  condolencesViaOffice: z.boolean().default(false),      // show the office e-mail for condolences
  publishFrom: IsoDate.nullable(), publishUntil: IsoDate,
  noindex: z.boolean().default(true),                    // privacy first (L12)
  listed: z.boolean().default(true),                     // false: reachable by link or QR only
  published: z.boolean().default(true),
  placeholder: z.boolean().default(false),
  consent: z.object({                                    // never rendered
    orderedBy: text(120), date: IsoDate, basis: z.enum(["objednavka", "souhlas"]),
  }).nullable(),
});
// Markdown body = the notice text (restricted Markdown; no links to services, prices or other sites, G-072)
```

Rules:

- **No advertising (research L1, ⚖).** The schema has no price, service, featured or link-to-offer field, and unknown keys fail it with a Czech message. `NoticeView` (the only thing templates get) carries the practical facts and nothing else: no consent record, no publication window. G-072 rejects body links to `/sluzby/`, `/cenik/`, `/rakve/`, `/kvetiny/`, `/pohreb-predem/`, `/clanky/` and to other sites. Templates add no service teasers, prices or promotional calls to action (template-contract §6).
- **Consent (research L12, ⚖).** A published notice without a `consent` record fails the build in every mode (G-070). A draft (`published: false`) may lack it.
- **Publication window.** A notice is *live* when it is published, `publishFrom` is empty or on/before the build date, and `publishUntil` is on/after it. Only live notices are built: an expired one (G-071 warns) or a scheduled one produces no page, no QR code and no parte PDF, so it drops out of the site on the next build. Static hosting means a site must be rebuilt for a notice to disappear on time; the client's host should rebuild daily (a scheduled publish) when notices are on.
- **Indexing.** `noindex: true` (the default) gives the page robots `noindex,nofollow` through `SeoHead` and keeps it out of `sitemap.xml`; the template cannot forget it. `listed: false` keeps a notice off the `/oznameni/` list.
- **QR code.** Generated at build in core (`core/qr/qr-code.ts`, byte mode, level M, no dependency, no network): inline via `<NoticeQrCode>` and as a printable `/oznameni/<slug>/qr.svg`, pointing at `siteUrl + /oznameni/<slug>/`.
- **No condolence comments** (they need a server and moderation). With `condolencesViaOffice`, the view offers the first office e-mail from `contact.json`.
- The `/oznameni/` list (`getNoticeIndex()`) shows upcoming ceremonies first (soonest first), then other notices by date of death.

### 6.14 People: lidé (optional, `people/*.md`)

```ts
export const Person = z.object({
  name: text(120), role: text(120),
  photo: ImageRef.nullable(), phone: Phone.nullable(),   // direct phone, optional
  order: Order, published: z.boolean().default(true), placeholder: z.boolean().default(false),
});
```

A published person needs a consent record in `approvals.json` → `people["people/<id>.md"]` with `consentAt` and `recordedBy` (G-074: warning in prototype, error in production). Names, roles and phones are tracked facts for the launch check (`people.<id>.name`, `.role`, `.phone`). `PersonView.initials` lets layouts look complete without photos.

### 6.15 FAQ: časté otázky (optional, `faq/*.md`)

```ts
export const Faq = z.object({
  question: text(200),
  topic: z.enum(["first-steps", "arrangements", "ceremony", "cremation-urn", "documents", "costs", "other"]),
  order: Order, published: z.boolean().default(true), placeholder: z.boolean().default(false),
});
// Markdown body = the answer
```

`getFaq()` groups published questions by topic in this order, with Czech topic labels. Answers state legal and procedural facts (96 hours, urn after 12 months), so they get the same human review as guidance before launch (copy approval, L-006). Render them as `<details>` or plain sections; no FAQ structured-data markup.

### 6.16 Documents: dokumenty ke stažení (optional, `documents/*.md`)

```ts
export const DocumentEntry = z.object({
  title: text(120),
  file: DocumentFile,                                    // *.pdf in src/assets/documents/
  kind: z.enum(["rad-pohrebni-sluzby", "obchodni-podminky", "reklamacni-rad", "other"]),
  validFrom: IsoDate.nullable(),
  order: Order, published: z.boolean().default(true), placeholder: z.boolean().default(false),
});
```

The PDF is not processed: the integration copies each published document to `/dokumenty/<file>` (and a live notice's parte to `/oznameni/<slug>/<file>`), and the dev server answers the same paths. A referenced file that is missing fails the build in every mode, even for a draft (G-075).

### 6.17 Legal information: právní informace (optional singleton, `site/legal.json`)

```ts
export const LegalInfo = z.object({
  adr: z.object({
    name: text(120).default("Česká obchodní inspekce"),
    url: Url.default("https://adr.coi.cz"),
  }),
  complaintsContact: optionalText(400),                  // where and how to file a complaint
});
```

Consumer law requires telling consumers about the ADR body (research L10, ⚖). When `legal.json` and `pages/pravni-informace.md` both exist, `SiteContext.legalLink` is set and templates that render `/pravni-informace/` link it from the footer of every page. `legal.json` without the page warns (G-076), because nothing would show it. ADR name, URL and the complaints contact are tracked facts for the launch check.

### 6.18 Landscape photos: krajiny (optional singleton, `site/landscapes.json`)

Added 2026-11-13 for template E `ticha-krajina` (docs/notes/s8-ticha-krajina.md §2). A per-client set of commissioned photographs of the region (landscapes or buildings) for the full-bleed bands a supporting template draws between sections.

**Unused since 2026-11-14:** template E `ticha-krajina`, the only template that supported landscapes, was replaced by `krok-za-krokem` (docs/notes/s12-krok-za-krokem.md). The schema, gate rules and CMS singleton stay for a future template; no shipped manifest sets `supports.landscapes`.

```ts
export const LandscapeImage = z.object({
  image: ImageRef,      // §6.3; the design's "caption" is ImageRef.caption
  place: text(120),     // "Drahanská vrchovina nad Vyškovem", shown under the band
}); // source "licensed-stock" is rejected: only the client's own or commissioned photos
export const LandscapeSet = z.object({ images: z.array(LandscapeImage).max(12).default([]) });
```

- **Switch:** `features.landscapes` in `site.config.ts` (agent-only, default off) with `supports.landscapes` in the manifest (G-005). While it is off, the file is ignored: its images are not imported or checked for G-032/G-033, and the CMS does not show it.
- **Images:** while the feature is on, every photo is a published image: G-003 (file exists; checked even while off), G-032 (no placeholder in production), G-033 (rights confirmed), and the launch check's `approvals.images[<file>].rightsEvidence` (L-008) apply as to any other image.
- **Guardrail (not checkable by the schema):** no people, sunsets, clouds or flowers; no stock or computer-generated images; never in the first viewport; no text on the photos. The CMS shows these rules as the list's help text, and the owner reviews the photos before launch.
- **G-077:** the feature on without the file is an error in every mode, because the CMS cannot create files (S2 finding B8). An empty list (`{ "images": [] }`) is valid: bands then become space.
- `client:new` copies the fixture's file (three neutral placeholders) only for a supporting template; the feature stays off until /site-build switches it on.

### 6.19 The firm's places: naše místa (optional singleton, `site/places.json`)

Added 2026-11-13 for template G `lide-a-misto` (docs/notes/s11-lide-a-misto.md §2). The real places where the firm looks after the dead and the families: the office, the ceremony hall, the hearse, the flower workshop, a cemetery it tends. Each place has a name, an optional address and sentence, and an optional photo. A place without a photo is still shown, as a numbered row with its address, never as an empty frame.

```ts
export const Place = z.object({
  name: text(80),               // "Kancelář a vazárna květin"
  address: optionalText(120),   // free text, not a tracked fact: "Dědická 38/22, Vyškov" or "u hřbitova"
  note: optionalText(160),      // one sentence about the place
  image: OptionalImage,         // §6.3
}); // source "licensed-stock" and depicts "generic" are rejected: the firm's own places on its own or commissioned photos
export const PlaceSet = z.object({ places: z.array(Place).max(12).default([]) });
```

- **Switch:** `features.places` in `site.config.ts` (agent-only, default off) with `supports.places` in the manifest (G-005). While it is off, the file is ignored: its images are not imported or checked for G-032/G-033, and the CMS does not show it.
- **Images:** while the feature is on, every place photo is a published image: G-003 (file exists; checked even while off), G-032 (no placeholder in production), G-033 (rights confirmed), and the launch check's `approvals.images[<file>].rightsEvidence` (L-008) apply as to any other image.
- **Address:** free text the owner edits. The office address that the launch check tracks stays in `contact.json`; a place's address repeats it at most.
- **Guardrail (not checkable by the schema):** no mourners and no deceased in the photos; no stock or computer-generated images. The CMS shows this as the list's help text.
- **G-080:** the feature on without the file is an error in every mode, because the CMS cannot create files. An empty list (`{ "places": [] }`) is valid: the template then omits the places block.
- `client:new` copies the fixture's file (six neutral places, four with placeholder photos) only for a supporting template; the feature stays off until /site-build switches it on.

### 6.20 Drawings: kresby (optional singleton, `site/illustrations.json`; `features.illustrations`)

Added 2026-11-13 for template `rodinny-rozhovor` (`docs/notes/s9-rodinny-rozhovor.md`), on the same pattern as the landscape set (§6.18); ported to main on 2026-11-14, when that template became D.

```ts
export const ILLUSTRATION_SLOTS = ["hero", "guidance", "contact", "office", "services"] as const;
export const IllustrationImage = z.object({
  slot: z.enum(ILLUSTRATION_SLOTS),
  image: ImageRef,                                       // alt or decorative, source, rights …
});                                                      // source "licensed-stock" is rejected
export const IllustrationSet = z.object({
  images: z.array(IllustrationImage).max(5).default([]), // each slot at most once
});
```

- **What:** commissioned pen drawings, one per slot, for templates that support them (`supports.illustrations`, optional in the manifest; slots `illustration.<slot>`). **One file per slot**: a dark line on a white or transparent ground (a scan of ink on paper); the template lightens it on a dark field with CSS (invert + screen) and multiplies it into light fields, so the same file works in every palette. Every layout is complete without drawings: a slot without a real drawing closes up (on the homepage at most the hero keeps its prototype placeholder, design-differentiation §1.4).
- **Guardrail (not checkable by the schema):** doves, candles, hands, wilting flowers, stock and AI-generated images are forbidden (CMS help text and the owner's review). Stock fails validation (G-001). The CMS rights checkbox states that the drawing was commissioned, so G-033 needs the client's statement before production.
- **Switch and images:** while `features.illustrations` is on, the drawings are published images: G-003, G-032, G-033 and the launch check's rights evidence (L-008) apply. With it off the file is ignored and its media are not emitted. `getIllustrations()` returns the drawings by slot, empty while the feature is off.
- **G-078:** the feature on without the file is an error in every mode (the CMS cannot create files). `{ "images": [] }` is valid.

### 6.21 Copied pages: mirror (collection `src/content/mirror/*.md`; mirror sites only)

One file per page of the copied old website (template-contract §11). Frontmatter:

| Field | Type | Notes |
| --- | --- | --- |
| `path` | string | The old URL path, kept as it was (`/`, `/kontakty/`, `/obradni-sine/sin-9`). Unique (G-100). |
| `aliases` | string[] | Other old spellings of this page; each gets a redirect page. |
| `title`, `metaTitle`, `metaDescription` | string | From the old page (`<title>` without the brand suffix, the meta description). |
| `layout` | id | A page shape the copy template declares in `mirrorLayouts` (G-005). `chrome` marks the one entry holding the header and footer's own content: never routed, no menu entry, its images count like any page's. |
| `nav` | `{ label, parent, order }` or null | Menu position; `parent` is the path of the dropdown's page (G-101). |
| `blocks` | block[] | The page's sections in order. |
| `published`, `placeholder` | boolean | As for pages. |

A **block** is flat: `type` (`hero`, `quote`, `prose`, `accordion`, `cards`, `gallery`, `feature-list`, `figure`, `contact`, `links`, `map-link`), `anchor`, `variant` (a look the copy template declares), `heading`, `subheading`, `text` (restricted Markdown, §7), `image` and `items[]`. An **item** has `title`, `text`, `href`, `image`, `label` and `icon`. What a block's image or an item's icon means is the copy template's (for example a section's background photo, or which contact facts a footer box shows). Business facts (phones, addresses, hours) are never copied into blocks: the template takes them from the singletons.

Images follow §6.3, plus `originalUrl`: where the photo lives on the old site, recorded while it is a placeholder.

## 7. Cross-cutting content rules

### 7.1 Missing data

| Situation | Prototype build | Production build |
| --- | --- | --- |
| Required fact `null` (e.g., IČO) | visible marker `[Doplnit: IČO]` styled as a review flag | build fails (gate) |
| Optional fact `null` (e.g., `serviceArea`) | omitted | omitted |
| Optional section with zero published entries (e.g., no coffins) | page shows the intro text and a neutral "Katalog připravujeme" note | page shows the intro and contact prompt; nav item stays (rakve and kvetiny are required pages) |
| No image for an image slot | template's image-less variant | template's image-less variant |

Templates **must** look complete with zero photographs. Rights are unconfirmed for Hnátek (U5).

### 7.2 Copy language and tone

Copy is plain professional Czech. There is no sentimental marketing, no superlatives that cannot be verified ("nejlepší", "nejlevnější"), no testimonials unless real, approved and attributed, and no invented names, quotations or anecdotes. AI-drafted copy is recorded as `DRAFT` in `approvals.json` until the client approves it.

### 7.3 Restricted Markdown bodies

A core checker (`core/markdown/restrict-body.ts`) fails the build with the file and line when it finds the items below. S1 implemented it as a line-based checker rather than a remark plugin: the same code then runs in the Node validator, the build gate and the unit tests with no extra dependencies. It skips fenced code and inline code.

- raw HTML (G-034), except `<u>` and `<br>`, which a CMS rich-text editor may emit for underline and hard breaks;
- inline images, because images come from `ImageRef` fields (G-034);
- phone numbers in body text (pattern `+420` or nine-digit groups), because phones come from contact data so that a number edit in one place is complete;
- links with `javascript:`, or bare URLs to non-HTTPS sites (G-034).

**Headings.** The Decap editor offers H2–H4 only, but hand edits or another editor may still produce an H1, so heading problems do not fail the build:

- core renders every body `#` as `##`, because the page H1 comes from `title`;
- the gate only warns about H1 and skipped levels (G-035);
- core gives every heading an ASCII id (`co-sluzba-zahrnuje`) through plugins it installs into Astro 7's Sätteri Markdown processor (`core/markdown/satteri-plugins.ts`).

**What the CMS writes.** A CMS may drop `null`, `""`, `[]` and `{}`, write `""` for an emptied field, or leave a toggle `null`. Decap CMS 3.17 keeps `null` and unknown keys, rewrites YAML front matter in plain block style and JSON with two-space indentation, and stores uploaded images as `src/assets/media/<file>` (docs/cms/architecture.md §4). The schemas accept all of the following; `core/tests/cms-tolerance.test.ts` re-parses the fixture after a simulated empty-value-stripping save, and `tools/cms/tests/decap-roundtrip.test.ts` checks real Decap output and a Decap-style rewrite of both Hnátek variants:

- missing objects: `legalIds` and `tradition` default to all-null;
- `familyOwned` as `"yes"` / `"no"` / `"unknown"`. This is also the form content files store, so agent-written content already matches what the CMS saves. Booleans are still accepted; the ledger records the parsed value (`true`/`false`/`null`);
- an image object without `file`, which counts as no image;
- `null` booleans in images, which count as `false`;
- rows added without `id` (`phones`, `emails`, `weekly`, price groups and items), which get an ASCII slug of their label. Price items get `<group id>-<label slug>`, unique list-wide. Explicit ids are kept, and duplicates are still errors;
- image `file` as a bare name (`foto.jpg`) or a CMS path (`src/assets/media/foto.jpg`); both name the same file;
- `rightsConfirmedFor` on images: the file a rights confirmation was given for. When it is set and names a different file than `file`, G-033 treats the rights as not confirmed (a replaced photo never inherits the old photo's confirmation).

Entry file names that are not ASCII slugs fail as G-001. Decap creates them from the title with `slug.encoding: ascii` and `clean_accents`, and never renames an existing file.

## 8. Build modes and the publication gate

The mode comes from the environment variable `SITE_MODE`, either `prototype` or `production`. **The default when unset is `prototype`**, so a misconfigured build produces a no-index test site, not a public one.

**Build date.** Notice windows and "upcoming ceremony" depend on "today". Core resolves it once per build (`core/content/build-date.ts`): `SITE_BUILD_DATE=YYYY-MM-DD` in the environment, else `site.config.ts` → `pinnedBuildDate`, else the current date in Europe/Prague. Fixtures and template development pin the date so builds and tests never depend on the clock; production must not pin it (G-073).

| | `prototype` | `production` |
| --- | --- | --- |
| Global banner "Testovací verze webu – obsahuje neověřené a ukázkové údaje" | yes | no |
| `<meta name="robots" content="noindex,nofollow">` and `robots.txt: Disallow: /` | yes | no (except `/cenik/` while demo, which cannot happen in production) |
| Sitemap | not emitted | emitted (excludes `404` and noindex notices) |
| Placeholders, demo prices, missing-data markers | allowed and visibly marked | build fails |

Gate rules. Each has an id; the `prototype` column gives its behaviour in prototype mode and the `production` column its behaviour in production:

| Id | Rule | prototype | production |
| --- | --- | --- | --- |
| G-001 | Schema-valid content | fail | fail |
| G-002 | Required page file present | fail | fail |
| G-003 | Every referenced image file exists in `src/assets/media` (even on unpublished entries) | fail | fail |
| G-004 | References resolve (`phones[].locationId`, `officeHours.locationId`, `services[].priceGroupId`) | fail | fail |
| G-005 | `site.config.ts` uses only the options and homepage sections declared in the template manifest; the sections `people`, `notices`, `documents` and `faq` only while their feature is on | fail | fail |
| G-010 | Required fact present: office hours not empty; each location has `mapUrl` or `geo` | marker | fail |
| G-011 | `company.legalIds` (IČO, registered office, register entry) present | marker | fail |
| G-012 | `siteUrl` is a real domain (not `example.invalid`) | – | fail |
| G-020 | Visible pricing contains `demo` items | notice + marker | fail |
| G-021 | Visible pricing lacks `validFrom` or `vatNote` | warn | fail |
| G-030 | Phone number found in a Markdown body | fail | fail |
| G-031 | Any `placeholder: true` page or entry is published | marker | fail |
| G-032 | Any `ImageRef.source = "placeholder"` rendered | marker | fail |
| G-033 | Any rendered image with `rightsConfirmed: false`, or with `rightsConfirmedFor` naming a different file than `file` | warn | fail |
| G-034 | Markdown body contains raw HTML (other than `<u>`, `<br>`), an inline image, or an unsafe link (§7.3) | fail | fail |
| G-035 | Markdown body uses H1 or skips heading levels (H1 is demoted at render) | warn | warn |
| G-040 | Published guidance without `review.reviewedAt` | marker "Neověřený text" | fail |
| G-041 | Guidance review older than 12 months | – | warn |
| G-042 | Emergency phone equals an office phone | warn | warn |
| G-050 | `articles/` exists while the feature is off | warn | warn |
| G-051 | Articles on, template unsupported | fail | fail |
| G-060 | Contact form enabled without `contactFormHandler` + privacy page | fail | fail |
| G-061 | Map embed (iframe) enabled without privacy page | fail | fail |
| G-070 | Published notice (not expired) without a consent record | fail | fail |
| G-071 | Notice past `publishUntil`: not built | warn | warn |
| G-072 | Notice body links to a promotional route (`/sluzby/`, `/cenik/`, `/rakve/`, `/kvetiny/`, `/pohreb-predem/`, `/clanky/`) or to another site | fail | fail |
| G-073 | `pinnedBuildDate` set in `site.config.ts` | – | fail |
| G-074 | Published person without a consent record in `approvals.json` | warn | fail |
| G-075 | Referenced PDF (document, parte) missing from `src/assets/documents` (even on drafts) | fail | fail |
| G-076 | `legal.json` exists but `pages/pravni-informace.md` does not | warn | warn |
| G-077 | `features.landscapes` is on but `site/landscapes.json` does not exist | fail | fail |
| G-078 | `features.illustrations` is on but `site/illustrations.json` does not exist | fail | fail |
| G-080 | `features.places` is on but `site/places.json` does not exist | fail | fail |

G-002 also requires the page of every switched-on feature (`oznameni`, `pro-ucastniky`, `pohreb-predem`), and G-005 rejects a switched-on feature (`notices`, `people`, `faq`, `documents`, `guestInfo`, `prePlanning`, `landscapes`, `places`, `illustrations`) that the template manifest does not support. Content of a switched-off feature is still schema-checked (G-001), its files must exist (G-003, G-075), and its bodies follow §7.3, but it is never built and no other rule looks at it.

The gate prints one line per violation with its id, file and field path, in Czech and English. CMS users read Czech; developers read English.

## 9. Non-goals of this contract

Online booking, payments, client portal, multi-tenant hosting and a custom CMS are out of scope (brief §5, test plan non-goals). Death notices are in scope since 2026-11-10 (§6.13, research funeral-ux.md §8), but without condolence comments, guest books, livestream embeds or anything else that needs a server. Online arrangement (`Online sjednání`) is deferred until a form backend exists.

## 10. Hnátek: fact ledger seed (from the brief, not yet researched further)

| Ledger key | Value | Status | Notes |
| --- | --- | --- | --- |
| `company.brandName` | Pohřebnictví Hnátek | EXISTING_WEBSITE | confirm logo/wordmark form (U22) |
| `company.legalName` | Pohřebnictví Hnátek s.r.o. | EXISTING_WEBSITE | |
| `company.legalIds.*` | – | UNKNOWN | U10 |
| `company.tradition.publicWording` | "přibližně 40 let" (draft) | CLIENT_PROVIDED | approximate; not from incorporation date (U1) |
| `company.tradition.foundedYear` | – | UNKNOWN | U1 |
| `company.familyOwned` | true | CLIENT_PROVIDED | wording needs approval |
| `contact.locations.vyskov.address` | Dědická ev.č. 38/22, 682 01 Vyškov | EXISTING_WEBSITE | "ev.č." form and map position to verify (U11) |
| `contact.phones.office-main.number` | +420517352020 | EXISTING_WEBSITE | |
| `contact.phones.office-mobile.number` | +420739404909 | EXISTING_WEBSITE | label to confirm |
| `contact.phones.flowers.number` | +420731175835 | EXISTING_WEBSITE | U12 |
| `contact.emails.office.address` | pohrebnictvi@vyskov.cz | EXISTING_WEBSITE | confirm still current/preferred (U20) |
| `office-hours.weekly.weekdays` | Po–Pá 07:00–15:30, break 12:00–12:30 | EXISTING_WEBSITE | U8, U23 |
| `office-hours.holidayNote` | – | UNKNOWN | U15 |
| `emergency.phone` | +420720283499 | EXISTING_WEBSITE | |
| `emergency.availability` | 24/7 | CLIENT_PROVIDED + EXISTING_WEBSITE | transport only, not the office |
| `emergency.serviceArea` | – | UNKNOWN | U19 |
| Founder / successor names, dates | – | UNKNOWN | never invent (U2, U3) |
| Cadillac | used for funeral transport | CLIENT_PROVIDED | text mention needs approval; no image until a real photo is approved (U4) |
| Services list, ceremony types | – | UNKNOWN until Phase 3 research | U14 |
| Coffin catalogue | – | UNKNOWN | U13 |
| Prices | – | none supplied | demo only (U6) |

## 11. Hnátek: uncertainty and sign-off register

"Blocks" says what stage the item blocks: **P** = prototype, **L** = public launch. Nothing below blocks Phase 2, which uses neutral fixture content.

| Id | Open item | Prototype-only handling | Blocks | Sign-off by |
| --- | --- | --- | --- | --- |
| U1 | Founding date and exact wording of "about 40 years" | `publicWording` drafted as "rodinná firma s tradicí přibližně 40 let", `DRAFT`; no year shown | L | client |
| U2 | Whether and how to tell the succession story publicly | `o-nas.md` story section `placeholder: true` with neutral text that names no one | L | client |
| U3 | Founder and successor names | not used anywhere | L (only if story uses names) | client |
| U4 | Real photo of the Cadillac | no vehicle image; text mention only as `DRAFT` | L | client |
| U5 | Image rights, asset files, logo | text wordmark; neutral placeholder graphics | L | client |
| U6 | Real price list | demo prices (`status: "demo"`), visibly marked; otherwise `visible: false` | L | client |
| U7 | Procedural/legal guidance correctness | drafted from general knowledge, marked "Neověřený text"; sources listed | L | named reviewer (client or adviser) |
| U8 | Re-verification of all contact details and hours | use existing-website values | L | client |
| U9 | Contact form data handling, privacy page, cookies | Hnátek: form on for testing on Netlify only (Netlify Forms); privacy page drafted as `placeholder`, so production stays blocked | L (if form, embed or analytics enabled) | client |
| U10 | IČO, DIČ, registered office, commercial register entry; confirm § 435 ZOK duty | `[Doplnit]` markers | L | client (public registers may be consulted in Phase 3, then confirmed) |
| U11 | Address form "ev.č. 38/22", map coordinates, parking/access | address verbatim; map as link only, no coordinates | L | client |
| U12 | Flowers: in-house or partner florist; who answers +420 731 175 835 | neutral wording "Objednávky květin" | L | client |
| U13 | Coffin catalogue: does the existing site have one, rights, availability | placeholder entries with placeholder images | L | client |
| U14 | Exact services and ceremony types offered; cremation partner | services from Phase 3 research, `EXISTING_WEBSITE`; nothing extra invented | L | client |
| U15 | Holiday closures; what callers should do outside office hours (non-transport) | `holidayNote` null, `outsideHoursNote` null | L | client |
| U16 | VAT payer status (price notes "včetně DPH") | demo price notice only | L (with pricing) | client |
| U17 | Domain, hosting, GitHub owner, CMS user accounts | `siteUrl: https://example.invalid` | L | client |
| U18 | Licence terms for template code at handover | – | handover | business owner of template system |
| U19 | Emergency transport: service area, call handling | `serviceArea` null | L | client |
| U20 | E-mail `pohrebnictvi@vyskov.cz` still the preferred address | use as is | L | client |
| U21 | Analytics (none planned) and map embed consent | no analytics; map link only | L | client |
| U22 | Brand name and logo treatment. **Update 2026-11-05:** the project owner supplied a new logo design, kept as a reference mockup in `Hnátek H · H ve věnci s plamenem-html/`: an emblem (an H with a mourning drape inside a wreath, topped by a candle flame), a "HNÁTEK" wordmark in Bodoni Moda with "POHŘEBNICTVÍ · VYŠKOV" in Jost, a horizontal version on dark green, and two icon versions. Colours: ink `#1F3D2E`, wreath `#2E5A42`, flame `#C9A44A`, drape `#9EA3A1`, background `#F3F3EF`. Still open: whether the client has approved it, and what rights terms apply. | Phase 3: export a static SVG with the colours fixed and the wordmark converted to outlines, plus favicon and icon sizes; store it in `clients/hnatek/assets/media/` as `source: "client"`, `depicts: "actual-business"`. Until then, use the text wordmark. | L | client |
| U23 | Are office phones answered during the 12:00–12:30 break? | show the break as published | L | client |
| U24 | Old-site URL structure for redirects | none | L | Phase 3 research |
