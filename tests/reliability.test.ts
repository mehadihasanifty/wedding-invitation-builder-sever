import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { createServer } from "node:http";

vi.mock("../src/config/database.js", async (importOriginal) => {
	const original = await importOriginal<typeof import("../src/config/database.js")>();
	return { ...original, isDatabaseConnected: vi.fn() };
});

import { isDatabaseConnected } from "../src/config/database.js";
import { healthRouter } from "../src/modules/health/health.routes.js";
import { errorHandler } from "../src/middlewares/error-handler.js";
import { requestContext } from "../src/middlewares/request-context.js";
import { retryDatabaseConnect } from "../src/config/database.js";
import { logEvent } from "../src/shared/logger.js";
import { closeHttpServer } from "../src/shared/server-shutdown.js";

const connectedMock = vi.mocked(isDatabaseConnected);

afterEach(() => { vi.restoreAllMocks(); });
beforeEach(() => { connectedMock.mockReset(); });

describe("production reliability primitives", () => {
	it("reports readiness without revealing infrastructure details", async () => {
		const app = express().use(requestContext).use("/api/health", healthRouter);
		const live = await request(app).get("/api/health/live");
		expect(live.status).toBe(200);
		expect(live.body.data.status).toBe("ok");
		connectedMock.mockReturnValueOnce(true);
		const ready = await request(app).get("/api/health/ready");
		expect(ready.status).toBe(200);
		expect(ready.body.data).toMatchObject({ status: "ok", database: "connected" });
		expect(ready.headers["x-request-id"]).toMatch(/^[\da-f-]{36}$/i);
		connectedMock.mockReturnValueOnce(false);
		const degraded = await request(app).get("/api/health/ready");
		expect(degraded.status).toBe(503);
		expect(degraded.body.data).toMatchObject({ status: "degraded", database: "disconnected" });
		expect(JSON.stringify(degraded.body)).not.toMatch(/password|secret|credential|mongodb:\/\//i);
	});

	it("retries transient database startup failures with bounded backoff", async () => {
		const connect = vi.fn().mockRejectedValueOnce(new Error("private connection string must not be logged"))
			.mockRejectedValueOnce(new Error("private connection string must not be logged"))
			.mockResolvedValue(undefined);
		const wait = vi.fn().mockResolvedValue(undefined);
		const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const warnLog = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		await expect(retryDatabaseConnect(connect, wait)).resolves.toBeUndefined();
		expect(connect).toHaveBeenCalledTimes(3);
		expect(wait.mock.calls.map(([milliseconds]) => milliseconds)).toEqual([500, 1000]);
		expect(errorLog.mock.calls.join(" ")).not.toContain("private connection string");
		const exhausted = vi.fn().mockRejectedValue(new Error("private connection string"));
		await expect(retryDatabaseConnect(exhausted, wait)).rejects.toThrow("private connection string");
		expect(exhausted).toHaveBeenCalledTimes(5);
	});

	it("logs request failures with correlation IDs but omits exception messages", async () => {
		const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const app = express().use(requestContext).get("/broken", () => { throw new Error("Bearer sensitive-session-token"); }).use(errorHandler);
		const response = await request(app).get("/broken");
		expect(response.status).toBe(500);
		expect(response.headers["x-request-id"]).toBeTruthy();
		expect(errorLog.mock.calls.join(" ")).toContain("http.request_failed");
		expect(errorLog.mock.calls.join(" ")).not.toContain("sensitive-session-token");
	});

	it("only writes explicitly allowed operational fields", () => {
		const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
		logEvent("info", "test.event", { requestId: "safe-id", email: "guest@example.test", cookie: "private-cookie", message: "private message" } as Record<string, string>);
		const output = String(info.mock.calls[0]?.[0]);
		expect(output).toContain('"requestId":"safe-id"');
		expect(output).not.toContain("guest@example.test");
		expect(output).not.toContain("private-cookie");
		expect(output).not.toContain("private message");
	});

	it("closes cleanly when no HTTP listener was started", async () => {
		await expect(closeHttpServer(undefined)).resolves.toBe(true);
		await expect(closeHttpServer(createServer())).resolves.toBe(true);
	});
});
