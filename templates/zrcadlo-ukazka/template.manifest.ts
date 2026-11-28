// Copy template manifest (template-contract §3, §11): reproduces https://www.example.cz.
// kind "mirror": renders src/content/mirror/ at the old URLs; exempt from the core page set and the
// design-differentiation rules. Supports none of the optional content types.
import type { TemplateManifest } from "@core/content/view-models.ts";

const manifest = {
  id: "zrcadlo-ukazka",
  name: "Kopie webu example.cz",
  version: "0.1.0",
  coreVersion: "^0.1.0",
  kind: "mirror",
  // The page layouts of the old website. Add one per distinct page shape and render it in
  // src/pages/[...path].astro.
  mirrorLayouts: ["home", "page"],

  supports: {
    articles: false,
    multipleLocations: false,
    contactForm: false,
    serviceDetailPages: false,
    mapEmbed: false,
    notices: false,
    people: false,
    faq: false,
    documents: false,
    guestInfo: false,
    prePlanning: false,
    priceInclusions: false,
    landscapes: false,
    places: false,
  },
  homepageSections: { available: [], default: [], constraints: { required: [] } },
  options: {},
  imageSlots: {},
  pageFields: {},
} satisfies TemplateManifest;

export default manifest;
