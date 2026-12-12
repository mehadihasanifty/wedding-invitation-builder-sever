import { model, Schema } from "mongoose";

export interface AccountDeletionRequestRecord { userId: string; status: "pending" | "processing"; requestedAt: Date; processingAt?: Date }
const accountDeletionRequestSchema = new Schema<AccountDeletionRequestRecord>({
	userId: { type: String, required: true, immutable: true },
	status: { type: String, enum: ["pending", "processing"], required: true, default: "pending" },
	requestedAt: { type: Date, required: true, default: Date.now },
	processingAt: { type: Date },
}, { strict: "throw", versionKey: false });
accountDeletionRequestSchema.index({ userId: 1 }, { unique: true, name: "account_deletion_request_user_unique" });
accountDeletionRequestSchema.index({ requestedAt: 1 }, { name: "account_deletion_requests_oldest_first" });
export const AccountDeletionRequestModel = model<AccountDeletionRequestRecord>("AccountDeletionRequest", accountDeletionRequestSchema);
