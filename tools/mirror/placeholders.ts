/**
 * Placeholder graphics in the exact proportions of the old website's photos (template-contract §11).
 * A copied site shows these until `npm run mirror:media` (or the client) supplies the real photos.
 */
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const rest = x % y;
    x = y;
    y = rest;
  }
  return x;
}

/** The reduced proportion of a size ("1920×1440" → [4, 3]); a fallback of 4:3 for unknown sizes. */
export function aspectOf(width: number, height: number): [number, number] {
  if (!(width > 0) || !(height > 0)) {
    return [4, 3];
  }
  const w = Math.round(width);
  const h = Math.round(height);
  const divisor = gcd(w, h);
  return [w / divisor, h / divisor];
}

export function placeholderFileName(width: number, height: number): string {
  const [w, h] = aspectOf(width, height);
  return `placeholder-${w}x${h}.svg`;
}

/** A plain, obviously neutral SVG of the given proportion (no text: the page shows the label). */
export function placeholderSvg(width: number, height: number): string {
  const [w, h] = aspectOf(width, height);
  // Scale the viewBox so stroke widths stay visible whatever the proportion.
  const scale = 1200 / Math.max(w, h);
  const vw = Math.round(w * scale);
  const vh = Math.round(h * scale);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}">`,
    `<rect width="${vw}" height="${vh}" fill="#E4E2DD"/>`,
    `<path d="M0 0L${vw} ${vh}M${vw} 0L0 ${vh}" stroke="#CFCCC5" stroke-width="4"/>`,
    "</svg>",
    "",
  ].join("\n");
}

/** Writes the placeholder for this proportion into the media folder unless it exists; returns its name. */
export async function ensurePlaceholder(mediaDir: string, width: number, height: number): Promise<string> {
  const name = placeholderFileName(width, height);
  const file = path.join(mediaDir, name);
  if (!existsSync(file)) {
    await writeFile(file, placeholderSvg(width, height), "utf8");
  }
  return name;
}
