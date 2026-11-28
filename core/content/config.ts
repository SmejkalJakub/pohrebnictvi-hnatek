/**
 * Agent-only site configuration (template-contract §8) and template manifest types (§3).
 *
 * site.config.ts files contain a plain `export default { … }` object and use only
 * `import type`, so Node can load them directly (type stripping) without a bundler.
 */
import { z } from "astro/zod";
import { BrandProfile } from "../brand/profile.ts";
import { CONTACT_FORM_HANDLERS } from "../forms/contact.ts";
import { Id, IsoDate, Url, nullable } from "./primitives.ts";

export const HOMEPAGE_SECTIONS = [
  "hero",
  "family-story",
  "services",
  "next-steps",
  "contact-summary",
  "catalogue-links",
  // Directory-style sections for the optional content types. A template renders nothing for
  // "price-summary" while pricing.visible is false; the other four need their content feature
  // (checked under G-005).
  "price-summary",
  "people",
  "notices",
  "documents",
  "faq",
] as const;
export type HomepageSection = (typeof HOMEPAGE_SECTIONS)[number];

/** Placeholder domain that is valid in prototype builds only (gate G-012). */
export const PLACEHOLDER_SITE_URL = "https://example.invalid";

export const SiteConfig = z
  .object({
    template: Id,
    siteUrl: Url,
    locale: z.literal("cs-CZ").default("cs-CZ"),
    features: z.object({
      articles: z.boolean().default(false),
      contactForm: z.boolean().default(false),
      map: z.enum(["link", "embed-on-click"]).default("link"),
      // Optional content types (content-contract §6.13–§6.17); each needs template support (G-005).
      notices: z.boolean().default(false),
      people: z.boolean().default(false),
      faq: z.boolean().default(false),
      documents: z.boolean().default(false),
      guestInfo: z.boolean().default(false),
      prePlanning: z.boolean().default(false),
      // Landscape photo bands from site/landscapes.json (content-contract §6.18).
      landscapes: z.boolean().default(false),
      // Numbered places of the firm from site/places.json (content-contract §6.19).
      places: z.boolean().default(false),
      // Commissioned pen drawings from site/illustrations.json (content-contract §6.20).
      illustrations: z.boolean().default(false),
    }),
    /**
     * Who receives the contact form (core/forms/contact.ts). "netlify" = Netlify Forms, so the site
     * must be hosted on Netlify. Required while features.contactForm is on (G-060).
     */
    contactFormHandler: z.enum(CONTACT_FORM_HANDLERS).nullable().default(null),
    /**
     * Fixed "today" for deterministic fixture and template-development builds (notice publication
     * windows, upcoming ceremonies). Prototype only: the production gate rejects it (G-073).
     * SITE_BUILD_DATE in the environment takes precedence.
     */
    pinnedBuildDate: nullable(IsoDate).default(null),
    /**
     * A copy of an existing website (template-contract §11): the template is a copy template
     * (manifest kind "mirror") that renders src/content/mirror/. null = a designed template.
     */
    mirror: z
      .object({
        /** The old website that was copied. */
        source: Url,
        /** When its pages were captured (YYYY-MM-DD). */
        capturedAt: IsoDate,
      })
      .nullable()
      .default(null),
    /** Homepage sections of a designed template. A mirror site has none (its home is a mirror page). */
    homepage: z
      .object({
        sections: z.array(z.enum(HOMEPAGE_SECTIONS)).default([]),
      })
      .default({ sections: [] }),
    options: z.record(z.string(), z.string()).default({}),
    /**
     * The client's brand (template-contract §8a): colours, fonts and mark from the brand board.
     * null = the template's own palette and fonts (options.palette / options.fontPair).
     */
    brand: BrandProfile.nullable().default(null),
  })
  .superRefine((config, ctx) => {
    if (config.mirror === null && config.homepage.sections.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["homepage", "sections"],
        message: "Uveďte alespoň jednu sekci úvodní stránky.",
      });
    }
    const seen = new Set<string>();
    config.homepage.sections.forEach((section, index) => {
      if (seen.has(section)) {
        ctx.addIssue({
          code: "custom",
          path: ["homepage", "sections", index],
          message: `Sekce "${section}" je uvedena vícekrát.`,
        });
      }
      seen.add(section);
    });
  });
export type SiteConfig = z.infer<typeof SiteConfig>;
export type SiteConfigInput = z.input<typeof SiteConfig>;

export interface OptionDeclaration {
  values: readonly string[];
  default: string;
}

export interface ImageSlotDeclaration {
  aspect: string;
  required: boolean;
  page?: string;
  field?: string;
}

/** Optional content types: a site.config feature switch and a manifest `supports` flag of the same name. */
export const CONTENT_FEATURES = [
  "notices",
  "people",
  "faq",
  "documents",
  "guestInfo",
  "prePlanning",
  "landscapes",
  "places",
  "illustrations",
] as const;
export type ContentFeature = (typeof CONTENT_FEATURES)[number];

/** Homepage sections that show an optional content type: valid only while that feature is on (G-005). */
export const SECTION_FEATURE: Partial<Record<HomepageSection, ContentFeature>> = {
  people: "people",
  notices: "notices",
  documents: "documents",
  faq: "faq",
};

export interface TemplateManifest {
  id: string;
  name: string;
  version: string;
  coreVersion: string;
  /**
   * "designed" (default): a template of this system, bound by the whole template contract.
   * "mirror": a copy template that reproduces one existing website (template-contract §11). It
   * renders src/content/mirror/ at the old URLs and is exempt from the core page set and the
   * design-differentiation rules.
   */
  kind?: "designed" | "mirror";
  /** Mirror templates only: the page layouts a mirror page may name in `layout`. */
  mirrorLayouts?: readonly string[];
  supports: {
    articles: boolean;
    multipleLocations: boolean;
    contactForm: boolean;
    serviceDetailPages: boolean;
    /** Click-to-load map embed (features.map = "embed-on-click"). */
    mapEmbed: boolean;
    /** Smuteční oznámení: /oznameni/ and /oznameni/<slug>/ (features.notices). */
    notices: boolean;
    /** Lidé: the people collection (features.people). */
    people: boolean;
    /** Časté otázky: the faq collection (features.faq). */
    faq: boolean;
    /** Dokumenty ke stažení: the documents collection (features.documents). */
    documents: boolean;
    /** Pro účastníky pohřbu: the page pro-ucastniky (features.guestInfo). */
    guestInfo: boolean;
    /** Pohřeb předem: the page pohreb-predem (features.prePlanning). */
    prePlanning: boolean;
    /** Renders pricing groups' includes[] / excludes[]; the CMS hides those lists otherwise. */
    priceInclusions: boolean;
    /** Krajiny: full-bleed photos from site/landscapes.json between sections (features.landscapes). */
    landscapes: boolean;
    /** Naše místa: the firm's places from site/places.json, with optional photos (features.places). */
    places: boolean;
    /**
     * Kresby: commissioned drawings per slot from site/illustrations.json (features.illustrations).
     * Optional: a manifest without it does not support drawings.
     */
    illustrations?: boolean;
  };
  homepageSections: {
    available: readonly HomepageSection[];
    default: readonly HomepageSection[];
    constraints: { first?: HomepageSection; required: readonly HomepageSection[] };
  };
  options: Record<string, OptionDeclaration>;
  imageSlots: Record<string, ImageSlotDeclaration>;
  pageFields: Record<string, readonly string[]>;
}

/**
 * A template's default homepage order for a given set of features: sections that need a
 * switched-off feature are left out (G-005 would reject them). Used by client:new, where every
 * optional feature starts off.
 */
export function defaultSectionsFor(
  manifest: Pick<TemplateManifest, "homepageSections">,
  features: Partial<Record<ContentFeature, boolean>>,
): HomepageSection[] {
  return manifest.homepageSections.default.filter((section) => {
    const feature = SECTION_FEATURE[section];
    if (feature === undefined) {
      return true;
    }
    return features[feature] === true;
  });
}

export interface ConfigIssue {
  path: string;
  message: string;
}

/** Validate a site config against a template manifest (declared options and section constraints). */
export function checkConfigAgainstManifest(config: SiteConfig, manifest: TemplateManifest): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  if (config.template !== manifest.id) {
    issues.push({
      path: "template",
      message: `Config names template "${config.template}" but manifest is "${manifest.id}".`,
    });
  }
  const isMirrorTemplate = manifest.kind === "mirror";
  if (config.mirror !== null && !isMirrorTemplate) {
    issues.push({
      path: "mirror",
      message: `A copied site (mirror) needs a copy template; "${manifest.id}" is a designed template.`,
    });
  }
  if (config.mirror === null && isMirrorTemplate) {
    issues.push({
      path: "mirror",
      message: `"${manifest.id}" is a copy template; set mirror.source and mirror.capturedAt in site.config.ts.`,
    });
  }
  for (const [name, value] of Object.entries(config.options)) {
    const declaration = manifest.options[name];
    if (declaration === undefined) {
      issues.push({ path: `options.${name}`, message: `Template does not declare option "${name}".` });
      continue;
    }
    if (!declaration.values.includes(value)) {
      issues.push({
        path: `options.${name}`,
        message: `"${value}" is not one of: ${declaration.values.join(", ")}.`,
      });
    }
  }
  const sections = config.homepage.sections;
  for (const section of sections) {
    if (!manifest.homepageSections.available.includes(section)) {
      issues.push({ path: "homepage.sections", message: `Template does not offer section "${section}".` });
    }
  }
  for (const section of sections) {
    const feature = SECTION_FEATURE[section];
    if (feature !== undefined && !config.features[feature]) {
      issues.push({
        path: "homepage.sections",
        message: `Section "${section}" needs features.${feature}; switch the feature on or remove the section.`,
      });
    }
  }
  const constraints = manifest.homepageSections.constraints;
  if (constraints.first !== undefined && sections[0] !== constraints.first) {
    issues.push({ path: "homepage.sections", message: `First section must be "${constraints.first}".` });
  }
  for (const required of constraints.required) {
    if (!sections.includes(required)) {
      issues.push({ path: "homepage.sections", message: `Section "${required}" is required.` });
    }
  }
  if (config.features.articles && !manifest.supports.articles) {
    issues.push({ path: "features.articles", message: "Template does not support articles (gate G-051)." });
  }
  if (config.features.contactForm && !manifest.supports.contactForm) {
    issues.push({ path: "features.contactForm", message: "Template does not support a contact form." });
  }
  if (config.features.map === "embed-on-click" && !manifest.supports.mapEmbed) {
    issues.push({ path: "features.map", message: 'Template does not support an embedded map; use "link".' });
  }
  for (const feature of CONTENT_FEATURES) {
    if (config.features[feature] && manifest.supports[feature] !== true) {
      issues.push({
        path: `features.${feature}`,
        message: `Template does not support "${feature}"; switch the feature off or choose another template.`,
      });
    }
  }
  return issues;
}

type DeclaredOptions = Record<string, { values: readonly string[]; default: string }>;

export type ResolvedOptions<O extends DeclaredOptions> = {
  [K in keyof O]: O[K]["values"][number];
};

/**
 * The template's options with manifest defaults filled in. Throws on an undeclared value; the
 * build gate (G-005) reports the same problem earlier with a readable message.
 */
export function resolveTemplateOptions<O extends DeclaredOptions>(
  config: Pick<SiteConfig, "options">,
  manifest: { id: string; options: O },
): ResolvedOptions<O> {
  const resolved: Record<string, string> = {};
  for (const [name, declaration] of Object.entries(manifest.options)) {
    const chosen = config.options[name];
    if (chosen === undefined) {
      resolved[name] = declaration.default;
      continue;
    }
    if (!declaration.values.includes(chosen)) {
      throw new Error(
        `Option ${name}="${chosen}" is not declared by template "${manifest.id}" (gate G-005).`,
      );
    }
    resolved[name] = chosen;
  }
  return resolved as ResolvedOptions<O>;
}
