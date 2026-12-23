import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SUMMARY_FILE = path.join(ROOT, "data", "summary.json");
const GIF_DIR = path.join(ROOT, "data", "media", "gifs");
const IMG_DIR = path.join(ROOT, "data", "media", "images");

async function countFiles(dir) {
  try {
    const entries = await fs.readdir(dir);
    return entries.filter((f) => !f.startsWith(".")).length;
  } catch {
    return 0;
  }
}

async function main() {
  const summary = JSON.parse(await fs.readFile(SUMMARY_FILE, "utf8"));
  const [localGifs, localImages] = await Promise.all([
    countFiles(GIF_DIR),
    countFiles(IMG_DIR),
  ]);

  console.log("=== ExercisesLib Stats ===");
  console.log(`Total exercises:      ${summary.totalExercises}`);
  console.log(`With GIF URL:         ${summary.withGif}`);
  console.log(`With image URLs:      ${summary.withImages}`);
  console.log(`With instructions:    ${summary.withInstructions}`);
  console.log(`Local GIF files:      ${localGifs}`);
  console.log(`Local image files:    ${localImages}`);
  console.log("\nBy bodyPart:");
  console.table(summary.byBodyPart);
  console.log("By difficulty:");
  console.table(summary.byDifficulty);
}

main().catch((err) => {
  console.error("Could not read stats. Run `npm run fetch-data` first.", err.message);
  process.exit(1);
});
