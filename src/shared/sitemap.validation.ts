import { z } from "zod";

export const sitemapPageQuerySchema = z.object({
 page: z.coerce.number().int().min(1).max(100_000).optional(),
}).strict();
