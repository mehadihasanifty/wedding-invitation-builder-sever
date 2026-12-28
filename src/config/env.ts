import "dotenv/config";
import { z } from "zod";
const optionalCloudinaryCredential = z.preprocess((value) => typeof value === "string" && value.trim() === "" ? undefined : value, z.string().trim().min(1).optional());
const schema = z.object({
 NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
 PORT: z.coerce.number().int().min(1).max(65535).default(5000),
 MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required."),
 MONGODB_DB_NAME: z.string().trim().min(1).default("wedding-invitation-builder"),
 CLIENT_ORIGIN: z.string().url().default("http://localhost:3000"),
 BETTER_AUTH_URL: z.string().url().default("http://localhost:5000"),
 TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
 COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
 BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters."),
 ADMIN_USER_IDS: z.string().default("").transform((value) => [...new Set(value.split(",").map((id) => id.trim()).filter(Boolean))]),
 RESEND_API_KEY: z.string().trim().min(1).optional(),
 EMAIL_FROM: z.string().trim().email().optional(),
 CLOUDINARY_CLOUD_NAME: optionalCloudinaryCredential,
 CLOUDINARY_API_KEY: optionalCloudinaryCredential,
 CLOUDINARY_API_SECRET: optionalCloudinaryCredential,
});
const result = schema.safeParse(process.env);
if (!result.success) {
 console.error("Invalid server environment configuration:");
 for (const issue of result.error.issues) console.error(`- ${issue.path.join(".")}: ${issue.message}`);
 process.exit(1);
}
export const env = result.data;
if (new URL(env.CLIENT_ORIGIN).origin !== env.CLIENT_ORIGIN.replace(/\/$/, "")) {
 console.error("Invalid server environment configuration:");
 console.error("- CLIENT_ORIGIN must be an origin without a path, query, or fragment.");
 process.exit(1);
}
if (Boolean(env.RESEND_API_KEY) !== Boolean(env.EMAIL_FROM)) {
 console.error("Invalid server environment configuration:");
 console.error("- Configure RESEND_API_KEY and EMAIL_FROM together.");
 process.exit(1);
}
if (env.COOKIE_SAME_SITE === "none" && env.NODE_ENV !== "production") {
 console.error("Invalid server environment configuration:");
 console.error("- COOKIE_SAME_SITE=none requires NODE_ENV=production and secure cookies.");
 process.exit(1);
}
const cloudinaryValues = [env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET];
if (cloudinaryValues.some(Boolean) && !cloudinaryValues.every(Boolean)) {
 console.error("Invalid server environment configuration:");
 console.error("- Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET together.");
 process.exit(1);
}
if (env.NODE_ENV === "production") {
 if (new URL(env.CLIENT_ORIGIN).protocol !== "https:" || new URL(env.BETTER_AUTH_URL).protocol !== "https:") {
  console.error("Invalid production server environment configuration:");
  console.error("- CLIENT_ORIGIN and BETTER_AUTH_URL must use HTTPS in production.");
  process.exit(1);
 }
 if (env.ADMIN_USER_IDS.length === 0) {
  console.error("Invalid production server environment configuration:");
  console.error("- Configure at least one trusted Better Auth user ID in ADMIN_USER_IDS.");
  process.exit(1);
 }
 if (!cloudinaryValues.every(Boolean)) {
  console.error("Invalid production server environment configuration:");
  console.error("- Configure all Cloudinary credentials before enabling production uploads.");
  process.exit(1);
 }
 if (!passwordRecoveryConfigured()) {
  console.error("Invalid production server environment configuration:");
  console.error("- Configure RESEND_API_KEY and EMAIL_FROM for account verification and recovery.");
  process.exit(1);
 }
}
export const cloudinaryEnabled = cloudinaryValues.every(Boolean);
export const passwordRecoveryEnabled = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

function passwordRecoveryConfigured() { return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM); }
