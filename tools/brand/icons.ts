/**
 * Browser icons for a client site from one square icon (the brand board's favicon / app icon).
 *
 *   npm run brand:icons -- <client-id> <icon.png> [--background #0B3D2C]
 *
 * Writes clients/<id>/public/ (core serves it from the site root and SeoHead links what exists,
 * core/media/site-icons.ts): favicon.ico (16, 32, 48 px), apple-touch-icon.png (180 px),
 * android-chrome-192x192.png and -512x512.png, the maskable 192/512 variants and
 * site.webmanifest (name from company.json, colours from the brand profile). A non-square source
 * is centre-cropped. Transparent areas are filled with --background (default: the brand's
 * primary colour) wherever a platform needs a full square (touch and maskable icons).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { loadValidatedContent } from "../../core/content/snapshot.ts";
import { sitePublicDir, SITE_ICON_FILES } from "../../core/media/site-icons.ts";
import { parseArgs, stringFlag } from "../lib/args.ts";
import { REPO_ROOT } from "../lib/repo.ts";
import { clientPath } from "../client/clients.ts";

export interface IconOptions {
  /** Square (or centre-cropped) source image: PNG, JPEG or WebP. */
  source: string;
  outDir: string;
  name: string;
  shortName: string;
  /** Fills transparency for full-square icons; also the manifest theme colour. */
  background: string;
  /** The page ground, for the manifest's splash background. */
  pageBackground: string;
}

const ICO_SIZES = [16, 32, 48];
const ANDROID_SIZES = [192, 512];

async function squarePng(source: string, size: number, background: string | null): Promise<Buffer> {
  let image = sharp(source).resize(size, size, { fit: "cover", position: "centre", kernel: "lanczos3" });
  if (background !== null) {
    image = image.flatten({ background });
  }
  return image.png().toBuffer();
}

/** An .ico holding PNG images (every current browser reads PNG-in-ICO). */
export function icoFromPngs(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries: Buffer[] = [];
  let offset = 6 + 16 * images.length;
  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(image.size % 256, 0);
    entry.writeUInt8(image.size % 256, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += image.png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

export async function generateSiteIcons(options: IconOptions): Promise<string[]> {
  await mkdir(options.outDir, { recursive: true });
  const written: string[] = [];
  const write = async (name: string, data: Buffer | string): Promise<void> => {
    await writeFile(path.join(options.outDir, name), data);
    written.push(name);
  };

  const icoImages = [];
  for (const size of ICO_SIZES) {
    icoImages.push({ size, png: await squarePng(options.source, size, null) });
  }
  await write(SITE_ICON_FILES.ico, icoFromPngs(icoImages));
  await write(SITE_ICON_FILES.appleTouch, await squarePng(options.source, 180, options.background));

  const manifestIcons = [];
  for (const size of ANDROID_SIZES) {
    const any = `android-chrome-${size}x${size}.png`;
    const maskable = `maskable-${size}x${size}.png`;
    await write(any, await squarePng(options.source, size, null));
    await write(maskable, await squarePng(options.source, size, options.background));
    manifestIcons.push({ src: `/${any}`, sizes: `${size}x${size}`, type: "image/png", purpose: "any" });
    manifestIcons.push({
      src: `/${maskable}`,
      sizes: `${size}x${size}`,
      type: "image/png",
      purpose: "maskable",
    });
  }
  const manifest = {
    name: options.name,
    short_name: options.shortName,
    icons: manifestIcons,
    theme_color: options.background,
    background_color: options.pageBackground,
    display: "standalone",
    start_url: "/",
  };
  await write(SITE_ICON_FILES.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
  return written;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const [id, source] = args.positional;
  if (id === undefined || source === undefined) {
    throw new Error("Usage: npm run brand:icons -- <client-id> <icon.png> [--background #RRGGBB]");
  }
  const dir = clientPath(id);
  const { content, problems } = await loadValidatedContent(dir);
  if (content === null) {
    const list = problems.map((problem) => `  ${problem.file} ${problem.path}: ${problem.message}`);
    throw new Error(`The client's content does not validate:\n${list.join("\n")}`);
  }
  const brand = content.config.brand;
  let background = stringFlag(args, "background") ?? brand?.colors.primary ?? "#FFFFFF";
  if (!/^#[0-9a-f]{6}$/i.test(background)) {
    throw new Error(`--background must be a hex colour like #0B3D2C, not "${background}".`);
  }
  background = background.toUpperCase();
  const pageBackground = brand?.colors.ground ?? "#FFFFFF";
  const name = content.company.brandName;
  const outDir = sitePublicDir(dir);
  const written = await generateSiteIcons({
    source: path.resolve(source),
    outDir,
    name,
    shortName: name.split(" ").slice(-1)[0] ?? name,
    background,
    pageBackground,
  });
  console.log(`${path.relative(REPO_ROOT, outDir)}/: ${written.join(", ")}`);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`brand:icons failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
