import { createServer } from "node:http";
import type { Server } from "node:http";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import mongoose from "mongoose";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { createAuth } from "./modules/auth/auth.js";
import { logEvent } from "./shared/logger.js";
import { closeHttpServer } from "./shared/server-shutdown.js";

let server: Server | undefined;
let shuttingDown = false;
let shutdownFailed = false;

async function start() {
	await connectDatabase();
	if (shuttingDown) { await disconnectDatabase(); return; }
	const database = mongoose.connection.db;
	if (!database) throw new Error("MongoDB connection did not expose a database.");
	const topology = await database.admin().command({ hello: 1 }) as { setName?: unknown; msg?: unknown };
	if (shuttingDown) { await disconnectDatabase(); return; }
	const supportsTransactions = typeof topology.setName === "string" || topology.msg === "isdbgrid";
	const auth = createAuth(mongodbAdapter(database, {
		client: mongoose.connection.getClient(),
		transaction: supportsTransactions,
	}));
	const apiServer = createServer(createApp(auth));
	server = apiServer;
	await new Promise<void>((resolve, reject) => {
		const onError = (error: Error) => { apiServer.off("listening", onListening); reject(error); };
		const onListening = () => { apiServer.off("error", onError); resolve(); };
		apiServer.once("error", onError);
		apiServer.once("listening", onListening);
		apiServer.listen(env.PORT);
	});
	apiServer.on("error", (error: Error & { code?: string }) => {
		logEvent("error", "http.server_error", { component: "http", errorType: error.name, errorCode: error.code });
		void shutdown("http_server_error", true);
	});
	logEvent("info", "http.server_listening", { component: "http", port: env.PORT });
}

async function shutdown(signal: string, failed = false) {
	if (failed) shutdownFailed = true;
	if (shuttingDown) return;
	shuttingDown = true;
	logEvent("info", "process.shutdown_started", { signal });
	try {
		if (!await closeHttpServer(server)) shutdownFailed = true;
	} catch (error) {
		shutdownFailed = true;
		logEvent("error", "http.close_failed", { component: "http", errorType: error instanceof Error ? error.name : "UnknownError" });
	} finally {
		try { await disconnectDatabase(); }
		catch { shutdownFailed = true; }
		process.exitCode = shutdownFailed ? 1 : 0;
		logEvent(shutdownFailed ? "error" : "info", "process.shutdown_completed", { signal, phase: shutdownFailed ? "failed" : "clean" });
	}
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("uncaughtException", (error) => {
	logEvent("error", "process.uncaught_exception", { component: "process", errorType: error.name });
	void shutdown("uncaught_exception", true);
});
process.once("unhandledRejection", (reason: unknown) => {
	logEvent("error", "process.unhandled_rejection", { component: "process", errorType: reason instanceof Error ? reason.name : "UnknownError" });
	void shutdown("unhandled_rejection", true);
});

void start().catch(async (error: unknown) => {
	if (!shuttingDown) logEvent("error", "process.startup_failed", { component: "startup", errorType: error instanceof Error ? error.name : "UnknownError" });
	process.exitCode = 1;
	try { await disconnectDatabase(); }
	catch { /* disconnectDatabase has already emitted a sanitized error event. */ }
});
