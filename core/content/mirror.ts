/**
 * Mirror sites (template-contract §11): pure helpers shared by the gate, the integration, the
 * loaders and the tools. No Astro imports, so Node CLIs and tests can use them.
 */
import type { ImageRef, MirrorBlock, MirrorPage } from "./schemas.ts";

/** One allowed path segment: ASCII letters, digits, "-", "_" and "." (not a file extension). */
const SEGMENT_PATTERN = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/;

/** Extensions an old page may have that a static directory build cannot answer on. */
const FILE_EXTENSION_PATTERN = /\.(aspx?|php|html?|jsp|cgi)$/i;

/**
 * The canonical form of an old URL path: one leading slash, no repeated slashes, a trailing slash
 * ("/kontakty" and "/kontakty//" become "/kontakty/"), lower case left as is. "/" stays "/".
 */
export function normalizeMirrorPath(value: string): string {
  const segments = value
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment !== "");
  if (segments.length === 0) {
    return "/";
  }
  return `/${segments.join("/")}/`;
}

/** Why a path cannot be served by a static build, or null when it can (gate G-100). */
export function mirrorPathProblem(value: string): string | null {
  if (!value.startsWith("/")) {
    return "Cesta musí začínat lomítkem /.";
  }
  if (value.includes("?") || value.includes("#")) {
    return "Cesta nesmí obsahovat ? ani #; dotazy a kotvy statický web neobslouží.";
  }
  const segments = value.split("/").filter((segment) => segment !== "");
  for (const segment of segments) {
    if (FILE_EXTENSION_PATTERN.test(segment)) {
      return `Úsek "${segment}" vypadá jako soubor (.aspx, .php, .html…); statický web jej neobslouží.`;
    }
    if (!SEGMENT_PATTERN.test(segment)) {
      return `Úsek "${segment}" smí obsahovat jen písmena bez diakritiky, číslice, - a _.`;
    }
  }
  return null;
}

/**
 * The layout id of the one mirror entry that is not a page: the copied header and footer's own
 * content (their background photos, the footer's box titles). It is never routed, needs no menu
 * entry, and its images count like any page's (placeholders block production, the media plan
 * fetches them). Copy templates read it with getMirrorChrome().
 */
export const MIRROR_CHROME_LAYOUT = "chrome";

export function isMirrorChrome(page: { data: Pick<MirrorPage, "layout"> }): boolean {
  return page.data.layout === MIRROR_CHROME_LAYOUT;
}

/** Published mirror pages, home first, then by path (stable order for builds and menus). */
export function sortMirrorPages<T extends { data: Pick<MirrorPage, "path"> }>(pages: readonly T[]): T[] {
  return [...pages].sort((a, b) => {
    const left = normalizeMirrorPath(a.data.path);
    const right = normalizeMirrorPath(b.data.path);
    if (left === "/") {
      return -1;
    }
    if (right === "/") {
      return 1;
    }
    return left.localeCompare(right, "cs");
  });
}

export interface MirrorNavItem {
  label: string;
  /** Normalised path with a trailing slash ("/kontakty/"). */
  href: string;
  order: number;
  children: MirrorNavItem[];
}

/**
 * The site menu from the pages' `nav` fields: top-level items by order, each with its children
 * (pages whose `nav.parent` names it). A child whose parent is missing is left out (G-101).
 */
export function buildMirrorNav(
  pages: readonly { data: Pick<MirrorPage, "path" | "nav"> }[],
): MirrorNavItem[] {
  const items = new Map<string, MirrorNavItem & { parent: string | null }>();
  for (const page of pages) {
    const nav = page.data.nav;
    if (nav === null) {
      continue;
    }
    const href = normalizeMirrorPath(page.data.path);
    let parent: string | null = null;
    if (nav.parent !== null) {
      parent = normalizeMirrorPath(nav.parent);
    }
    items.set(href, { label: nav.label, href, order: nav.order, children: [], parent });
  }
  const top: MirrorNavItem[] = [];
  for (const item of items.values()) {
    if (item.parent === null) {
      top.push(item);
      continue;
    }
    const parent = items.get(item.parent);
    if (parent !== undefined) {
      parent.children.push(item);
    }
  }
  const byOrder = (a: MirrorNavItem, b: MirrorNavItem): number => a.order - b.order;
  for (const item of items.values()) {
    item.children.sort(byOrder);
  }
  return top.sort(byOrder).map((item) => stripParent(item));
}

function stripParent(item: MirrorNavItem & { parent?: string | null }): MirrorNavItem {
  return {
    label: item.label,
    href: item.href,
    order: item.order,
    children: item.children.map((child) => stripParent(child)),
  };
}

/**
 * Redirects to write for a mirror site: every alias whose normalised path differs from its page's
 * path → that page's path. Aliases that only differ by slashes need no file (the host answers
 * "/kontakty" with "/kontakty/").
 */
export function mirrorRedirects(
  pages: readonly { data: Pick<MirrorPage, "path" | "aliases"> }[],
): Map<string, string> {
  const redirects = new Map<string, string>();
  for (const page of pages) {
    const target = normalizeMirrorPath(page.data.path);
    for (const alias of page.data.aliases) {
      const from = normalizeMirrorPath(alias);
      if (from !== target) {
        redirects.set(from, target);
      }
    }
  }
  return redirects;
}

/** A small static page that sends the visitor (and search engines) to the page's real address. */
export function redirectHtml(target: string, siteUrl: string | null): string {
  let canonical = target;
  if (siteUrl !== null) {
    canonical = `${siteUrl.replace(/\/$/, "")}${target}`;
  }
  const escaped = escapeAttribute(canonical);
  return [
    "<!doctype html>",
    '<html lang="cs">',
    "<head>",
    '<meta charset="utf-8">',
    "<title>Přesměrování</title>",
    '<meta name="robots" content="noindex">',
    `<link rel="canonical" href="${escaped}">`,
    `<meta http-equiv="refresh" content="0; url=${escapeAttribute(target)}">`,
    "</head>",
    "<body>",
    `<p>Stránka se přesunula na <a href="${escapeAttribute(target)}">${escapeText(target)}</a>.</p>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface MirrorImageUse {
  /** "blocks.2.image", "blocks.3.items.0.image". */
  path: string;
  image: ImageRef;
}

/** Every image of a mirror page's blocks, with its path inside the entry. */
export function mirrorPageImages(blocks: readonly MirrorBlock[]): MirrorImageUse[] {
  const uses: MirrorImageUse[] = [];
  blocks.forEach((block, blockIndex) => {
    if (block.image !== null) {
      uses.push({ path: `blocks.${blockIndex}.image`, image: block.image });
    }
    block.items.forEach((item, itemIndex) => {
      if (item.image !== null) {
        uses.push({ path: `blocks.${blockIndex}.items.${itemIndex}.image`, image: item.image });
      }
    });
  });
  return uses;
}

export interface MirrorTextUse {
  path: string;
  text: string;
  /** The heading level the text sits under (2 under a block heading), for G-035. */
  headingLevel: number;
}

/** Every Markdown string of a mirror page's blocks (block text and item text). */
export function mirrorPageTexts(blocks: readonly MirrorBlock[]): MirrorTextUse[] {
  const uses: MirrorTextUse[] = [];
  blocks.forEach((block, blockIndex) => {
    // A block with a heading renders it as H2, so its texts may start at H3.
    let headingLevel = 1;
    if (block.heading !== null) {
      headingLevel = 2;
    }
    if (block.text.trim() !== "") {
      uses.push({ path: `blocks.${blockIndex}.text`, text: block.text, headingLevel });
    }
    block.items.forEach((item, itemIndex) => {
      if (item.text.trim() !== "") {
        uses.push({ path: `blocks.${blockIndex}.items.${itemIndex}.text`, text: item.text, headingLevel });
      }
    });
  });
  return uses;
}

/** Every internal link (starting with "/") of a mirror page's blocks, for G-102. */
export function mirrorPageLinks(blocks: readonly MirrorBlock[]): { path: string; href: string }[] {
  const links: { path: string; href: string }[] = [];
  const markdownLink = /\]\((\/[^)\s]*)\)/g;
  for (const use of mirrorPageTexts(blocks)) {
    for (const match of use.text.matchAll(markdownLink)) {
      links.push({ path: use.path, href: match[1] as string });
    }
  }
  blocks.forEach((block, blockIndex) => {
    block.items.forEach((item, itemIndex) => {
      if (item.href !== null && item.href.startsWith("/")) {
        links.push({ path: `blocks.${blockIndex}.items.${itemIndex}.href`, href: item.href });
      }
    });
  });
  return links;
}
