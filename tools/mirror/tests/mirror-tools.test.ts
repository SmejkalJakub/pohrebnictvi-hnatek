/** The mirror tools (template-contract §11): crawl rules, placeholders, media plan, scaffolds. */
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MirrorPage } from "../../../core/content/schemas.ts";
import { loadValidatedContent, splitFrontmatter } from "../../../core/content/snapshot.ts";
import { parse as parseYaml } from "yaml";
import { scaffoldClient } from "../../client/new.ts";
import { crawlKey, crawlTarget } from "../crawl.ts";
import { fetchMedia, swapImage } from "../media.ts";
import { buildMediaPlan, targetFileName } from "../media-plan.ts";
import { pageFileStem } from "../paths.ts";
import { aspectOf, ensurePlaceholder, placeholderFileName } from "../placeholders.ts";
import { mirrorTemplateId, scaffoldMirrorTemplate } from "../template.ts";

let workDir: string;

beforeAll(async () => {
  workDir = await mkdtemp(path.join(os.tmpdir(), "mirror-tools-"));
});

afterAll(async () => {
  await rm(workDir, { recursive: true, force: true });
});

describe("crawl", () => {
  const base = "https://www.example.cz/";

  it("follows same-site pages and keeps the path as written", () => {
    expect(crawlTarget("/kontakty", base)).toEqual({
      url: "https://www.example.cz/kontakty",
      path: "/kontakty",
    });
    expect(crawlTarget("https://example.cz/potrebne-informace//", base)?.path).toBe("/potrebne-informace//");
    expect(crawlTarget("/rakve/#nahore", base)?.url).toBe("https://www.example.cz/rakve/");
  });

  it("skips other sites, files, queries and technical paths", () => {
    for (const href of [
      "https://mapy.cz/x",
      "mailto:a@b.cz",
      "tel:+420123",
      "#obsah",
      "/foto.JPG",
      "/doc.pdf",
      "/pages/cookies/info.aspx",
      "/?p=12",
      "/wp-content/uploads/a.png",
      "/ew/ew_images/image",
    ]) {
      expect(crawlTarget(href, base), href).toBeNull();
    }
  });

  it("groups spellings of one page", () => {
    expect(crawlKey("/kontakty")).toBe("/kontakty/");
    expect(crawlKey("/potrebne-informace//")).toBe("/potrebne-informace/");
    expect(crawlKey("/")).toBe("/");
    expect(pageFileStem("/")).toBe("index");
    expect(pageFileStem("/obradni-sine/sin-9/")).toBe("obradni-sine__sin-9");
  });
});

describe("placeholders", () => {
  it("keeps the original's proportion", () => {
    expect(aspectOf(1920, 1440)).toEqual([4, 3]);
    expect(aspectOf(0, 100)).toEqual([4, 3]);
    expect(placeholderFileName(1585, 779)).toBe("placeholder-1585x779.svg");
  });

  it("writes one file per proportion", async () => {
    const dir = path.join(workDir, "media");
    await mkdir(dir, { recursive: true });
    expect(await ensurePlaceholder(dir, 800, 600)).toBe("placeholder-4x3.svg");
    expect(await ensurePlaceholder(dir, 1600, 1200)).toBe("placeholder-4x3.svg");
    const svg = await readFile(path.join(dir, "placeholder-4x3.svg"), "utf8");
    expect(svg).toContain('viewBox="0 0 1200 900"');
  });
});

describe("media plan and fetch", () => {
  it("names targets after the original file", () => {
    expect(targetFileName("https://x.cz/up/2023/Růže bílá.JPG?v=2", "f.jpg")).toBe("ruze-bila.jpg");
    expect(targetFileName("https://x.cz/image?id=1", "uvod-1.jpg")).toBe("image.jpg");
    expect(targetFileName("", "uvod-1.jpg")).toBe("uvod-1.jpg");
  });

  it("swaps one image and keeps the rest of the file", () => {
    const source = [
      "---",
      "path: /",
      "title: Úvod",
      "layout: home",
      "blocks:",
      "  - type: hero",
      "    image:",
      "      file: placeholder-4x3.svg",
      "      alt: Svíčky",
      "      source: placeholder",
      "      depicts: placeholder",
      "      originalUrl: https://x.cz/svicky.jpg",
      "---",
      "Text.",
      "",
    ].join("\n");
    const swapped = swapImage(source, "blocks.0.image", "svicky.jpg");
    const parts = splitFrontmatter(swapped);
    const data = parseYaml(parts?.frontmatter ?? "") as { blocks: { image: Record<string, unknown> }[] };
    expect(data.blocks[0]?.image).toMatchObject({
      file: "svicky.jpg",
      source: "existing-website",
      depicts: "actual-business",
      rightsConfirmed: false,
      originalUrl: "https://x.cz/svicky.jpg",
      alt: "Svíčky",
    });
    expect(parts?.body).toBe("Text.\n");
    expect(MirrorPage.safeParse(data).success).toBe(true);
  });

  describe("on a small client", () => {
    let server: Server;
    let clientDir: string;
    let origin: string;

    beforeAll(async () => {
      server = createServer((request, response) => {
        if (request.url === "/svicky.jpg") {
          response.writeHead(200, { "content-type": "image/jpeg" });
          response.end(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
          return;
        }
        response.writeHead(404, { "content-type": "text/html" });
        response.end("nope");
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      clientDir = path.join(workDir, "client");
      await mkdir(path.join(clientDir, "src", "content", "mirror"), { recursive: true });
      await mkdir(path.join(clientDir, "src", "assets", "media"), { recursive: true });
      await mkdir(path.join(clientDir, "mirror"), { recursive: true });
      await writeFile(path.join(clientDir, "src", "assets", "media", "placeholder-4x3.svg"), "<svg/>");
      await writeFile(path.join(clientDir, "src", "assets", "media", "placeholder-16x9.svg"), "<svg/>");
      const image = (url: string): string =>
        [
          "    image:",
          "      file: placeholder-4x3.svg",
          "      alt: Fotografie",
          "      source: placeholder",
          "      depicts: placeholder",
          `      originalUrl: ${url}`,
        ].join("\n");
      await writeFile(
        path.join(clientDir, "src", "content", "mirror", "uvod.md"),
        [
          "---",
          "path: /",
          "title: Úvod",
          "layout: home",
          "blocks:",
          "  - type: hero",
          image(`${origin}/svicky.jpg`),
          "  - type: figure",
          image(`${origin}/chybi.jpg`),
          "---",
          "",
        ].join("\n"),
      );
    });

    afterAll(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it("plans every placeholder and fetches only what exists", async () => {
      const entries = (await import("../../../core/content/snapshot.ts")).readSiteSnapshot;
      const snapshot = await entries(clientDir);
      const mirrorEntries = snapshot.entries.filter((entry) => entry.collection === "mirror");
      const content = {
        config: { mirror: { source: origin, capturedAt: "2026-11-16" } },
        mirror: mirrorEntries.map((entry) => ({
          id: entry.id,
          file: entry.file,
          body: entry.body,
          data: MirrorPage.parse(entry.data),
        })),
      };
      const plan = buildMediaPlan("test", content as never, "2026-11-16");
      expect(plan.images.map((entry) => [entry.path, entry.target])).toEqual([
        ["blocks.0.image", "svicky.jpg"],
        ["blocks.1.image", "chybi.jpg"],
      ]);
      await writeFile(path.join(clientDir, "mirror", "media-plan.json"), JSON.stringify(plan));

      const dry = await fetchMedia(clientDir, { dryRun: true });
      expect(dry.downloaded).toHaveLength(2);
      expect(existsSync(path.join(clientDir, "src", "assets", "media", "svicky.jpg"))).toBe(false);

      const result = await fetchMedia(clientDir);
      expect(result.downloaded.map((entry) => entry.target)).toEqual(["svicky.jpg"]);
      expect(result.skipped.map((skipped) => skipped.reason)).toEqual(["HTTP 404 text/html"]);
      expect(existsSync(path.join(clientDir, "src", "assets", "media", "svicky.jpg"))).toBe(true);
      const page = await readFile(path.join(clientDir, "src", "content", "mirror", "uvod.md"), "utf8");
      expect(page).toContain("file: svicky.jpg");
      expect(page).toContain("file: placeholder-4x3.svg");
      // The placeholder still in use stays; an unused one is removed.
      expect(existsSync(path.join(clientDir, "src", "assets", "media", "placeholder-4x3.svg"))).toBe(true);
      expect(result.pruned).toEqual(["placeholder-16x9.svg"]);
    });
  });
});

describe("copy template scaffold", () => {
  it("derives the id and refuses bad names", () => {
    expect(mirrorTemplateId("example")).toBe("zrcadlo-example");
    expect(() => mirrorTemplateId("Bad Name")).toThrow();
  });

  it("copies the starter with the id and source filled in", async () => {
    const templatesDir = path.join(workDir, "templates");
    const dir = await scaffoldMirrorTemplate({
      site: "example",
      source: "https://www.example.cz",
      templatesDir,
    });
    const manifest = await readFile(path.join(dir, "template.manifest.ts"), "utf8");
    expect(manifest).toContain('id: "zrcadlo-example"');
    expect(manifest).toContain('kind: "mirror"');
    expect(manifest).toContain("Kopie webu example.cz");
    expect(existsSync(path.join(dir, "src", "pages", "[...path].astro"))).toBe(true);
    await expect(
      scaffoldMirrorTemplate({ site: "example", source: "https://x.cz", templatesDir }),
    ).rejects.toThrow(/already exists/);
  });
});

describe("client:new --mirror", () => {
  it("rejects --mirror for a designed template", async () => {
    await expect(
      scaffoldClient({
        id: "kopie",
        templateId: "rodinna-tradice",
        clientsDir: path.join(workDir, "clients"),
        mirrorSource: "https://www.example.cz",
      }),
    ).rejects.toThrow(/copy template/);
  });

  it("scaffolds a copied site with only the singletons", async () => {
    const clientsDir = path.join(workDir, "clients");
    const result = await scaffoldClient({
      id: "kopie",
      templateId: "zrcadlo-ukazka",
      clientsDir,
      mirrorSource: "https://www.example.cz",
      today: "2026-11-16",
    });
    expect(existsSync(path.join(result.dir, "src", "content", "mirror"))).toBe(true);
    expect(existsSync(path.join(result.dir, "src", "content", "pages"))).toBe(false);
    expect(existsSync(path.join(result.dir, "src", "content", "services"))).toBe(false);
    const { content } = await loadValidatedContent(result.dir);
    expect(content?.config.mirror).toEqual({ source: "https://www.example.cz", capturedAt: "2026-11-16" });
    expect(content?.pricing.visible).toBe(false);
  });
});
