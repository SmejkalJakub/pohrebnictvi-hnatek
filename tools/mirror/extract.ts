/// <reference lib="dom" />
/**
 * The in-page part of `npm run mirror:capture` (template-contract §11). `extractPage` runs inside
 * the old website's page through Playwright's page.evaluate, so it must be self-contained: no
 * imports, no closures over module values. It reads; it never changes the page or fetches anything.
 *
 * Output: the page's regions (header, sections, footer) in document order, each with its colours,
 * font and box, and its content items in reading order (headings, paragraphs, list items, links,
 * buttons, images, background images, iframes), including text hidden in collapsed accordions.
 * Images are recorded as URLs and sizes only.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CapturedItem {
  kind: "heading" | "text" | "list-item" | "link" | "button" | "image" | "background" | "iframe";
  /** h1–h6 for headings. */
  level?: number;
  text?: string;
  href?: string;
  src?: string;
  alt?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  /** For an image inside a link to an image file: that file (the old site opens it full size). */
  opensFullSize?: string;
  /** Inside a collapsed accordion, tab or other hidden element. */
  hidden: boolean;
  box: Box;
  color?: string;
  fontFamily?: string;
  fontSize?: string;
  fontWeight?: string;
}

export interface CapturedRegion {
  role: "header" | "footer" | "section";
  tag: string;
  className: string;
  box: Box;
  background: string;
  backgroundImage: string | null;
  color: string;
  items: CapturedItem[];
}

/**
 * A visual layer the copy must keep: a gradient or translucent wash over a photo, a white panel,
 * a card shadow or rounded corners. Photo URLs inside gradients are shortened to "url(…)".
 */
export interface CapturedLayer {
  className: string;
  box: Box;
  backgroundColor: string;
  gradient: string | null;
  boxShadow: string | null;
  borderRadius: string | null;
}

export interface CapturedNavItem {
  label: string;
  href: string | null;
  children: CapturedNavItem[];
}

export interface CapturedPage {
  url: string;
  title: string;
  metaDescription: string | null;
  lang: string | null;
  /** Normalised visible text of the main content, to spot duplicate pages ("/uvod" = "/"). */
  fingerprint: string;
  nav: CapturedNavItem[];
  regions: CapturedRegion[];
  /** Every link on the page (for the crawl). */
  links: string[];
  /** Washes, panels, shadows and rounded corners inside the regions, top to bottom. */
  layers: CapturedLayer[];
  /** Images that open full size when clicked (a lightbox on the old site), by gallery. */
  lightboxes: { images: number; firstImage: string }[];
  fonts: { body: string; headings: string[] };
}

export function extractPage(): CapturedPage {
  const round = (value: number): number => Math.round(value);
  const boxOf = (element: Element): Box => {
    const rect = element.getBoundingClientRect();
    return {
      x: round(rect.left + window.scrollX),
      y: round(rect.top + window.scrollY),
      w: round(rect.width),
      h: round(rect.height),
    };
  };
  const clean = (value: string | null | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();
  // A cookie or consent banner: an element below <body> named like one that floats over the page
  // (fixed, sticky or absolute) or holds no page heading. <body> classes such as
  // "gdpr-infobar-visible" never count, or the whole page would be dropped.
  const overlayPattern = /cookie|consent|gdpr|cb-popup|cmplz|onetrust|cookiebot/i;
  const isOverlayRoot = (node: Element): boolean => {
    if (node === document.body || node === document.documentElement) {
      return false;
    }
    const className = typeof node.className === "string" ? node.className : "";
    if (!overlayPattern.test(`${node.id} ${className}`)) {
      return false;
    }
    const position = getComputedStyle(node).position;
    if (position === "fixed" || position === "sticky" || position === "absolute") {
      return true;
    }
    return node.querySelector("h1") === null;
  };
  const isOverlay = (element: Element): boolean => {
    let node: Element | null = element;
    while (node !== null && node !== document.body) {
      if (isOverlayRoot(node)) {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  };
  const isHidden = (element: Element): boolean => {
    let node: Element | null = element;
    while (node !== null && node !== document.body) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") {
        return true;
      }
      node = node.parentElement;
    }
    return false;
  };
  const backgroundUrl = (element: Element): string | null => {
    const match = /url\(["']?([^"')]+)["']?\)/.exec(getComputedStyle(element).backgroundImage);
    if (match === null || match[1] === undefined || match[1].startsWith("data:")) {
      return null;
    }
    return new URL(match[1], location.href).href;
  };

  const imageFilePattern = /\.(jpe?g|png|webp|avif|gif)(\?.*)?$/i;

  // Regions: real header/footer elements and the common site-builder sections, outermost only.
  const regionSelector = [
    "header",
    "footer",
    "section",
    ".et-l--header",
    ".et-l--footer",
    ".et_pb_section",
    ".elementor-section",
    ".e-con",
    "[data-elementor-type='header']",
    "[data-elementor-type='footer']",
    "#header",
    "#footer",
    "#top-header",
  ].join(", ");
  let regionElements = Array.from(document.querySelectorAll(regionSelector)).filter(
    (element) =>
      element !== document.body && !isOverlay(element) && (element as HTMLElement).offsetHeight > 20,
  );
  regionElements = regionElements.filter(
    (element) => !regionElements.some((other) => other !== element && other.contains(element)),
  );
  if (regionElements.length === 0) {
    regionElements = Array.from(document.body.children).filter(
      (element) => (element as HTMLElement).offsetHeight > 20,
    );
  }
  regionElements.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);

  const roleOf = (element: Element): CapturedRegion["role"] => {
    const name =
      `${element.tagName} ${element.id} ${typeof element.className === "string" ? element.className : ""}`.toLowerCase();
    if (/footer/.test(name)) {
      return "footer";
    }
    if (/header|top-header/.test(name)) {
      return "header";
    }
    return "section";
  };

  const itemsOf = (root: Element): CapturedItem[] => {
    const items: CapturedItem[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const textTags = new Set(["P", "BLOCKQUOTE", "FIGCAPTION", "DT", "DD", "TD", "TH", "ADDRESS"]);
    let node = walker.currentNode as Element | null;
    while (node !== null) {
      const element = node;
      const tag = element.tagName;
      const style = getComputedStyle(element);
      const base = {
        hidden: isHidden(element),
        box: boxOf(element),
        color: style.color,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
      };
      const background = element === root ? null : backgroundUrl(element);
      if (background !== null) {
        items.push({ kind: "background", src: background, ...base });
      }
      if (
        isOverlay(element) ||
        tag === "SCRIPT" ||
        tag === "STYLE" ||
        tag === "NOSCRIPT" ||
        tag === "TEMPLATE"
      ) {
        node = walker.nextSibling() as Element | null;
        while (node === null && walker.parentNode() !== null) {
          node = walker.nextSibling() as Element | null;
        }
        continue;
      }
      if (/^H[1-6]$/.test(tag)) {
        const text = clean(element.textContent);
        if (text !== "") {
          items.push({ kind: "heading", level: Number(tag.slice(1)), text, ...base });
        }
      } else if (textTags.has(tag)) {
        const text = clean(element.textContent);
        if (text !== "") {
          items.push({ kind: "text", text, ...base });
        }
      } else if (tag === "LI") {
        const hasBlockChild = element.querySelector("p, ul, ol, h1, h2, h3, h4, h5, h6") !== null;
        const text = clean(element.textContent);
        if (!hasBlockChild && text !== "") {
          const link = element.querySelector("a[href]");
          items.push({ kind: "list-item", text, href: link?.getAttribute("href") ?? undefined, ...base });
        }
      } else if (tag === "A") {
        const href = element.getAttribute("href");
        const text = clean(element.textContent);
        const insideText =
          element.closest("p, li, h1, h2, h3, h4, h5, h6, blockquote, figcaption, td") !== null;
        if (href !== null && !insideText && (text !== "" || element.querySelector("img") !== null)) {
          items.push({ kind: "link", text, href, ...base });
        }
      } else if (tag === "BUTTON" || tag === "SUMMARY") {
        const text = clean(element.textContent);
        if (text !== "") {
          items.push({ kind: "button", text, ...base });
        }
      } else if (tag === "IMG") {
        const image = element as HTMLImageElement;
        const link = image.closest("a[href]");
        let opensFullSize: string | undefined;
        if (link !== null && imageFilePattern.test(link.getAttribute("href") ?? "")) {
          opensFullSize = new URL(link.getAttribute("href") ?? "", location.href).href;
        }
        items.push({
          kind: "image",
          src: image.currentSrc || image.src,
          alt: image.getAttribute("alt") ?? "",
          naturalWidth: image.naturalWidth,
          naturalHeight: image.naturalHeight,
          opensFullSize,
          ...base,
        });
      } else if (tag === "IFRAME") {
        items.push({ kind: "iframe", src: element.getAttribute("src") ?? "", ...base });
      } else if (tag === "DIV" || tag === "SPAN" || tag === "STRONG") {
        // Builders often put text straight into a div: take its own text nodes only.
        const own = Array.from(element.childNodes)
          .filter((child) => child.nodeType === Node.TEXT_NODE)
          .map((child) => child.textContent ?? "")
          .join(" ");
        const text = clean(own);
        const insideText =
          element.closest("p, li, h1, h2, h3, h4, h5, h6, a, button, blockquote, td") !== null;
        if (text.length > 1 && !insideText) {
          items.push({ kind: "text", text, ...base });
        }
      }
      node = walker.nextNode() as Element | null;
    }
    return items;
  };

  const regions: CapturedRegion[] = regionElements.map((element) => {
    const style = getComputedStyle(element);
    return {
      role: roleOf(element),
      tag: element.tagName.toLowerCase(),
      className: typeof element.className === "string" ? element.className.slice(0, 160) : "",
      box: boxOf(element),
      background: style.backgroundColor,
      backgroundImage: backgroundUrl(element),
      color: style.color,
      items: itemsOf(element),
    };
  });

  // Menu: of the visible candidate lists, the one with the most linked top-level items (a header
  // also holds contact-icon lists); nested lists become children.
  const linkedItems = (list: Element): number =>
    Array.from(list.children).filter(
      (child) => child.tagName === "LI" && child.querySelector(":scope > a[href]") !== null,
    ).length;
  const navCandidates = Array.from(
    document.querySelectorAll("nav ul, #top-menu, .et-menu, .menu, header ul, .et-l--header ul"),
  ).filter((list) => !isHidden(list) && !isOverlay(list) && list.parentElement?.closest("li") == null);
  let navRoot: Element | null = null;
  for (const list of navCandidates) {
    if (navRoot === null || linkedItems(list) > linkedItems(navRoot)) {
      navRoot = list;
    }
  }
  const navOf = (list: Element | null): CapturedNavItem[] => {
    if (list === null) {
      return [];
    }
    return Array.from(list.children)
      .filter((child) => child.tagName === "LI")
      .map((item) => {
        const link = item.querySelector(":scope > a");
        const sub = item.querySelector(":scope > ul");
        return {
          label: clean(link?.textContent ?? item.firstChild?.textContent ?? ""),
          href: link?.getAttribute("href") ?? null,
          children: navOf(sub),
        };
      })
      .filter((item) => item.label !== "");
  };

  // Layers: every element of a region that washes, panels, shadows or rounds what is under it.
  const layers: CapturedLayer[] = [];
  for (const region of regionElements) {
    for (const element of [region, ...Array.from(region.querySelectorAll("*"))]) {
      const html = element as HTMLElement;
      if (html.offsetHeight < 30 || isOverlay(element)) {
        continue;
      }
      const style = getComputedStyle(element);
      let gradient: string | null = null;
      if (style.backgroundImage.includes("gradient")) {
        gradient = style.backgroundImage.replace(/url\([^)]*\)/g, "url(…)");
      }
      const translucent = /rgba\(.*, (0?\.\d+)\)$/.test(style.backgroundColor);
      let boxShadow: string | null = null;
      if (style.boxShadow !== "none") {
        boxShadow = style.boxShadow;
      }
      let borderRadius: string | null = null;
      if (style.borderRadius !== "0px") {
        borderRadius = style.borderRadius;
      }
      if (gradient === null && !translucent && boxShadow === null && borderRadius === null) {
        continue;
      }
      layers.push({
        className: typeof element.className === "string" ? element.className.slice(0, 80) : element.tagName,
        box: boxOf(element),
        backgroundColor: style.backgroundColor,
        gradient,
        boxShadow,
        borderRadius,
      });
    }
  }

  // Lightboxes: groups of images linking to image files, one per gallery container.
  const lightboxes: { images: number; firstImage: string }[] = [];
  const seenGroups = new Set<Element>();
  for (const link of Array.from(document.querySelectorAll("a[href]"))) {
    if (!imageFilePattern.test(link.getAttribute("href") ?? "") || link.querySelector("img") === null) {
      continue;
    }
    const group =
      link.closest(".et_pb_gallery, .gallery, .elementor-gallery, ul, .et_pb_row") ?? link.parentElement;
    if (group === null || seenGroups.has(group)) {
      continue;
    }
    seenGroups.add(group);
    const images = Array.from(group.querySelectorAll("a[href]")).filter(
      (other) =>
        imageFilePattern.test(other.getAttribute("href") ?? "") && other.querySelector("img") !== null,
    );
    lightboxes.push({
      images: images.length,
      firstImage: new URL(images[0]?.getAttribute("href") ?? "", location.href).href,
    });
  }

  const headingFonts = Array.from(
    new Set(Array.from(document.querySelectorAll("h1, h2, h3")).map((h) => getComputedStyle(h).fontFamily)),
  );
  const main = document.querySelector("main, #main-content, #content, .et-l--post, article") ?? document.body;
  return {
    url: location.href,
    title: document.title,
    metaDescription: document.querySelector("meta[name='description']")?.getAttribute("content") ?? null,
    lang: document.documentElement.getAttribute("lang"),
    fingerprint: clean(main.textContent).slice(0, 4000),
    nav: navOf(navRoot),
    regions,
    links: Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href") ?? ""),
    layers,
    lightboxes,
    fonts: { body: getComputedStyle(document.body).fontFamily, headings: headingFonts },
  };
}

/**
 * Before the reference screenshots: hide cookie and consent banners (the same test as
 * extractPage) and blank out every photo, keeping the layout. Self-contained for page.evaluate.
 */
export function prepareScreenshot(): number {
  const overlayPattern = /cookie|consent|gdpr|cb-popup|cmplz|onetrust|cookiebot/i;
  let hidden = 0;
  for (const element of Array.from(document.body.querySelectorAll("*"))) {
    const className = typeof element.className === "string" ? element.className : "";
    if (!overlayPattern.test(`${element.id} ${className}`)) {
      continue;
    }
    const position = getComputedStyle(element).position;
    const floats = position === "fixed" || position === "sticky" || position === "absolute";
    if (floats || element.querySelector("h1") === null) {
      (element as HTMLElement).style.setProperty("display", "none", "important");
      hidden += 1;
    }
  }
  // Site builders set background photos with !important and specific selectors; an inline
  // !important wins over any stylesheet. Gradients without a photo stay: they are layout.
  for (const element of Array.from(document.querySelectorAll<HTMLElement>("*"))) {
    if (getComputedStyle(element).backgroundImage.includes("url(")) {
      element.style.setProperty("background-image", "none", "important");
    }
  }
  const style = document.createElement("style");
  style.textContent =
    "img, picture, video, iframe { visibility: hidden !important; } " +
    "html body *::before, html body *::after { background-image: none !important; }";
  document.head.append(style);
  return hidden;
}
