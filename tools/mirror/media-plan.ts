/**
 * The photo plan of a copied (mirror) site (template-contract §11).
 *
 *   npm run mirror:media-plan -- <client-id>
 *
 * Lists every image of src/content/mirror/ that is still a placeholder, with the address of the
 * original on the old website (`originalUrl`) and the file name the real photo will get. Writes
 * clients/<id>/mirror/media-plan.json (tracked: it is the record of where each photo came from).
 * Downloads nothing; `npm run mirror:media` does that later, from this plan.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mirrorPageImages } from "../../core/content/mirror.ts";
import { loadValidatedContent, type ValidatedContent } from "../../core/content/snapshot.ts";
import { parseArgs } from "../lib/args.ts";
import { REPO_ROOT } from "../lib/repo.ts";
import { clientPath } from "../client/clients.ts";
import { mediaPlanFile, mirrorDir } from "./paths.ts";

export interface MediaPlanEntry {
  /** The mirror page file, relative to the client folder. */
  file: string;
  /** Where the image sits in that file ("blocks.2.items.0.image"). */
  path: string;
  /** The placeholder shown now. */
  placeholder: string;
  /** The photo on the old website, or null when it was not recorded. */
  originalUrl: string | null;
  /** The media file name the real photo will get. */
  target: string;
  alt: string;
}

export interface MediaPlan {
  client: string;
  source: string | null;
  createdAt: string;
  images: MediaPlanEntry[];
}

/** "https://x.cz/wp-content/uploads/2023/Růže bílá.JPG?ver=2" → "ruze-bila.jpg". */
export function targetFileName(originalUrl: string, fallback: string): string {
  let base = fallback;
  try {
    base = decodeURIComponent(new URL(originalUrl).pathname.split("/").pop() ?? fallback);
  } catch {
    base = fallback;
  }
  const extension = (/\.([A-Za-z0-9]+)$/.exec(base)?.[1] ?? "jpg").toLowerCase();
  const stem = base
    .replace(/\.[A-Za-z0-9]+$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  let safeExtension = extension;
  if (!["jpg", "jpeg", "png", "webp", "avif", "svg"].includes(extension)) {
    safeExtension = "jpg";
  }
  return `${stem || "foto"}.${safeExtension}`;
}

export function buildMediaPlan(id: string, content: ValidatedContent, today: string): MediaPlan {
  const images: MediaPlanEntry[] = [];
  const used = new Set<string>();
  for (const page of content.mirror) {
    for (const use of mirrorPageImages(page.data.blocks)) {
      if (use.image.source !== "placeholder") {
        continue;
      }
      const originalUrl = use.image.originalUrl ?? null;
      let target = targetFileName(originalUrl ?? "", `${page.id}-${images.length + 1}.jpg`);
      if (used.has(target)) {
        const dot = target.lastIndexOf(".");
        let counter = 2;
        while (used.has(`${target.slice(0, dot)}-${counter}${target.slice(dot)}`)) {
          counter += 1;
        }
        target = `${target.slice(0, dot)}-${counter}${target.slice(dot)}`;
      }
      used.add(target);
      images.push({
        file: page.file,
        path: use.path,
        placeholder: use.image.file,
        originalUrl,
        target,
        alt: use.image.alt,
      });
    }
  }
  return { client: id, source: content.config.mirror?.source ?? null, createdAt: today, images };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const id = args.positional[0];
  if (id === undefined) {
    throw new Error("Usage: npm run mirror:media-plan -- <client-id>");
  }
  const dir = clientPath(id);
  const { content, problems } = await loadValidatedContent(dir);
  if (content === null) {
    const list = problems.map((problem) => `  ${problem.file} ${problem.path}: ${problem.message}`);
    throw new Error(`The client's content does not validate:\n${list.join("\n")}`);
  }
  const plan = buildMediaPlan(id, content, new Date().toISOString().slice(0, 10));
  await mkdir(mirrorDir(dir), { recursive: true });
  await writeFile(mediaPlanFile(dir), `${JSON.stringify(plan, null, 2)}\n`, "utf8");
  const missing = plan.images.filter((entry) => entry.originalUrl === null).length;
  console.log(`${path.relative(REPO_ROOT, mediaPlanFile(dir))}: ${plan.images.length} placeholder photo(s)`);
  if (missing > 0) {
    console.log(`  ${missing} without originalUrl: the client has to supply those photos.`);
  }
  console.log("Nothing downloaded. Later: npm run mirror:media -- " + id);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`mirror:media-plan failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
