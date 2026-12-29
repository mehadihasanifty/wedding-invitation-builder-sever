
import mongoose from "mongoose";
import { mongodbAdapter } from "@better-auth/mongo-adapter";

import { connectDatabase } from "./config/database.js";
import { createApp } from "./app.js";
import { createAuth } from "./modules/auth/auth.js";

export async function initializeApplication() {
  // Connect to MongoDB
  await connectDatabase();

  const database = mongoose.connection.db;

  if (!database) {
    throw new Error(
      "MongoDB connection did not expose a database.",
    );
  }

  // Check whether MongoDB supports transactions
  const topology = (await database.admin().command({
    hello: 1,
  })) as {
    setName?: unknown;
    msg?: unknown;
  };

  const supportsTransactions =
    typeof topology.setName === "string" ||
    topology.msg === "isdbgrid";

  // Initialize Better Auth with MongoDB adapter
  const authDatabase = mongodbAdapter(database, {
    client: mongoose.connection.getClient(),
    transaction: supportsTransactions,
  });

  const auth = createAuth(authDatabase);

  // Initialize Express application
  return createApp(auth);
}
