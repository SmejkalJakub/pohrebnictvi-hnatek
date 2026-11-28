/** Which links of an old website the capture follows (pure; template-contract §11). */

/** Paths that are never pages of the site itself. */
const SKIPPED_PREFIXES = ["/wp-", "/feed", "/xmlrpc", "/cdn-cgi/", "/ew/", "/admin", "/login"];

/** File extensions that are downloads or images, not pages. */
const FILE_PATTERN =
  /\.(jpe?g|png|gif|webp|avif|svg|ico|pdf|docx?|xlsx?|pptx?|zip|rar|mp4|mp3|webm|css|js|json|xml|txt|aspx?|php)$/i;

export interface CrawlTarget {
  /** Absolute URL to open. */
  url: string;
  /** The path as the site writes it (kept exactly: "/kontakty", "/potrebne-informace//"). */
  path: string;
}

function sameSite(a: string, b: string): boolean {
  return a.replace(/^www\./, "") === b.replace(/^www\./, "");
}

/**
 * The page a link points to, or null when the capture should not follow it: another site,
 * mailto:/tel:, an anchor on the same page, a query string, a file, or a technical path.
 */
export function crawlTarget(href: string, base: string): CrawlTarget | null {
  const trimmed = href.trim();
  if (trimmed === "" || trimmed.startsWith("#") || /^(mailto|tel|javascript|data):/i.test(trimmed)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(trimmed, base);
  } catch {
    return null;
  }
  const baseUrl = new URL(base);
  if (!/^https?:$/.test(url.protocol) || !sameSite(url.hostname, baseUrl.hostname)) {
    return null;
  }
  if (url.search !== "") {
    return null;
  }
  const pathname = url.pathname;
  if (FILE_PATTERN.test(pathname)) {
    return null;
  }
  if (SKIPPED_PREFIXES.some((prefix) => pathname.toLowerCase().startsWith(prefix))) {
    return null;
  }
  url.hash = "";
  return { url: url.href, path: pathname };
}

/** The key two spellings of the same page share ("/kontakty" and "/kontakty//" → "/kontakty/"). */
export function crawlKey(pathname: string): string {
  const segments = pathname.split("/").filter((segment) => segment !== "");
  if (segments.length === 0) {
    return "/";
  }
  return `/${segments.join("/")}/`;
}
