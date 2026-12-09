import { z } from "zod";

export const invitationSectionKeys = [
  "cover", "family", "eventSchedule", "venue", "message", "gallery", "music", "additionalDetails",
] as const;
export type InvitationSectionKey = typeof invitationSectionKeys[number];

export const templateRenderDefinitionSchema = z.object({
  schemaVersion: z.literal(1),
  definitionVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  rendererKey: z.enum(["classic-editorial-v1", "botanical-story-v1", "modern-minimal-v1"]),
  layout: z.enum(["centered", "split", "stacked"]),
  theme: z.object({
    colors: z.object({ background: z.string().regex(/^#[0-9a-fA-F]{6}$/), surface: z.string().regex(/^#[0-9a-fA-F]{6}$/), text: z.string().regex(/^#[0-9a-fA-F]{6}$/), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/) }).strict(),
    typography: z.object({ headingFont: z.string().trim().min(1).max(80), bodyFont: z.string().trim().min(1).max(80) }).strict(),
    ornament: z.enum(["floral", "linework", "none"]),
  }).strict(),
  sections: z.array(z.object({ key: z.enum(invitationSectionKeys), visible: z.boolean(), order: z.number().int().min(0).max(7) }).strict()).length(invitationSectionKeys.length),
  customization: z.array(z.enum(["copy", "color-palette", "typography", "photos", "section-visibility", "section-order"])),
}).strict().superRefine((definition, context) => {
  const keys = definition.sections.map((section) => section.key);
  const orders = definition.sections.map((section) => section.order);
  if (new Set(keys).size !== invitationSectionKeys.length) context.addIssue({ code: "custom", message: "Every invitation section must be configured exactly once." });
  if (new Set(orders).size !== invitationSectionKeys.length) context.addIssue({ code: "custom", message: "Invitation section order must be unique." });
});

export type TemplateRenderDefinition = z.infer<typeof templateRenderDefinitionSchema>;

/** Stable definitions are immutable once referenced by a saved invitation. */
export function defaultTemplateRenderDefinition(input: {
  styles: readonly string[];
  colors: readonly string[];
  headingFont: string;
  bodyFont: string;
}): TemplateRenderDefinition {
  const [accent = "#b77b67", background = "#fbf8f3", text = "#332c29"] = input.colors;
  const rendererKey: TemplateRenderDefinition["rendererKey"] = input.styles.includes("botanical") || input.styles.includes("romantic")
    ? "botanical-story-v1"
    : input.styles.includes("modern") || input.styles.includes("minimal")
      ? "modern-minimal-v1"
      : "classic-editorial-v1";
  return templateRenderDefinitionSchema.parse({
    schemaVersion: 1,
    definitionVersion: "1.0.0",
    rendererKey,
    layout: rendererKey === "modern-minimal-v1" ? "split" : "centered",
    theme: {
      colors: { background, surface: "#ffffff", text, accent },
      typography: { headingFont: input.headingFont, bodyFont: input.bodyFont },
      ornament: rendererKey === "botanical-story-v1" ? "floral" : rendererKey === "classic-editorial-v1" ? "linework" : "none",
    },
    sections: invitationSectionKeys.map((key, order) => ({ key, visible: true, order })),
    customization: ["copy", "color-palette", "typography", "photos", "section-visibility", "section-order"],
  });
}

export function normalizeTemplateRenderDefinition(
  definition: unknown,
  input: { styles: readonly string[]; colors: readonly string[]; headingFont: string; bodyFont: string },
): TemplateRenderDefinition {
  const parsed = templateRenderDefinitionSchema.safeParse(definition);
  return parsed.success ? parsed.data : defaultTemplateRenderDefinition(input);
}
