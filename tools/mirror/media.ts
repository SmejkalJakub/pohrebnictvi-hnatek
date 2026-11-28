/**
 * Fetch the real photos of a copied (mirror) site (template-contract §11). The LATER step: run it
 * only when the owner decides the photos are wanted (the proof of concept keeps placeholders).
 *
 *   npm run mirror:media -- <client-id> [--dry-run]
 *
 * Reads clients/<id>/mirror/media-plan.json, downloads each `originalUrl` into
 * src/assets/media/<target>, and points the image in its mirror page at the real file
 * (`source: "existing-website"`, `depicts: "actual-business"`, `rightsConfirmed: false`, the
 * originalUrl kept as the record). Image rights stay unconfirmed: production stays blocked (G-033)
 * until the client confirms them. Entries without an originalUrl are left for the client.
 */
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { splitFrontmatter } from "../../core/content/snapshot.ts";
import { sitePaths } from "../../core/paths.ts";
import { parseArgs } from "../lib/args.ts";
import { clientPath } from "../client/clients.ts";
import type { MediaPlan, MediaPlanEntry } from "./media-plan.ts";
import { mediaPlanFile } from "./paths.ts";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/svg+xml"];

export interface MediaResult {
  downloaded: MediaPlanEntry[];
  skipped: { entry: MediaPlanEntry; reason: string }[];
  /** Placeholder graphics no content uses any more, removed from src/assets/media. */
  pruned: string[];
}

/**
 * Removes placeholder graphics (placeholder-*) that no content references, so the media folder
 * (and the CMS media library of an export) holds only what the site shows.
 */
export async function pruneUnusedPlaceholders(clientDir: string): Promise<string[]> {
  const { mediaDir, contentDir, configFile } = sitePaths(clientDir);
  // Conservative: a file counts as used when its name appears anywhere in the content or config.
  const texts: string[] = [];
  for (const entry of await readdir(contentDir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      texts.push(await readFile(path.join(entry.parentPath, entry.name), "utf8"));
    }
  }
  if (existsSync(configFile)) {
    texts.push(await readFile(configFile, "utf8"));
  }
  const all = texts.join("\n");
  const pruned: string[] = [];
  for (const name of (await readdir(mediaDir)).sort()) {
    if (name.startsWith("placeholder-") && !all.includes(name)) {
      await rm(path.join(mediaDir, name));
      pruned.push(name);
    }
  }
  return pruned;
}

/** Points one image of a mirror page file at the downloaded photo; keeps the rest of the file. */
export function swapImage(source: string, imagePath: string, target: string): string {
  const parts = splitFrontmatter(source);
  if (parts === null) {
    throw new Error("missing frontmatter");
  }
  const document = parseDocument(parts.frontmatter);
  const keys = imagePath.split(".").map((key) => (/^\d+$/.test(key) ? Number(key) : key));
  if (!document.hasIn(keys)) {
    throw new Error(`no image at ${imagePath}`);
  }
  document.setIn([...keys, "file"], target);
  document.setIn([...keys, "source"], "existing-website");
  document.setIn([...keys, "depicts"], "actual-business");
  document.setIn([...keys, "rightsConfirmed"], false);
  return `---\n${document.toString().trimEnd()}\n---\n${parts.body}`;
}

export async function fetchMedia(
  clientDir: string,
  options: { dryRun?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<MediaResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const planFile = mediaPlanFile(clientDir);
  if (!existsSync(planFile)) {
    throw new Error(`${planFile} not found; run npm run mirror:media-plan first.`);
  }
  const plan = JSON.parse(await readFile(planFile, "utf8")) as MediaPlan;
  const { mediaDir } = sitePaths(clientDir);
  const result: MediaResult = { downloaded: [], skipped: [], pruned: [] };
  for (const entry of plan.images) {
    if (entry.originalUrl === null) {
      result.skipped.push({ entry, reason: "no originalUrl: the client supplies this photo" });
      continue;
    }
    if (options.dryRun === true) {
      result.downloaded.push(entry);
      continue;
    }
    const response = await fetchImpl(entry.originalUrl);
    const type = (response.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
    if (!response.ok || !IMAGE_TYPES.includes(type)) {
      result.skipped.push({ entry, reason: `HTTP ${response.status} ${type}` });
      continue;
    }
    await writeFile(path.join(mediaDir, entry.target), Buffer.from(await response.arrayBuffer()));
    const pageFile = path.join(clientDir, entry.file);
    await writeFile(pageFile, swapImage(await readFile(pageFile, "utf8"), entry.path, entry.target), "utf8");
    result.downloaded.push(entry);
  }
  if (options.dryRun !== true) {
    result.pruned = await pruneUnusedPlaceholders(clientDir);
  }
  return result;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const id = args.positional[0];
  if (id === undefined) {
    throw new Error("Usage: npm run mirror:media -- <client-id> [--dry-run]");
  }
  const dryRun = args.flags.has("dry-run");
  const result = await fetchMedia(clientPath(id), { dryRun });
  let verb = "Downloaded";
  if (dryRun) {
    verb = "Would download";
  }
  console.log(`${verb} ${result.downloaded.length} photo(s).`);
  for (const skipped of result.skipped) {
    console.log(`  skipped ${skipped.entry.file} ${skipped.entry.path}: ${skipped.reason}`);
  }
  if (result.pruned.length > 0) {
    console.log(`Removed ${result.pruned.length} placeholder graphic(s) no page uses any more.`);
  }
  if (!dryRun && result.downloaded.length > 0) {
    console.log(`Image rights stay unconfirmed (G-033). Next: npm run client:validate -- ${id}`);
  }
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`mirror:media failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
