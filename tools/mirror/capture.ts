/**
 * Capture an old website for a copied (mirror) site (template-contract §11).
 *
 *   npm run mirror:capture -- <client-id> <url> [--max 60] [--skip /a,/b]
 *
 * Opens the site in headless Chromium (Playwright), follows its same-site links from <url>, and for
 * every page writes clients/<id>/mirror/capture/<page>.json (regions, content items in reading
 * order with collapsed accordion text, menu, colours, fonts, boxes, image URLs and sizes) and two
 * reference screenshots (1440 px and 375 px wide) in which every photo is blanked out. It never
 * saves a photo: images are recorded as their URLs only, for `npm run mirror:media` later.
 * Cookie banners are hidden in the page; nothing on the site is clicked or submitted.
 *
 * Writes clients/<id>/mirror/capture/pages.json: the page list (path, title, duplicate of, final
 * URL after redirects). The capture folder is Git-ignored: it is working material, not content.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "@playwright/test";
import { parseArgs, stringFlag } from "../lib/args.ts";
import { REPO_ROOT } from "../lib/repo.ts";
import { clientPath } from "../client/clients.ts";
import { crawlKey, crawlTarget, type CrawlTarget } from "./crawl.ts";
import { extractPage, prepareScreenshot, type CapturedPage } from "./extract.ts";
import { captureDir, pageFileStem } from "./paths.ts";

export interface CaptureIndexEntry {
  /** The path as the site links it. */
  path: string;
  /** Key shared by spellings of the same page ("/kontakty/"). */
  key: string;
  /** The URL the browser ended on (after redirects). */
  finalUrl: string;
  title: string;
  /** The JSON file of this page in the capture folder. */
  file: string;
  /** Earlier captured page with the same content (an alias such as "/uvod" for "/"), or null. */
  duplicateOf: string | null;
  /** Other spellings of this page that links used ("/kontakty", "/potrebne-informace//"). */
  spellings: string[];
}

export interface CaptureIndex {
  source: string;
  capturedAt: string;
  pages: CaptureIndexEntry[];
  /** Links the capture did not follow because of --max. */
  notFollowed: string[];
}

async function openPage(browser: Browser, url: string, width: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(url, { waitUntil: "networkidle", timeout: 60_000 });
  return page;
}

async function screenshot(page: Page, file: string): Promise<void> {
  await page.evaluate(prepareScreenshot);
  await page.waitForTimeout(300);
  await page.screenshot({ path: file, fullPage: true });
}

export async function capture(options: {
  clientDir: string;
  url: string;
  max: number;
  skip: string[];
  today: string;
  log?: (line: string) => void;
}): Promise<CaptureIndex> {
  const log = options.log ?? ((): void => {});
  const outDir = captureDir(options.clientDir);
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const start = crawlTarget(options.url, options.url);
  if (start === null) {
    throw new Error(`Cannot capture ${options.url}: not an http(s) page address.`);
  }
  const skipped = new Set(options.skip.map((value) => crawlKey(value)));
  const queue: CrawlTarget[] = [start];
  const seen = new Map<string, CrawlTarget>([[crawlKey(start.path), start]]);
  const spellings = new Map<string, Set<string>>([[crawlKey(start.path), new Set([start.path])]]);
  const index: CaptureIndex = { source: options.url, capturedAt: options.today, pages: [], notFollowed: [] };
  const fingerprints = new Map<string, string>();

  const browser = await chromium.launch();
  try {
    while (queue.length > 0) {
      const target = queue.shift() as CrawlTarget;
      const key = crawlKey(target.path);
      if (index.pages.length >= options.max) {
        index.notFollowed.push(target.path);
        continue;
      }
      log(`capture ${target.path}`);
      const page = await openPage(browser, target.url, 1440);
      const data: CapturedPage = await page.evaluate(extractPage);
      const stem = pageFileStem(key);
      await screenshot(page, path.join(outDir, `${stem}.1440.png`));
      await page.close();
      const phone = await openPage(browser, target.url, 375);
      await screenshot(phone, path.join(outDir, `${stem}.375.png`));
      await phone.close();
      await writeFile(path.join(outDir, `${stem}.json`), `${JSON.stringify(data, null, 2)}\n`, "utf8");

      const duplicateOf = fingerprints.get(data.fingerprint) ?? null;
      if (duplicateOf === null) {
        fingerprints.set(data.fingerprint, key);
      }
      index.pages.push({
        path: target.path,
        key,
        finalUrl: data.url,
        title: data.title,
        file: `${stem}.json`,
        duplicateOf,
        spellings: [],
      });
      for (const href of data.links) {
        const next = crawlTarget(href, data.url);
        if (next === null) {
          continue;
        }
        const nextKey = crawlKey(next.path);
        const known = spellings.get(nextKey) ?? new Set<string>();
        known.add(next.path);
        spellings.set(nextKey, known);
        if (seen.has(nextKey) || skipped.has(nextKey)) {
          continue;
        }
        seen.set(nextKey, next);
        queue.push(next);
      }
    }
  } finally {
    await browser.close();
  }
  for (const entry of index.pages) {
    entry.spellings = [...(spellings.get(entry.key) ?? [])]
      .filter((spelling) => spelling !== entry.path)
      .sort();
  }
  await writeFile(path.join(outDir, "pages.json"), `${JSON.stringify(index, null, 2)}\n`, "utf8");
  return index;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const [id, url] = args.positional;
  if (id === undefined || url === undefined) {
    throw new Error("Usage: npm run mirror:capture -- <client-id> <url> [--max 60] [--skip /a,/b]");
  }
  const clientDir = clientPath(id);
  const max = Number(stringFlag(args, "max") ?? "60");
  const skip = (stringFlag(args, "skip") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value !== "");
  const today = new Date().toISOString().slice(0, 10);
  const index = await capture({ clientDir, url, max, skip, today, log: (line) => console.log(line) });
  const relative = path.relative(REPO_ROOT, captureDir(clientDir));
  console.log(`\nCaptured ${index.pages.length} page(s) into ${relative}/ (no photos saved).`);
  for (const entry of index.pages) {
    let note = "";
    if (entry.duplicateOf !== null) {
      note = `  (same content as ${entry.duplicateOf}: make it an alias)`;
    }
    console.log(`  ${entry.path}  ${entry.title}${note}`);
  }
  if (index.notFollowed.length > 0) {
    console.log(`\nNot followed (--max ${max}): ${index.notFollowed.join(", ")}`);
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`mirror:capture failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
