type LogLevel = "info" | "warn" | "error";
type SafeLogFields = Record<string, string | number | boolean | undefined>;

const allowedFields = new Set([
	"requestId", "method", "route", "status", "errorType", "errorCode",
	"attempt", "delayMs", "signal", "port", "timeoutMs", "component",
	"databaseState", "phase",
]);

/** Emits JSON logs using an explicit allowlist so callers cannot accidentally log request or credential data. */
export function logEvent(level: LogLevel, event: string, fields: SafeLogFields = {}) {
	const safeFields = Object.fromEntries(Object.entries(fields).filter(([key, value]) =>
		allowedFields.has(key) && value !== undefined && (typeof value !== "string" || value.length <= 160),
	));
	const line = JSON.stringify({ timestamp: new Date().toISOString(), level, event, ...safeFields });
	console[level](line);
}
