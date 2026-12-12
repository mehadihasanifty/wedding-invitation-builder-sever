import { z } from "zod";
import { TEMPLATE_CATEGORIES, TEMPLATE_STYLES } from "../templates/template.model.js";
import { templateRenderDefinitionSchema } from "../templates/template-definition.js";
import { templatePreviewDataSchema, templatePreviewUrlSchema, templateSlugSchema } from "../templates/template.validation.js";

export const adminUserQuerySchema = z.object({
  q: z.string().trim().max(100).optional().transform((value) => value || undefined),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

export const adminObjectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);
export const adminUserIdSchema = z.string().trim().min(1).max(128).regex(/^[\w-]+$/);
export const moderationReasonSchema = z.object({ reason: z.string().trim().min(3).max(240) }).strict();
export const templateStatusSchema = z.object({ status: z.enum(["draft", "published", "archived"]) }).strict();
export const invitationModerationSchema = z.object({
  status: z.enum(["active", "restricted"]),
  reason: z.string().trim().max(240).optional(),
}).strict().refine((value) => value.status === "active" || (value.reason?.length ?? 0) >= 3, "A moderation reason of at least 3 characters is required when restricting an invitation.");

const templateFields = {
  name: z.string().trim().min(1).max(100),
  slug: templateSlugSchema,
  description: z.string().trim().min(1).max(500),
  category: z.enum(TEMPLATE_CATEGORIES),
  styles: z.array(z.enum(TEMPLATE_STYLES)).min(1).max(5),
  colors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(1).max(6),
  tags: z.array(z.string().trim().min(1).max(32)).max(20),
  previewImageUrl: templatePreviewUrlSchema,
  ...templatePreviewDataSchema.shape,
  renderDefinition: templateRenderDefinitionSchema,
};

export const adminTemplateCreateSchema = z.object(templateFields).strict();
export const adminTemplateUpdateSchema = z.object(templateFields).partial().strict().refine((value) => Object.keys(value).length > 0, "Provide at least one template field to update.");
