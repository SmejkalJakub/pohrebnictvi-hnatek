/**
 * Screenshots of the built copy next to the capture of the old website (template-contract §11).
 *
 *   npm run client:build -- <client-id>
 *   npm run mirror:compare -- <client-id>
 *
 * Serves the built site (templates/<template>/dist) on 127.0.0.1, opens every captured page at
 * its old path, and writes clients/<id>/mirror/capture/<page>.new.1440.png and .new.375.png beside
 * the old site's <page>.1440.png and <page>.375.png. Reads nothing from the old website.
 */
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { loadValidatedContent } from "../../core/content/snapshot.ts";
import { parseArgs } from "../lib/args.ts";
import { REPO_ROOT } from "../lib/repo.ts";
import { clientPath } from "../client/clients.ts";
import type { CaptureIndex } from "./capture.ts";
import { crawlKey } from "./crawl.ts";
import { captureDir, pageFileStem } from "./paths.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain",
};

/** A minimal static server for the built site: "/kontakty/" → kontakty/index.html. */
export function serveStatic(root: string): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    void (async (): Promise<void> => {
      const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
      let file = path.join(root, pathname);
      if (!file.startsWith(root)) {
        response.writeHead(403);
        response.end();
        return;
      }
      if (existsSync(file) && (await stat(file)).isDirectory()) {
        file = path.join(file, "index.html");
      }
      if (!existsSync(file)) {
        response.writeHead(404, { "content-type": "text/plain" });
        response.end("not found");
        return;
      }
      response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
      response.end(await readFile(file));
    })();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    });
  });
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const id = args.positional[0];
  if (id === undefined) {
    throw new Error("Usage: npm run mirror:compare -- <client-id>");
  }
  const clientDir = clientPath(id);
  const { content } = await loadValidatedContent(clientDir);
  if (content === null) {
    throw new Error("The client's content does not validate; run npm run client:validate first.");
  }
  const dist = path.join(REPO_ROOT, "templates", content.config.template, "dist");
  if (!existsSync(path.join(dist, "index.html"))) {
    throw new Error(
      `${path.relative(REPO_ROOT, dist)}/index.html is missing; run npm run client:build -- ${id} first (the client needs a page with path "/" in src/content/mirror/).`,
    );
  }
  const outDir = captureDir(clientDir);
  const index = JSON.parse(await readFile(path.join(outDir, "pages.json"), "utf8")) as CaptureIndex;
  const { server, origin } = await serveStatic(dist);
  const browser = await chromium.launch();
  try {
    for (const entry of index.pages) {
      if (entry.duplicateOf !== null) {
        continue;
      }
      const stem = pageFileStem(crawlKey(entry.path));
      for (const width of [1440, 375]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.goto(`${origin}${crawlKey(entry.path)}`, { waitUntil: "networkidle" });
        // Scroll through the page so lazy images load before the full-page screenshot.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise((resolve) => setTimeout(resolve, 80));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForLoadState("networkidle");
        await page.screenshot({ path: path.join(outDir, `${stem}.new.${width}.png`), fullPage: true });
        await page.close();
      }
      console.log(`  ${entry.path}  → ${stem}.new.1440.png, ${stem}.new.375.png`);
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`Old and new screenshots side by side in ${path.relative(REPO_ROOT, outDir)}/`);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(`mirror:compare failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
