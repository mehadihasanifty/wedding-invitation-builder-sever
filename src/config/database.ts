import mongoose from "mongoose";
import { env } from "./env.js";
import { logEvent } from "../shared/logger.js";

const MAX_CONNECT_ATTEMPTS = 5;
const RETRY_BASE_DELAY_MS = 500;

mongoose.connection.on("disconnected", () => logEvent("warn", "database.disconnected", { component: "mongodb", databaseState: "disconnected" }));
mongoose.connection.on("reconnected", () => logEvent("info", "database.reconnected", { component: "mongodb", databaseState: "connected" }));
mongoose.connection.on("error", (error: unknown) => logEvent("error", "database.connection_error", { component: "mongodb", errorType: error instanceof Error ? error.name : "UnknownError" }));

export async function connectDatabase() {
 mongoose.set("strictQuery", true);
 await retryDatabaseConnect(
  () => mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME, serverSelectionTimeoutMS: 10_000, connectTimeoutMS: 10_000, socketTimeoutMS: 45_000 }),
 );
 logEvent("info", "database.connected", { component: "mongodb", databaseState: "connected" });
}

export async function retryDatabaseConnect(connect: () => Promise<unknown>, wait: (milliseconds: number) => Promise<void> = delay) {
 for (let attempt = 1; attempt <= MAX_CONNECT_ATTEMPTS; attempt += 1) {
  try { await connect(); return; }
  catch (error) {
   logEvent("error", "database.connect_attempt_failed", { component: "mongodb", attempt, errorType: error instanceof Error ? error.name : "UnknownError" });
   if (attempt === MAX_CONNECT_ATTEMPTS) throw error;
   const delayMs = RETRY_BASE_DELAY_MS * 2 ** (attempt - 1);
   logEvent("warn", "database.connect_retry_scheduled", { component: "mongodb", attempt: attempt + 1, delayMs });
   await wait(delayMs);
  }
 }
}

function delay(milliseconds: number) { return new Promise<void>((resolve) => setTimeout(resolve, milliseconds)); }

export async function disconnectDatabase() {
 if (mongoose.connection.readyState !== 0) {
  try {
   await mongoose.disconnect();
   logEvent("info", "database.disconnected_cleanly", { component: "mongodb", databaseState: "disconnected" });
  } catch (error) {
   logEvent("error", "database.disconnect_failed", { component: "mongodb", errorType: error instanceof Error ? error.name : "UnknownError" });
   throw error;
  }
 }
}
export function isDatabaseConnected() { return mongoose.connection.readyState === 1; }
