
import "dotenv/config";
import { z } from "zod";

const optionalCloudinaryCredential = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === ""
      ? undefined
      : value,
  z.string().trim().min(1).optional()
);

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(5000),

  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required."),

  MONGODB_DB_NAME: z
    .string()
    .trim()
    .min(1)
    .default("wedding-invitation-builder"),

  CLIENT_ORIGIN: z
    .string()
    .url()
    .default("http://localhost:3000"),

  BETTER_AUTH_URL: z
    .string()
    .url()
    .default("http://localhost:5000"),

  TRUST_PROXY_HOPS: z.coerce
    .number()
    .int()
    .min(0)
    .max(5)
    .default(0),

  COOKIE_SAME_SITE: z
    .enum(["lax", "strict", "none"])
    .default("lax"),

  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters."),

  RESEND_API_KEY: z.string().trim().min(1).optional(),

  EMAIL_FROM: z.string().trim().email().optional(),

  CLOUDINARY_CLOUD_NAME: optionalCloudinaryCredential,
  CLOUDINARY_API_KEY: optionalCloudinaryCredential,
  CLOUDINARY_API_SECRET: optionalCloudinaryCredential,
});

const result = schema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid server environment configuration:");

  for (const issue of result.error.issues) {
    console.error(
      `- ${issue.path.join(".")}: ${issue.message}`
    );
  }

  process.exit(1);
}

export const env = result.data;

// Validate frontend and backend URLs.
function validateOrigin(
  value: string,
  variableName: string
) {
  const url = new URL(value);

  if (
    url.origin !== value.replace(/\/$/, "") ||
    !["http:", "https:"].includes(url.protocol)
  ) {
    console.error("Invalid server environment configuration:");

    console.error(
      `- ${variableName} must be an origin without a path, query, or fragment.`
    );

    process.exit(1);
  }
}

validateOrigin(env.CLIENT_ORIGIN, "CLIENT_ORIGIN");
validateOrigin(env.BETTER_AUTH_URL, "BETTER_AUTH_URL");

// Email configuration validation.
if (Boolean(env.RESEND_API_KEY) !== Boolean(env.EMAIL_FROM)) {
  console.error("Invalid server environment configuration:");

  console.error(
    "- Configure RESEND_API_KEY and EMAIL_FROM together."
  );

  process.exit(1);
}

// Cookie security validation.
if (
  env.COOKIE_SAME_SITE === "none" &&
  env.NODE_ENV !== "production"
) {
  console.error("Invalid server environment configuration:");

  console.error(
    "- COOKIE_SAME_SITE=none requires production and secure cookies."
  );

  process.exit(1);
}

// Cloudinary configuration validation.
const cloudinaryValues = [
  env.CLOUDINARY_CLOUD_NAME,
  env.CLOUDINARY_API_KEY,
  env.CLOUDINARY_API_SECRET,
];

if (
  cloudinaryValues.some(Boolean) &&
  !cloudinaryValues.every(Boolean)
) {
  console.error("Invalid server environment configuration:");

  console.error(
    "- Configure all three Cloudinary credentials together."
  );

  process.exit(1);
}

// Production environment validation.
if (env.NODE_ENV === "production") {
  if (
    new URL(env.CLIENT_ORIGIN).protocol !== "https:" ||
    new URL(env.BETTER_AUTH_URL).protocol !== "https:"
  ) {
    console.error("Invalid production server environment configuration:");

    console.error(
      "- CLIENT_ORIGIN and BETTER_AUTH_URL must use HTTPS in production."
    );

    process.exit(1);
  }

  if (!cloudinaryValues.every(Boolean)) {
    console.error("Invalid production server environment configuration:");

    console.error(
      "- Configure all Cloudinary credentials before enabling production uploads."
    );

    process.exit(1);
  }

  if (!passwordRecoveryConfigured()) {
    console.error("Invalid production server environment configuration:");

    console.error(
      "- Configure RESEND_API_KEY and EMAIL_FROM for account verification and recovery."
    );

    process.exit(1);
  }
}

export const cloudinaryEnabled = cloudinaryValues.every(Boolean);

export const passwordRecoveryEnabled = Boolean(
  env.RESEND_API_KEY && env.EMAIL_FROM
);

function passwordRecoveryConfigured() {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}
