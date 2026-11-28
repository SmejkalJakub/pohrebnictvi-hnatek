/**
 * Scaffold a new client site (docs/client-workflow.md).
 *
 *   npm run client:new -- <id> --template <rodinna-tradice|dustojna-jednoduchost|nocni-linka|rodinny-rozhovor|krok-za-krokem|zpravodaj|lide-a-misto|v-kapse>
 *
 * Creates clients/<id>/ from the neutral fixture: content in src/content (every entry still
 * placeholder, every price demo), the placeholder graphics in src/assets/media, a site.config.ts
 * with the template's default options and homepage order, and a provenance ledger in which every
 * fact the launch check tracks is UNKNOWN. The result passes validate in prototype mode.
 * Optional content types (notices, people, FAQ, documents, guest and pre-planning pages, landscape
 * photos, places, legal information) are copied only when the template supports them; their features stay off until
 * /site-build switches them on. Refuses to touch an existing client.
 *
 * Copied sites (template-contract §11): with a copy template (manifest kind "mirror") pass
 * `--mirror <old website url>`. Only the site singletons (company, contact, office hours,
 * emergency, pricing with visible: false) and the placeholder graphics are copied, src/content/mirror/
 * starts empty (filled from npm run mirror:capture and /site-mirror) and site.config.ts records
 * the source instead of homepage sections.
 */
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultSectionsFor, type ContentFeature, type TemplateManifest } from "../../core/content/config.ts";
import { loadValidatedContent, type ValidatedContent } from "../../core/content/snapshot.ts";
import { parseArgs, requiredFlag, stringFlag } from "../lib/args.ts";
import { CORE_DIR, REPO_ROOT, loadManifest } from "../lib/repo.ts";
import { CLIENTS_DIR, NEUTRAL_FIXTURE, clientPath } from "./clients.ts";

export interface ScaffoldOptions {
  id: string;
  templateId: string;
  clientsDir?: string;
  /** ISO date written to the ledger (defaults to today). */
  today?: string;
  /** The old website a copied (mirror) site reproduces; required exactly for copy templates. */
  mirrorSource?: string | null;
}

export interface ScaffoldResult {
  dir: string;
  factKeys: string[];
  copyKeys: string[];
}

/**
 * Every ledger key the launch check can ask about (core/gate/launch-check.ts collectTrackedFacts),
 * including the ones that are null in content, so research starts from a complete list.
 */
export function trackedFactKeys(content: ValidatedContent): string[] {
  const keys = [
    "company.brandName",
    "company.legalName",
    "company.legalIds.ico",
    "company.legalIds.dic",
    "company.legalIds.registryEntry",
    "company.legalIds.registeredOffice",
    "company.tradition.publicWording",
    "company.tradition.foundedYear",
    "company.familyOwned",
  ];
  for (const location of content.contact.locations) {
    keys.push(`contact.locations.${location.id}.address`, `contact.locations.${location.id}.geo`);
  }
  for (const phone of content.contact.phones) {
    keys.push(`contact.phones.${phone.id}.number`);
  }
  for (const email of content.contact.emails) {
    keys.push(`contact.emails.${email.id}.address`);
  }
  for (const group of content.officeHours.weekly) {
    keys.push(`office-hours.weekly.${group.id}`);
  }
  keys.push("office-hours.holidayNote", "emergency.phone", "emergency.availability", "emergency.serviceArea");
  if (content.legal !== null) {
    keys.push("legal.adr.name", "legal.adr.url", "legal.complaintsContact");
  }
  for (const person of content.people) {
    keys.push(`people.${person.id}.name`, `people.${person.id}.role`, `people.${person.id}.phone`);
  }
  return keys;
}

/** Fixture paths (relative to src/content) that belong to an optional feature. */
const OPTIONAL_CONTENT: Record<string, ContentFeature> = {
  notices: "notices",
  people: "people",
  faq: "faq",
  documents: "documents",
  "pages/oznameni.md": "notices",
  "pages/pro-ucastniky.md": "guestInfo",
  "pages/pohreb-predem.md": "prePlanning",
  "site/landscapes.json": "landscapes",
  "site/places.json": "places",
  "site/illustrations.json": "illustrations",
};

/** Legal information is not a feature: it is copied when the template renders /pravni-informace/. */
const LEGAL_CONTENT = ["pages/pravni-informace.md", "site/legal.json"];

/** Whether a fixture file or directory (relative to src/content) is copied for this template. */
export function copiesContent(manifest: TemplateManifest, relative: string): boolean {
  const normalised = relative.split(path.sep).join("/");
  for (const [prefix, feature] of Object.entries(OPTIONAL_CONTENT)) {
    if (normalised === prefix || normalised.startsWith(`${prefix}/`)) {
      return manifest.supports[feature] === true;
    }
  }
  if (LEGAL_CONTENT.includes(normalised)) {
    return manifest.pageFields["pravni-informace"] !== undefined;
  }
  return true;
}

function siteConfigSource(manifest: TemplateManifest, configFile: string): string {
  let typesImport = path.relative(path.dirname(configFile), path.join(CORE_DIR, "content", "config.ts"));
  typesImport = typesImport.split(path.sep).join("/");
  if (!typesImport.startsWith(".")) {
    typesImport = `./${typesImport}`;
  }
  const options = Object.entries(manifest.options)
    .map(([name, declaration]) => `    ${name}: ${JSON.stringify(declaration.default)},`)
    .join("\n");
  // Optional features start off, so their homepage sections are left out until switched on.
  const sections = defaultSectionsFor(manifest, {})
    .map((section) => JSON.stringify(section))
    .join(", ");
  return `// Agent-only configuration (template-contract §8). Never edited in the CMS.
// Allowed values: templates/${manifest.id}/template.manifest.ts (options, homepageSections).
// Plain object + \`import type\` only, so Node can load it without a bundler.
import type { SiteConfigInput } from "${typesImport}";

const config = {
  template: ${JSON.stringify(manifest.id)},
  // The real domain is required in production (G-012).
  siteUrl: "https://example.invalid",
  features: { articles: false, contactForm: false, map: "link" },
  homepage: { sections: [${sections}] },
  options: {
${options}
  },
} satisfies SiteConfigInput;

export default config;
`;
}

/** Singletons a copied site keeps (the rest of the fixture is the core page set it does not use). */
const MIRROR_SINGLETONS = [
  "company.json",
  "contact.json",
  "office-hours.json",
  "emergency.json",
  "pricing.json",
];

/** Whether a fixture file or directory (relative to src/content) is copied for a copied site. */
export function copiesMirrorContent(relative: string): boolean {
  const normalised = relative.split(path.sep).join("/");
  if (normalised === "" || normalised === "site") {
    return true;
  }
  return MIRROR_SINGLETONS.some((name) => normalised === `site/${name}`);
}

function mirrorConfigSource(
  manifest: TemplateManifest,
  configFile: string,
  source: string,
  today: string,
): string {
  let typesImport = path.relative(path.dirname(configFile), path.join(CORE_DIR, "content", "config.ts"));
  typesImport = typesImport.split(path.sep).join("/");
  if (!typesImport.startsWith(".")) {
    typesImport = `./${typesImport}`;
  }
  return `// Agent-only configuration (template-contract §8, §11). Never edited in the CMS.
// A copy of an existing website: templates/${manifest.id}/ renders src/content/mirror/ at the old URLs.
// Plain object + \`import type\` only, so Node can load it without a bundler.
import type { SiteConfigInput } from "${typesImport}";

const config = {
  template: ${JSON.stringify(manifest.id)},
  // The real domain is required in production (G-012).
  siteUrl: "https://example.invalid",
  features: { articles: false, contactForm: false, map: "link" },
  mirror: { source: ${JSON.stringify(source)}, capturedAt: ${JSON.stringify(today)} },
  // The brand board (template-contract §8a) goes here: brand: { colors, fonts, mark, source }.
} satisfies SiteConfigInput;

export default config;
`;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function factsLedger(id: string, today: string, keys: string[]): unknown {
  const facts: Record<string, unknown> = {};
  for (const key of keys) {
    facts[key] = {
      value: null,
      status: "UNKNOWN",
      source: null,
      retrievedAt: null,
      verifiedBy: null,
      verifiedAt: null,
      note: null,
    };
  }
  return { client: id, createdAt: today, facts };
}

function contentKey(file: string): string {
  return file.replace(/^src\/content\//, "");
}

function approvalsSkeleton(content: ValidatedContent): { approvals: unknown; copyKeys: string[] } {
  const entries = [
    ...content.pages,
    ...content.services,
    ...content.guidance,
    ...content.coffins,
    ...content.flowers,
    ...content.faq,
    ...content.documents,
  ];
  const copy: Record<string, unknown> = {};
  for (const entry of entries) {
    copy[contentKey(entry.file)] = { status: "DRAFT", approvedBy: null, approvedAt: null };
  }
  const guidance: Record<string, unknown> = {};
  for (const entry of content.guidance) {
    guidance[contentKey(entry.file)] = { reviewedBy: null, reviewedAt: null };
  }
  const approvals = {
    facts: {},
    copy,
    pricing: { status: "NOT_APPROVED", approvedBy: null, approvedAt: null, method: null },
    guidance,
    images: {},
    // Staff consent, one record per person (G-074); only the operator fills it in.
    people: Object.fromEntries(
      content.people.map((person) => [
        `people/${person.id}.md`,
        { consentAt: null, recordedBy: null, method: null },
      ]),
    ),
  };
  return { approvals, copyKeys: Object.keys(copy) };
}

export async function scaffoldClient(options: ScaffoldOptions): Promise<ScaffoldResult> {
  const clientsDir = options.clientsDir ?? CLIENTS_DIR;
  const dir = clientPath(options.id, clientsDir);
  const manifest = await loadManifest(options.templateId);
  if (existsSync(dir)) {
    throw new Error(`${dir} already exists; refusing to overwrite a client. Pick another id or remove it.`);
  }
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const isMirror = manifest.kind === "mirror";
  const mirrorSource = options.mirrorSource ?? null;
  if (isMirror && mirrorSource === null) {
    throw new Error(`"${manifest.id}" is a copy template; pass --mirror <old website url>.`);
  }
  if (!isMirror && mirrorSource !== null) {
    throw new Error(
      `--mirror needs a copy template (manifest kind "mirror"); "${manifest.id}" is a designed template.`,
    );
  }
  if (mirrorSource !== null && !/^https?:\/\//.test(mirrorSource)) {
    throw new Error(`--mirror must be a full address starting with https:// (got "${mirrorSource}").`);
  }
  await mkdir(clientsDir, { recursive: true });
  await mkdir(dir);
  try {
    const fixtureContent = path.join(NEUTRAL_FIXTURE, "src", "content");
    await cp(fixtureContent, path.join(dir, "src", "content"), {
      recursive: true,
      filter: (source) => {
        const relative = path.relative(fixtureContent, source);
        if (isMirror) {
          return copiesMirrorContent(relative);
        }
        return copiesContent(manifest, relative);
      },
    });
    if (isMirror) {
      await mkdir(path.join(dir, "src", "content", "mirror"));
      await writeFile(path.join(dir, "src", "content", "mirror", ".gitkeep"), "", "utf8");
      // A copied site shows the old website's prices (if any) as page text, not the pricing table.
      const pricingFile = path.join(dir, "src", "content", "site", "pricing.json");
      const pricing = JSON.parse(await readFile(pricingFile, "utf8")) as Record<string, unknown>;
      pricing.visible = false;
      await writeFile(pricingFile, json(pricing), "utf8");
    }
    if (manifest.supports.documents || manifest.supports.notices) {
      await cp(
        path.join(NEUTRAL_FIXTURE, "src", "assets", "documents"),
        path.join(dir, "src", "assets", "documents"),
        { recursive: true },
      );
    }
    // Only the neutral placeholder graphics the skeleton content references; client media replaces them.
    await cp(path.join(NEUTRAL_FIXTURE, "src", "assets", "media"), path.join(dir, "src", "assets", "media"), {
      recursive: true,
    });
    const configFile = path.join(dir, "src", "site.config.ts");
    if (mirrorSource !== null) {
      await writeFile(configFile, mirrorConfigSource(manifest, configFile, mirrorSource, today), "utf8");
    } else {
      await writeFile(configFile, siteConfigSource(manifest, configFile), "utf8");
    }

    const { content, problems } = await loadValidatedContent(dir, { configFile });
    if (content === null) {
      const list = problems.map((problem) => `  ${problem.file} ${problem.path}: ${problem.message}`);
      throw new Error(`The neutral fixture does not validate:\n${list.join("\n")}`);
    }
    const factKeys = trackedFactKeys(content);
    const { approvals, copyKeys } = approvalsSkeleton(content);
    await mkdir(path.join(dir, "provenance"));
    await writeFile(
      path.join(dir, "provenance", "facts.json"),
      json(factsLedger(options.id, today, factKeys)),
    );
    await writeFile(path.join(dir, "provenance", "approvals.json"), json(approvals));
    return { dir, factKeys, copyKeys };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const id = args.positional[0];
  if (id === undefined) {
    throw new Error(
      "Usage: npm run client:new -- <id> --template <template id> [--mirror <old website url> for a copy template]",
    );
  }
  const result = await scaffoldClient({
    id,
    templateId: requiredFlag(args, "template"),
    mirrorSource: stringFlag(args, "mirror"),
  });
  const relative = path.relative(REPO_ROOT, result.dir);
  const media = await readdir(path.join(result.dir, "src", "assets", "media"));
  console.log(`Created ${relative}/`);
  const mirrorDir = path.join(result.dir, "src", "content", "mirror");
  if (existsSync(mirrorDir)) {
    console.log(
      `  src/content/site/     neutral singletons (company, contact, hours, emergency); pricing hidden`,
    );
    console.log(`  src/content/mirror/   empty: one page per old URL comes from /site-mirror`);
    console.log(`  src/assets/media/     ${media.length} placeholder graphics`);
    console.log(`  src/site.config.ts    mirror: ${stringFlag(args, "mirror") ?? ""}`);
    console.log(`  provenance/facts.json ${result.factKeys.length} tracked facts, all UNKNOWN`);
    console.log(`\nNext: npm run mirror:capture -- ${id} <url>, then /site-mirror ${id} <url>`);
    return;
  }
  console.log(`  src/content/          neutral skeleton: every entry placeholder, every price demo`);
  console.log(`  src/assets/media/     ${media.length} placeholder graphics (replace with client media)`);
  console.log(`  src/site.config.ts    template defaults`);
  console.log(`  provenance/facts.json ${result.factKeys.length} tracked facts, all UNKNOWN`);
  console.log(`  provenance/approvals.json ${result.copyKeys.length} copy entries, all DRAFT`);
  console.log(`\nNext: /site-research ${id} <url>, or npm run client:validate -- ${id}`);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`client:new failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
