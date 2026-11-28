/**
 * Sample clients for the CMS tests: one freshly scaffolded client per template (npm run
 * client:new), in a temporary folder, so the tests never depend on a real client in clients/.
 * Template G also turns on its places set, so the optional singleton is covered.
 */
import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scaffoldClient } from "../../client/new.ts";

export interface SampleClient {
  id: string;
  template: string;
  /** Optional collections the client turns on, in menu order. */
  optional: string[];
  /** Optional singletons in "Základní informace", in menu order (legal.json: templates C–H). */
  singletons: string[];
}

export const SAMPLE_CLIENTS: SampleClient[] = [
  { id: "ukazka-a", template: "rodinna-tradice", optional: [], singletons: [] },
  { id: "ukazka-b", template: "dustojna-jednoduchost", optional: [], singletons: [] },
  { id: "ukazka-c", template: "nocni-linka", optional: [], singletons: ["legal"] },
  { id: "ukazka-d", template: "rodinny-rozhovor", optional: [], singletons: ["legal"] },
  { id: "ukazka-e", template: "krok-za-krokem", optional: [], singletons: ["legal"] },
  { id: "ukazka-f", template: "zpravodaj", optional: [], singletons: ["legal"] },
  { id: "ukazka-g", template: "lide-a-misto", optional: [], singletons: ["legal", "places"] },
  { id: "ukazka-h", template: "v-kapse", optional: [], singletons: ["legal"] },
];

/**
 * Scaffolds every sample client into one temporary folder; returns that folder. Each client is
 * scaffolded in a staging folder and then moved, because scaffolding imports site.config.ts and
 * Node caches that module by path: an edit made afterwards at the same path would not be seen.
 */
export async function scaffoldSampleClients(clients: SampleClient[] = SAMPLE_CLIENTS): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "sample-clients-"));
  const staging = path.join(root, ".staging");
  for (const client of clients) {
    await scaffoldClient({ id: client.id, templateId: client.template, clientsDir: staging, today: "2026-11-12" });
    if (client.singletons.includes("places")) {
      const configFile = path.join(staging, client.id, "src", "site.config.ts");
      const source = await readFile(configFile, "utf8");
      const updated = source.replace("features: { articles: false,", "features: { articles: false, places: true,");
      if (updated === source) {
        throw new Error(`could not turn on places in ${configFile}`);
      }
      await writeFile(configFile, updated, "utf8");
    }
    await rename(path.join(staging, client.id), path.join(root, client.id));
  }
  await rm(staging, { recursive: true, force: true });
  return root;
}

export async function removeSampleClients(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true });
}
