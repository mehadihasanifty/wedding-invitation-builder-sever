import { v2 as cloudinary } from "cloudinary";
import { cloudinaryEnabled, env } from "../../config/env.js";

export function getCloudinary() {
 if (!cloudinaryEnabled || !env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
  const error = new Error("Media uploads are not configured on this server.") as Error & { status: number };
  error.status = 503;
  throw error;
 }
 cloudinary.config({
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  secure: true,
 });
 return cloudinary;
}
