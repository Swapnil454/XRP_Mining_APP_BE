import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();

const NEW_INDEX_NAME = "uniq_active_mining_email";
const NEW_INDEX_SPEC = {
  key: { email: 1 },
  unique: true,
  partialFilterExpression: { isActive: true, status: "mining" },
  name: NEW_INDEX_NAME,
};

const hasMiningPartialFilter = (partialFilterExpression) =>
  partialFilterExpression &&
  partialFilterExpression.isActive === true &&
  partialFilterExpression.status === "mining";

const isLegacyRewardActiveIndex = (index) => {
  const key = index?.key || {};
  const partial = index?.partialFilterExpression || {};

  if (!index?.unique || key.email !== 1 || partial.isActive !== true) {
    return false;
  }

  return partial.status !== "mining";
};

const runMigration = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    throw new Error("MONGO_URI is required for reward index migration.");
  }

  await mongoose.connect(mongoUri);

  const collection = mongoose.connection.collection("rewards");
  const indexes = await collection.indexes();

  const legacyIndexes = indexes.filter(isLegacyRewardActiveIndex);
  for (const legacyIndex of legacyIndexes) {
    await collection.dropIndex(legacyIndex.name);
    console.log(`Dropped legacy rewards index: ${legacyIndex.name}`);
  }

  const refreshedIndexes = await collection.indexes();
  const hasNewIndex = refreshedIndexes.some(
    (index) =>
      index?.name === NEW_INDEX_NAME ||
      (index?.unique === true &&
        index?.key?.email === 1 &&
        hasMiningPartialFilter(index?.partialFilterExpression)),
  );

  if (!hasNewIndex) {
    await collection.createIndex(NEW_INDEX_SPEC.key, {
      unique: NEW_INDEX_SPEC.unique,
      partialFilterExpression: NEW_INDEX_SPEC.partialFilterExpression,
      name: NEW_INDEX_SPEC.name,
    });
    console.log(`Created rewards index: ${NEW_INDEX_NAME}`);
  } else {
    console.log(`Rewards index already in desired state: ${NEW_INDEX_NAME}`);
  }
};

const main = async () => {
  try {
    await runMigration();
    console.log("Reward index migration completed successfully.");
  } catch (error) {
    console.error("Reward index migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
};

main();
