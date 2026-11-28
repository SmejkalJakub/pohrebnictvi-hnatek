/**
 * Astro-runtime loaders: the ONLY way templates obtain content (template-contract §5).
 * Singletons and config come from the integration's virtual module; collections from astro:content.
 */
import { getCollection, render, type CollectionEntry } from "astro:content";
import * as data from "virtual:site-core/data";
import { SiteConfig } from "./config.ts";
import {
  Company,
  Contact,
  EmergencyTransport,
  IllustrationSet,
  LandscapeSet,
  PlaceSet,
  LegalInfo,
  OfficeHours,
  Pricing,
  type IllustrationSlot,
  type ImageRef,
  type LandscapeImage,
  type Place,
  type PageId,
  type MirrorBlock,
} from "./schemas.ts";
import { isCollectionEnabled, isNoticeLive } from "../gate/visibility.ts";
import {
  buildMirrorNav,
  isMirrorChrome,
  normalizeMirrorPath,
  sortMirrorPages,
  type MirrorNavItem,
} from "./mirror.ts";
import {
  buildDocumentView,
  buildNoticeIndex,
  buildNoticeView,
  buildPersonView,
  buildPricingView,
  buildSiteContext,
  groupFaq,
  buildHomeImagery,
  sortCatalogue,
  sortDocuments,
  sortGuidance,
  sortPeople,
  sortServices,
  type DocumentView,
  type FaqGroup,
  type HomeImagery,
  type NoticeIndex,
  type NoticeView,
  type PersonView,
  type PricingView,
  type SiteContext,
} from "./view-models.ts";

export * from "./view-models.ts";

function parseOrThrow<T>(
  name: string,
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: unknown } },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(`${name} failed validation; run npm run validate for details.`);
  }
  return result.data;
}

let cachedContext: SiteContext | null = null;

export async function getSiteContext(): Promise<SiteContext> {
  if (cachedContext !== null && data.mode === "production") {
    return cachedContext;
  }
  const pages = await getCollection("pages");
  cachedContext = buildSiteContext({
    mode: data.mode,
    config: parseOrThrow("site.config.ts", SiteConfig, data.config),
    company: parseOrThrow("company.json", Company, data.company),
    contact: parseOrThrow("contact.json", Contact, data.contact),
    officeHours: parseOrThrow("office-hours.json", OfficeHours, data.officeHours),
    emergency: parseOrThrow("emergency.json", EmergencyTransport, data.emergency),
    pricing: parseOrThrow("pricing.json", Pricing, data.pricing),
    pages,
    legal: loadLegal(),
  });
  return cachedContext;
}

function loadLegal(): LegalInfo | null {
  if (data.legal === null) {
    return null;
  }
  return parseOrThrow("legal.json", LegalInfo, data.legal);
}

/** "Today" of this build (YYYY-MM-DD): SITE_BUILD_DATE, pinnedBuildDate or the Prague date. */
export const buildDate: string = data.buildDate;

async function findPage(id: PageId) {
  const pages = await getCollection("pages");
  return pages.find((page) => page.id === id);
}

async function loadPage(entry: CollectionEntry<"pages">, id: PageId) {
  const { Content } = await render(entry);
  const body = entry.body ?? "";
  return { id, data: entry.data, Content, hasBody: body.trim() !== "" };
}

export type LoadedPage = Awaited<ReturnType<typeof loadPage>>;

/** A required page (gate G-002 guarantees it exists). `hasBody` is false for an empty Markdown body. */
export async function getPage(id: PageId): Promise<LoadedPage> {
  const entry = await findPage(id);
  if (entry === undefined) {
    throw new Error(`Page "${id}" is missing (gate G-002).`);
  }
  return loadPage(entry, id);
}

/** An optional page such as `ochrana-osobnich-udaju`: null when its file does not exist. */
export async function getOptionalPage(id: PageId): Promise<LoadedPage | null> {
  const entry = await findPage(id);
  if (entry === undefined) {
    return null;
  }
  return loadPage(entry, id);
}

export async function hasPage(id: PageId): Promise<boolean> {
  return (await findPage(id)) !== undefined;
}

/** Real photos for the homepage (view-models.ts buildHomeImagery). */
export async function getHomeImagery(): Promise<HomeImagery> {
  const about = await findPage("o-nas");
  let aboutData = null;
  if (about !== undefined) {
    aboutData = about.data;
  }
  return buildHomeImagery({ about: aboutData, flowers: await getFlowers(), coffins: await getCoffins() });
}

export async function getServices(): Promise<CollectionEntry<"services">[]> {
  return sortServices(await getCollection("services"));
}

export async function getGuidance(): Promise<CollectionEntry<"guidance">[]> {
  return sortGuidance(await getCollection("guidance"));
}

export async function getCoffins(): Promise<CollectionEntry<"coffins">[]> {
  return sortCatalogue(await getCollection("coffins"));
}

export async function getFlowers(): Promise<CollectionEntry<"flowers">[]> {
  return sortCatalogue(await getCollection("flowers"));
}

// ---------------------------------------------------------------------------
// Optional content types (content-contract §6.13–§6.17). Each returns nothing while its feature
// is off, so a template can call them unconditionally.
// ---------------------------------------------------------------------------

export interface LoadedNotice {
  view: NoticeView;
  /** Rendered Markdown body (the notice text); check `hasBody` first. */
  Content: Awaited<ReturnType<typeof render>>["Content"];
  hasBody: boolean;
}

/** Live notices (published, inside publishFrom–publishUntil on the build date), with their bodies. */
export async function getNotices(): Promise<LoadedNotice[]> {
  const site = await getSiteContext();
  const visibility = { config: site.config, pricing: parseOrThrow("pricing.json", Pricing, data.pricing) };
  if (!site.config.features.notices) {
    return [];
  }
  const entries = (await getCollection("notices")).filter((entry) =>
    isNoticeLive(entry.data, visibility, data.buildDate),
  );
  const officeEmail = site.contact.emails[0]?.address ?? null;
  const loaded: LoadedNotice[] = [];
  for (const entry of entries) {
    const { Content } = await render(entry);
    const view = buildNoticeView(entry, {
      siteUrl: site.config.siteUrl,
      buildDate: data.buildDate,
      officeEmail,
    });
    loaded.push({ view, Content, hasBody: (entry.body ?? "").trim() !== "" });
  }
  return loaded.sort((a, b) => a.view.id.localeCompare(b.view.id));
}

/** The /oznameni/ list: upcoming ceremonies first, then recent notices; unlisted notices omitted. */
export async function getNoticeIndex(): Promise<NoticeIndex> {
  const notices = await getNotices();
  return buildNoticeIndex(notices.map((notice) => notice.view));
}

/** Published people, by order then name (empty while features.people is off). */
export async function getPeople(): Promise<PersonView[]> {
  const site = await getSiteContext();
  if (!isCollectionEnabled("people", site)) {
    return [];
  }
  return sortPeople(await getCollection("people")).map(buildPersonView);
}

/** Published questions grouped by topic; render each entry's answer with `render(entry)`. */
export async function getFaq(): Promise<FaqGroup<CollectionEntry<"faq">>[]> {
  const site = await getSiteContext();
  if (!isCollectionEnabled("faq", site)) {
    return [];
  }
  return groupFaq(await getCollection("faq"));
}

/** Published documents (PDF links under /dokumenty/), empty while features.documents is off. */
export async function getDocuments(): Promise<DocumentView[]> {
  const site = await getSiteContext();
  if (!isCollectionEnabled("documents", site)) {
    return [];
  }
  return sortDocuments(await getCollection("documents")).map(buildDocumentView);
}

/**
 * The client's landscape photos in list order (content-contract §6.18), for full-bleed bands.
 * Empty while features.landscapes is off or the site has no site/landscapes.json.
 */
export async function getLandscapes(): Promise<LandscapeImage[]> {
  const site = await getSiteContext();
  if (!site.config.features.landscapes || data.landscapes === null) {
    return [];
  }
  return parseOrThrow("landscapes.json", LandscapeSet, data.landscapes).images;
}

/**
 * The firm's places in list order (content-contract §6.19), each with an optional photo.
 * Empty while features.places is off or the site has no site/places.json.
 */
export async function getPlaces(): Promise<Place[]> {
  const site = await getSiteContext();
  if (!site.config.features.places || data.places === null) {
    return [];
  }
  return parseOrThrow("places.json", PlaceSet, data.places).places;
}

/**
 * The client's commissioned drawings by slot (content-contract §6.20). Empty while
 * features.illustrations is off or the site has no site/illustrations.json.
 */
export async function getIllustrations(): Promise<Partial<Record<IllustrationSlot, ImageRef>>> {
  const site = await getSiteContext();
  if (!site.config.features.illustrations || data.illustrations === null) {
    return {};
  }
  const set = parseOrThrow("illustrations.json", IllustrationSet, data.illustrations);
  const bySlot: Partial<Record<IllustrationSlot, ImageRef>> = {};
  for (const entry of set.images) {
    bySlot[entry.slot] = entry.image;
  }
  return bySlot;
}

export async function getPricing(): Promise<PricingView | null> {
  return buildPricingView(parseOrThrow("pricing.json", Pricing, data.pricing));
}

// ---------------------------------------------------------------------------
// Copied (mirror) sites, template-contract §11
// ---------------------------------------------------------------------------

/** A published mirror page with its route param (Astro rest param: undefined for "/"). */
export interface LoadedMirrorPage {
  entry: CollectionEntry<"mirror">;
  /** Normalised path with a trailing slash ("/", "/kontakty/"). */
  href: string;
  /** getStaticPaths param for src/pages/[...path].astro ("kontakty", undefined for home). */
  param: string | undefined;
}

/** Published mirror pages, home first, then by path. */
export async function getMirrorPages(): Promise<LoadedMirrorPage[]> {
  const entries = (await getCollection("mirror")).filter(
    (entry) => entry.data.published && !isMirrorChrome(entry),
  );
  return sortMirrorPages(entries).map((entry) => {
    const href = normalizeMirrorPath(entry.data.path);
    let param: string | undefined;
    if (href !== "/") {
      param = href.replace(/^\/|\/$/g, "");
    }
    return { entry, href, param };
  });
}

/** The site menu from the published mirror pages' `nav` fields. */
export async function getMirrorNav(): Promise<MirrorNavItem[]> {
  const entries = (await getCollection("mirror")).filter((entry) => entry.data.published);
  return buildMirrorNav(entries);
}

/**
 * The blocks of the copied header and footer (the mirror entry with layout "chrome"), or [] when
 * the site has none. Templates find their parts by block anchor ("menu", "footer", …).
 */
export async function getMirrorChrome(): Promise<MirrorBlock[]> {
  const chrome = (await getCollection("mirror")).find(
    (entry) => entry.data.published && isMirrorChrome(entry),
  );
  if (chrome === undefined) {
    return [];
  }
  return chrome.data.blocks;
}

export { renderText } from "../markdown/render-text.ts";
export { MIRROR_CHROME_LAYOUT, normalizeMirrorPath, type MirrorNavItem } from "./mirror.ts";

export { render };
