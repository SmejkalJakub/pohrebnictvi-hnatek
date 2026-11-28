/**
 * Renders the restricted Markdown of short content strings (mirror block and item texts,
 * template-contract §11) to HTML. Bodies of collection entries still go through Astro's Markdown
 * pipeline; this covers text stored inside frontmatter, which Astro does not render.
 *
 * Supported: paragraphs (blank line), hard line breaks (two trailing spaces or a trailing "\"),
 * "-"/"*" and "1." lists, "##"–"####" headings, **bold**, *italic*, [links](https://… or /path)
 * and mailto: links. Everything is HTML-escaped first, so raw HTML in the text is shown as text.
 */

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function safeHref(href: string): string | null {
  const trimmed = href.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    return trimmed;
  }
  if (/^(https:|mailto:|tel:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/** Inline formatting of one escaped line: links, bold, italic. */
function renderInline(escaped: string): string {
  let html = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, href: string) => {
    // href was escaped with the rest of the line; undo &amp; for the URL check only.
    const target = safeHref(href.replace(/&amp;/g, "&"));
    if (target === null) {
      return label;
    }
    return `<a href="${escapeHtml(target)}">${label}</a>`;
  });
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return html;
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "h"; level: number; text: string };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | null = null;
  const flush = (): void => {
    if (current !== null) {
      blocks.push(current);
      current = null;
    }
  };
  for (const rawLine of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = rawLine.replace(/\s+$/, "");
    const hardBreak = / {2,}$/.test(rawLine) || line.endsWith("\\");
    if (line.trim() === "") {
      flush();
      continue;
    }
    const heading = /^(#{2,4})\s+(.*)$/.exec(line);
    if (heading !== null) {
      flush();
      blocks.push({ kind: "h", level: (heading[1] as string).length, text: heading[2] as string });
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet !== null || numbered !== null) {
      const kind = bullet !== null ? "ul" : "ol";
      const text = (bullet ?? numbered)?.[1] ?? "";
      if (current === null || current.kind !== kind) {
        flush();
        current = { kind, items: [] };
      }
      current.items.push(text);
      continue;
    }
    if (current !== null && current.kind !== "p") {
      // A continuation line of a list item.
      const last = current.items.length - 1;
      current.items[last] = `${current.items[last] ?? ""} ${line.trim()}`;
      continue;
    }
    if (current === null) {
      current = { kind: "p", lines: [] };
    }
    let text = line.replace(/\\$/, "");
    if (hardBreak) {
      text = `${text}\u0000`;
    }
    current.lines.push(text);
  }
  flush();
  return blocks;
}

/** HTML for a restricted-Markdown string ("" for an empty string). */
export function renderText(source: string): string {
  if (source.trim() === "") {
    return "";
  }
  const parts: string[] = [];
  for (const block of parseBlocks(source)) {
    if (block.kind === "h") {
      parts.push(`<h${block.level}>${renderInline(escapeHtml(block.text))}</h${block.level}>`);
      continue;
    }
    if (block.kind === "p") {
      const html = block.lines
        .map(
          (line) =>
            renderInline(escapeHtml(line.replace(/\u0000$/, ""))) + (line.endsWith("\u0000") ? "<br>" : " "),
        )
        .join("")
        .replace(/ $/, "")
        .replace(/<br>$/, "");
      parts.push(`<p>${html}</p>`);
      continue;
    }
    const items = block.items.map((item) => `<li>${renderInline(escapeHtml(item))}</li>`).join("");
    parts.push(`<${block.kind}>${items}</${block.kind}>`);
  }
  return parts.join("\n");
}
