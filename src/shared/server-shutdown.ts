import type { Server } from "node:http";
import { logEvent } from "./logger.js";

export function closeHttpServer(server: Server | undefined, timeoutMs = 10_000): Promise<boolean> {
	if (!server?.listening) return Promise.resolve(true);
	return new Promise((resolve) => {
		let settled = false;
		const finish = (closed: boolean) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(closed);
		};
		const timer = setTimeout(() => {
			logEvent("error", "http.shutdown_timeout", { component: "http", timeoutMs });
			server.closeAllConnections();
			finish(false);
		}, timeoutMs);
		timer.unref();
		server.close((error) => {
			if (error) {
				logEvent("error", "http.close_failed", { component: "http", errorType: error.name, errorCode: "code" in error ? String(error.code) : undefined });
				finish(false);
				return;
			}
			finish(true);
		});
	});
}
