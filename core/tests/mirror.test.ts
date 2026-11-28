/** Copied (mirror) sites: helpers, schema, text rendering and gate rules (template-contract §11). */
import { beforeAll, describe, expect, it } from "vitest";
import { SiteConfig, checkConfigAgainstManifest, type TemplateManifest } from "../content/config.ts";
import {
  buildMirrorNav,
  mirrorPathProblem,
  mirrorRedirects,
  normalizeMirrorPath,
  redirectHtml,
  sortMirrorPages,
} from "../content/mirror.ts";
import { MirrorPage, type MirrorPage as MirrorPageData } from "../content/schemas.ts";
import type { ContentEntry, ValidatedContent } from "../content/snapshot.ts";
import { collectReferencedMediaFiles, runGate, type Finding } from "../gate/rules.ts";
import { renderText } from "../markdown/render-text.ts";
import { clone, loadFixture } from "./helpers.ts";

const NOW = new Date("2026-11-05T12:00:00Z");

let fixture: ValidatedContent;

beforeAll(async () => {
  fixture = await loadFixture();
});

function page(id: string, data: Partial<Record<string, unknown>>): ContentEntry<MirrorPageData> {
  const parsed = MirrorPage.parse({ title: id, layout: "page", ...data });
  return { id, file: `src/content/mirror/${id}.md`, data: parsed, body: "" };
}

const PLACEHOLDER_IMAGE = {
  file: "placeholder-4x3.svg",
  alt: "Zástupný obrázek",
  source: "placeholder",
  depicts: "placeholder",
  originalUrl: "https://example.cz/photo.jpg",
};

/** The neutral fixture turned into a copied site with the given pages. */
function mirrorSite(pages: ContentEntry<MirrorPageData>[]): ValidatedContent {
  const content = clone(fixture);
  content.config.mirror = { source: "https://example.cz", capturedAt: "2026-11-16" };
  content.config.homepage.sections = [];
  // The fixture switches every optional content type on; a copy template supports none of them.
  for (const feature of Object.keys(content.config.features) as (keyof typeof content.config.features)[]) {
    if (typeof content.config.features[feature] === "boolean") {
      (content.config.features as Record<string, unknown>)[feature] = false;
    }
  }
  // A copied site keeps only the site singletons; its pages are the mirror collection.
  content.pages = [];
  content.services = [];
  content.guidance = [];
  content.coffins = [];
  content.flowers = [];
  content.company.logo = null;
  content.mirror = pages;
  content.mediaFiles = [...content.mediaFiles, "placeholder-4x3.svg"];
  return content;
}

const MIRROR_MANIFEST = {
  id: "zrcadlo-test",
  name: "Test",
  version: "0.1.0",
  coreVersion: "^0.1.0",
  kind: "mirror",
  mirrorLayouts: ["home", "page"],
  supports: {
    articles: false,
    multipleLocations: false,
    contactForm: false,
    serviceDetailPages: false,
    mapEmbed: false,
    notices: false,
    people: false,
    faq: false,
    documents: false,
    guestInfo: false,
    prePlanning: false,
    priceInclusions: false,
    landscapes: false,
    places: false,
  },
  homepageSections: { available: [], default: [], constraints: { required: [] } },
  options: {},
  imageSlots: {},
  pageFields: {},
} satisfies TemplateManifest;

function rulesOf(findings: Finding[]): string[] {
  return [...new Set(findings.map((finding) => `${finding.rule}:${finding.level}`))].sort();
}

describe("paths", () => {
  it("normalises slashes and keeps case", () => {
    expect(normalizeMirrorPath("/")).toBe("/");
    expect(normalizeMirrorPath("/kontakty")).toBe("/kontakty/");
    expect(normalizeMirrorPath("/potrebne-informace//")).toBe("/potrebne-informace/");
    expect(normalizeMirrorPath("/obradni-sine/Sin-9")).toBe("/obradni-sine/Sin-9/");
  });

  it("rejects what a static build cannot serve", () => {
    expect(mirrorPathProblem("/kontakty/")).toBeNull();
    expect(mirrorPathProblem("/a/b-c_d/")).toBeNull();
    expect(mirrorPathProblem("kontakty")).not.toBeNull();
    expect(mirrorPathProblem("/pages/cookies/info.aspx")).not.toBeNull();
    expect(mirrorPathProblem("/info?Lang=cs")).not.toBeNull();
    expect(mirrorPathProblem("/květiny/")).not.toBeNull();
  });

  it("sorts home first, then by path", () => {
    const sorted = sortMirrorPages([
      page("b", { path: "/rakve/" }),
      page("a", { path: "/" }),
      page("c", { path: "/kvetiny" }),
    ]);
    expect(sorted.map((entry) => entry.data.path)).toEqual(["/", "/kvetiny", "/rakve/"]);
  });

  it("redirects only aliases that differ from the page path", () => {
    const redirects = mirrorRedirects([
      page("home", { path: "/", aliases: ["/uvod"] }),
      page("kontakt", { path: "/kontakty/", aliases: ["/kontakty", "/kontakt"] }),
    ]);
    expect([...redirects.entries()]).toEqual([
      ["/uvod/", "/"],
      ["/kontakt/", "/kontakty/"],
    ]);
    const html = redirectHtml("/kontakty/", "https://www.example.cz/");
    expect(html).toContain('<link rel="canonical" href="https://www.example.cz/kontakty/">');
    expect(html).toContain('content="0; url=/kontakty/"');
    expect(html).toContain('content="noindex"');
  });
});

describe("menu", () => {
  it("builds a tree ordered by nav.order and drops orphans", () => {
    const nav = buildMirrorNav([
      page("home", { path: "/", nav: { label: "Úvod", order: 1 } }),
      page("sluzby", { path: "/sluzby/", nav: { label: "Služby", order: 3 } }),
      page("hrob", {
        path: "/otevreni-hrobu",
        nav: { label: "Otevření hrobu", parent: "/sluzby", order: 2 },
      }),
      page("hudba", { path: "/hudba", nav: { label: "Hudba", parent: "/sluzby/", order: 1 } }),
      page("orphan", { path: "/x", nav: { label: "X", parent: "/missing", order: 1 } }),
      page("hidden", { path: "/skryta", nav: null }),
      page("kontakt", { path: "/kontakt", nav: { label: "Kontakt", order: 9 } }),
    ]);
    expect(nav.map((item) => item.label)).toEqual(["Úvod", "Služby", "Kontakt"]);
    expect(nav[1]?.children.map((item) => item.href)).toEqual(["/hudba/", "/otevreni-hrobu/"]);
  });
});

describe("text rendering", () => {
  it("renders paragraphs, lists, emphasis and safe links", () => {
    const html = renderText(
      "První odstavec s **tučným** a *kurzívou*.\n\n- jedna\n- dvě [odkaz](/kontakty/)\n\n## Nadpis\n\nŘádek  \nzalomený",
    );
    expect(html).toBe(
      [
        "<p>První odstavec s <strong>tučným</strong> a <em>kurzívou</em>.</p>",
        '<ul><li>jedna</li><li>dvě <a href="/kontakty/">odkaz</a></li></ul>',
        "<h2>Nadpis</h2>",
        "<p>Řádek<br>zalomený</p>",
      ].join("\n"),
    );
  });

  it("escapes HTML and drops unsafe links", () => {
    expect(renderText("<script>x</script> [a](javascript:void) [b](http://x.cz)")).toBe(
      "<p>&lt;script&gt;x&lt;/script&gt; a b</p>",
    );
    expect(renderText("")).toBe("");
  });
});

describe("config", () => {
  it("lets a copied site have no homepage sections, but not a designed one", () => {
    const base = { template: "t", siteUrl: "https://example.invalid", features: {} };
    expect(
      SiteConfig.safeParse({ ...base, mirror: { source: "https://a.cz", capturedAt: "2026-11-16" } }).success,
    ).toBe(true);
    expect(SiteConfig.safeParse(base).success).toBe(false);
  });

  it("pairs a copied site with a copy template (G-005)", () => {
    const config = SiteConfig.parse({
      template: "zrcadlo-test",
      siteUrl: "https://example.invalid",
      features: {},
      mirror: { source: "https://a.cz", capturedAt: "2026-11-16" },
    });
    expect(checkConfigAgainstManifest(config, MIRROR_MANIFEST)).toEqual([]);
    const designed = { ...MIRROR_MANIFEST, kind: "designed" as const };
    expect(checkConfigAgainstManifest(config, designed).map((issue) => issue.path)).toEqual(["mirror"]);
    const withoutMirror = { ...config, mirror: null };
    expect(checkConfigAgainstManifest(withoutMirror, MIRROR_MANIFEST).map((issue) => issue.path)).toEqual([
      "mirror",
    ]);
  });
});

describe("gate on a copied site", () => {
  const good = (): ContentEntry<MirrorPageData>[] => [
    page("home", {
      path: "/",
      layout: "home",
      aliases: ["/uvod"],
      nav: { label: "Úvod", order: 1 },
      blocks: [
        { type: "hero", heading: "Pohřební služba", image: PLACEHOLDER_IMAGE },
        { type: "cards", items: [{ title: "Kontakt", href: "/kontakty", image: PLACEHOLDER_IMAGE }] },
      ],
    }),
    page("kontakty", { path: "/kontakty/", nav: { label: "Kontakt", order: 2 } }),
  ];

  it("skips the core page set and passes prototype with placeholder markers", () => {
    const findings = runGate(mirrorSite(good()), { mode: "prototype", now: NOW, manifest: MIRROR_MANIFEST });
    expect(findings.filter((finding) => finding.level === "error")).toEqual([]);
    expect(findings.some((finding) => finding.rule === "G-002")).toBe(false);
    expect(findings.filter((finding) => finding.rule === "G-032")).toHaveLength(2);
  });

  it("imports the placeholder file the blocks reference", () => {
    expect(collectReferencedMediaFiles(mirrorSite(good()))).toContain("placeholder-4x3.svg");
  });

  it("reports unservable and duplicate paths (G-100)", () => {
    const pages = good();
    pages.push(page("dup", { path: "/kontakty" }), page("aspx", { path: "/info.aspx" }));
    const findings = runGate(mirrorSite(pages), { mode: "prototype", now: NOW });
    expect(findings.filter((finding) => finding.rule === "G-100")).toHaveLength(2);
  });

  it("needs a home page (G-100)", () => {
    const findings = runGate(mirrorSite([page("kontakty", { path: "/kontakty/" })]), {
      mode: "prototype",
      now: NOW,
    });
    expect(rulesOf(findings.filter((finding) => finding.rule === "G-100"))).toEqual(["G-100:error"]);
  });

  it("checks menu parents (G-101) and internal links (G-102)", () => {
    const pages = good();
    pages.push(
      page("child", {
        path: "/child",
        nav: { label: "Dítě", parent: "/nikde", order: 1 },
        blocks: [{ type: "prose", text: "Viz [stránku](/neexistuje/) a [úvod](/uvod)." }],
      }),
    );
    const findings = runGate(mirrorSite(pages), { mode: "prototype", now: NOW });
    expect(findings.filter((finding) => finding.rule === "G-101")).toHaveLength(1);
    const links = findings.filter((finding) => finding.rule === "G-102");
    expect(links.map((finding) => finding.level)).toEqual(["warning"]);
  });

  it("warns about quoted phone numbers instead of failing (G-103)", () => {
    const pages = good();
    pages.push(page("tel", { path: "/tel", blocks: [{ type: "prose", text: "Volejte 603 861 635." }] }));
    const findings = runGate(mirrorSite(pages), { mode: "production", now: NOW });
    expect(findings.some((finding) => finding.rule === "G-030")).toBe(false);
    expect(rulesOf(findings.filter((finding) => finding.rule === "G-103"))).toEqual(["G-103:warning"]);
  });

  it("checks layouts against the copy template (G-005)", () => {
    const pages = good();
    pages.push(page("odd", { path: "/odd", layout: "gallery" }));
    const findings = runGate(mirrorSite(pages), { mode: "prototype", now: NOW, manifest: MIRROR_MANIFEST });
    expect(findings.filter((finding) => finding.rule === "G-005").map((finding) => finding.path)).toEqual([
      "layout",
    ]);
  });

  it("keeps production blocked while photos are placeholders (G-032)", () => {
    const findings = runGate(mirrorSite(good()), { mode: "production", now: NOW });
    expect(findings.some((finding) => finding.rule === "G-032" && finding.level === "error")).toBe(true);
  });

  it("lets a block text start at H3 under the block's heading (G-035)", () => {
    const pages = good();
    pages.push(
      page("info", {
        path: "/info",
        blocks: [
          { type: "prose", heading: "Sekce", text: "### Podsekce\n\nText." },
          { type: "prose", text: "### Bez nadpisu bloku" },
        ],
      }),
    );
    const findings = runGate(mirrorSite(pages), { mode: "prototype", now: NOW });
    expect(findings.filter((finding) => finding.rule === "G-035").map((finding) => finding.path)).toEqual([
      "blocks.1.text:1",
    ]);
  });

  it("asks a copied site for a favicon (G-104) until public/ has one", () => {
    const without = runGate({ ...mirrorSite(good()), publicFiles: [] }, { mode: "production", now: NOW });
    expect(rulesOf(without.filter((finding) => finding.rule === "G-104"))).toEqual(["G-104:error"]);
    const prototype = runGate({ ...mirrorSite(good()), publicFiles: [] }, { mode: "prototype", now: NOW });
    expect(rulesOf(prototype.filter((finding) => finding.rule === "G-104"))).toEqual(["G-104:warning"]);
    const withIcon = runGate(
      { ...mirrorSite(good()), publicFiles: ["favicon.ico", "site.webmanifest"] },
      { mode: "production", now: NOW },
    );
    expect(withIcon.some((finding) => finding.rule === "G-104")).toBe(false);
  });

  it("exempts the header/footer entry from paths and layouts but counts its photos", () => {
    const pages = good();
    pages.push(
      page("_chrome", {
        path: "/kontakty/",
        layout: "chrome",
        blocks: [{ type: "figure", anchor: "menu", image: PLACEHOLDER_IMAGE }],
      }),
    );
    const prototype = runGate(mirrorSite(pages), { mode: "prototype", now: NOW, manifest: MIRROR_MANIFEST });
    expect(prototype.some((finding) => finding.rule === "G-100" || finding.rule === "G-005")).toBe(false);
    expect(prototype.filter((finding) => finding.rule === "G-032")).toHaveLength(3);
  });

  it("leaves a designed site's gate unchanged", () => {
    const findings = runGate(fixture, { mode: "prototype", now: NOW });
    expect(findings.some((finding) => finding.rule.startsWith("G-10"))).toBe(false);
  });
});
