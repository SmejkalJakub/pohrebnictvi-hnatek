// Copy template "zrcadlo-ukazka": reproduces https://www.example.cz (template-contract §11).
// SITE_ROOT / SITE_CONFIG are set by npm run client:dev / client:build.
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import siteCore from "../../core/integration.ts";
import manifest from "./template.manifest.ts";

export default defineConfig({
  output: "static",
  outDir: process.env.TEMPLATE_OUT_DIR ?? "./dist",
  integrations: [siteCore({ manifest })],
  vite: {
    resolve: {
      alias: { "@core": fileURLToPath(new URL("../../core", import.meta.url)) },
    },
  },
});
