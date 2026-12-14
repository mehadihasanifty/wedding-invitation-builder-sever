import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

declare global {
	namespace Express {
		interface Request { requestId?: string }
	}
}

export const requestContext: RequestHandler = (req, res, next) => {
	const requestId = randomUUID();
	req.requestId = requestId;
	res.setHeader("x-request-id", requestId);
	next();
};
