/**
 * Scaffold a copy template for a copied (mirror) site (template-contract §11).
 *
 *   npm run mirror:template -- <site> --source <old website url>
 *
 * Creates templates/zrcadlo-<site>/ from tools/mirror/starter/: an Astro project wired to core
 * (siteCore integration, brand tokens, SEO head, prototype banner), a manifest of kind "mirror", a
 * catch-all route that renders src/content/mirror/ at the old URLs, unstyled block components with
 * stable m-* class names and a [data-brand] token mapping. Restyle it to match the old website.
 * Refuses to overwrite an existing template.
 */
import { existsSync } from "node:fs";
import { cp, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, requiredFlag } from "../lib/args.ts";
import { REPO_ROOT, TEMPLATES_DIR } from "../lib/repo.ts";

const STARTER = fileURLToPath(new URL("./starter", import.meta.url));

/** "pohrebnictvinovak" → "zrcadlo-pohrebnictvinovak"; ids are ASCII slugs. */
export function mirrorTemplateId(site: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(site)) {
    throw new Error(`Invalid site name "${site}": use lower-case letters, digits and hyphens.`);
  }
  return `zrcadlo-${site}`;
}

async function listFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

export async function scaffoldMirrorTemplate(options: {
  site: string;
  source: string;
  templatesDir?: string;
}): Promise<string> {
  const id = mirrorTemplateId(options.site);
  const dir = path.join(options.templatesDir ?? TEMPLATES_DIR, id);
  if (existsSync(dir)) {
    throw new Error(`${dir} already exists; refusing to overwrite a template.`);
  }
  let host = options.source;
  try {
    host = new URL(options.source).hostname.replace(/^www\./, "");
  } catch {
    throw new Error(
      `--source must be a full address such as https://www.example.cz (got "${options.source}").`,
    );
  }
  await cp(STARTER, dir, { recursive: true });
  for (const file of await listFiles(dir)) {
    const text = await readFile(file, "utf8");
    const replaced = text
      .replaceAll("__ID__", id)
      .replaceAll("__SITE__", host)
      .replaceAll("__SOURCE__", options.source);
    if (replaced !== text) {
      await writeFile(file, replaced, "utf8");
    }
  }
  return dir;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const site = args.positional[0];
  if (site === undefined) {
    throw new Error("Usage: npm run mirror:template -- <site> --source <old website url>");
  }
  const dir = await scaffoldMirrorTemplate({ site, source: requiredFlag(args, "source") });
  const id = path.basename(dir);
  console.log(`Created ${path.relative(REPO_ROOT, dir)}/ (copy template, kind "mirror").`);
  console.log(`Next: npm install (registers the workspace), then`);
  console.log(`  npm run client:new -- <client-id> --template ${id} --mirror <old website url>`);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`mirror:template failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
