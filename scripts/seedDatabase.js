import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import connectDB from "../src/config/db.js";
import Exercise from "../src/models/Exercise.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LOCAL_FILE = path.join(ROOT, "data", "exercises.local.json");
const BASE_FILE = path.join(ROOT, "data", "exercises.json");

async function loadDataset() {
  try {
    const content = await fs.readFile(LOCAL_FILE, "utf8");
    console.log(`Loading dataset with local media manifest: ${LOCAL_FILE}`);
    return JSON.parse(content);
  } catch {
    const content = await fs.readFile(BASE_FILE, "utf8");
    console.log(`Loading dataset: ${BASE_FILE}`);
    return JSON.parse(content);
  }
}

async function main() {
  const publicBase = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
  const exercises = await loadDataset();

  await connectDB();

  const ops = exercises.map((ex) => {
    const gifUrl =
      ex.media?.localGif && publicBase
        ? `${publicBase}${ex.media.localGif}`
        : ex.gifUrl || ex.media?.gifUrl || null;
    const imageUrl =
      ex.media?.localThumbnail && publicBase
        ? `${publicBase}${ex.media.localThumbnail}`
        : ex.imageUrl || ex.media?.thumbnailUrl || null;

    return {
      updateOne: {
        filter: { slug: ex.slug },
        update: {
          $set: {
            exerciseId: ex.id,
            slug: ex.slug,
            name: ex.name,
            description: ex.description || "",
            bodyPart: ex.bodyPart,
            target: ex.target,
            category: ex.category || "strength",
            equipment: ex.equipment,
            difficulty: ex.difficulty || "intermediate",
            force: ex.force || null,
            mechanic: ex.mechanic || null,
            primaryMuscles: ex.primaryMuscles || [],
            secondaryMuscles: ex.secondaryMuscles || [],
            instructions: ex.instructions || [],
            gifUrl,
            imageUrl,
            media: ex.media || {},
            sources: ex.sources || [],
            attribution: ex.attribution || null,
          },
        },
        upsert: true,
      },
    };
  });

  const BATCH = 250;
  let upserted = 0;
  let modified = 0;

  for (let i = 0; i < ops.length; i += BATCH) {
    const chunk = ops.slice(i, i + BATCH);
    const result = await Exercise.bulkWrite(chunk, { ordered: false });
    upserted += result.upsertedCount || 0;
    modified += result.modifiedCount || 0;
    console.log(
      `Seeded batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(ops.length / BATCH)}`,
    );
  }

  const total = await Exercise.countDocuments();
  console.log(
    `\n✅ Seed complete! Upserted: ${upserted}, Updated: ${modified}, Total in DB: ${total}`,
  );
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
