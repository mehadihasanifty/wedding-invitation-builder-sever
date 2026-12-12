import { describe, expect, it } from "vitest";
import { AccountDeletionRequestModel } from "../src/modules/users/account-deletion-request.model.js";

describe("account deletion request records", () => {
	it("require a user-scoped pending or processing request and index one request per user", async () => {
		const pending = new AccountDeletionRequestModel({ userId: "user-123", status: "pending" });
		await expect(pending.validate()).resolves.toBeUndefined();
		const processing = new AccountDeletionRequestModel({ userId: "user-456", status: "processing", processingAt: new Date() });
		await expect(processing.validate()).resolves.toBeUndefined();
		const invalid = new AccountDeletionRequestModel({ status: "deleted" });
		await expect(invalid.validate()).rejects.toBeTruthy();
		const uniqueUser = AccountDeletionRequestModel.schema.indexes().find(([fields]) => "userId" in fields);
		expect(uniqueUser?.[1]).toMatchObject({ unique: true });
	});
});
