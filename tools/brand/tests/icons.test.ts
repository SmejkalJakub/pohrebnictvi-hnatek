/** brand:icons: the browser icon set from one square icon. */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateSiteIcons, icoFromPngs } from "../icons.ts";

let workDir: string;

beforeAll(async () => {
  workDir = await mkdtemp(path.join(os.tmpdir(), "brand-icons-"));
});

afterAll(async () => {
  await rm(workDir, { recursive: true, force: true });
});

describe("brand:icons", () => {
  it("packs PNGs into an .ico directory", () => {
    const ico = icoFromPngs([
      { size: 16, png: Buffer.from([1, 2, 3]) },
      { size: 256, png: Buffer.from([4, 5]) },
    ]);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(2);
    expect(ico.readUInt8(6)).toBe(16);
    expect(ico.readUInt8(6 + 16)).toBe(0);
    expect(ico.readUInt32LE(6 + 12)).toBe(6 + 32);
    expect(ico.readUInt32LE(6 + 16 + 12)).toBe(6 + 32 + 3);
  });

  it("writes the icon set and a manifest from one icon", async () => {
    const source = path.join(workDir, "icon.png");
    // A non-square icon with transparent corners: it is centre-cropped, and filled where needed.
    await sharp({
      create: { width: 300, height: 260, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        {
          input: Buffer.from(
            '<svg width="200" height="200"><circle cx="100" cy="100" r="90" fill="#C9A24A"/></svg>',
          ),
          left: 50,
          top: 30,
        },
      ])
      .png()
      .toFile(source);
    const outDir = path.join(workDir, "public");
    const written = await generateSiteIcons({
      source,
      outDir,
      name: "Pohřební služba Vzor",
      shortName: "Vzor",
      background: "#0B3D2C",
      pageBackground: "#F9F6EF",
    });
    expect(written).toEqual([
      "favicon.ico",
      "apple-touch-icon.png",
      "android-chrome-192x192.png",
      "maskable-192x192.png",
      "android-chrome-512x512.png",
      "maskable-512x512.png",
      "site.webmanifest",
    ]);
    const ico = await readFile(path.join(outDir, "favicon.ico"));
    expect(ico.readUInt16LE(4)).toBe(3);
    const touch = await sharp(path.join(outDir, "apple-touch-icon.png")).stats();
    expect(touch.isOpaque).toBe(true);
    const meta = await sharp(path.join(outDir, "apple-touch-icon.png")).metadata();
    expect([meta.width, meta.height]).toEqual([180, 180]);
    const any = await sharp(path.join(outDir, "android-chrome-512x512.png")).stats();
    expect(any.isOpaque).toBe(false);
    const manifest = JSON.parse(await readFile(path.join(outDir, "site.webmanifest"), "utf8")) as {
      name: string;
      theme_color: string;
      icons: { src: string; purpose: string }[];
    };
    expect(manifest.name).toBe("Pohřební služba Vzor");
    expect(manifest.theme_color).toBe("#0B3D2C");
    expect(manifest.icons.map((icon) => icon.purpose)).toEqual(["any", "maskable", "any", "maskable"]);
  });
});
