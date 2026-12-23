import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const RAW_DIR = path.join(ROOT, "data", "raw");
const OUT_FILE = path.join(ROOT, "data", "exercises.json");
const SUMMARY_FILE = path.join(ROOT, "data", "summary.json");

const SOURCES = {
  freeExerciseDb: {
    name: "free-exercise-db",
    file: path.join(RAW_DIR, "free-exercise-db.json"),
    url: "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json",
    imageBaseUrl:
      "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/",
    license: "Unlicense (Public Domain)",
  },
  exercisesDataset: {
    name: "exercises-dataset",
    file: path.join(RAW_DIR, "exercises-dataset.json"),
    url: "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json",
    mediaBaseUrl:
      "https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/",
    license: "Verify media attribution (© Gym visual) before commercial use",
  },
};

const REFRESH = process.argv.includes("--refresh");

function normalizeKey(name = "") {
  return name
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function toSlug(name = "", fallback = "exercise") {
  const s = name
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || fallback;
}

function titleCase(str = "") {
  return str
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase())
    .trim();
}

function normalizeBodyPart(raw = "") {
  const v = raw.toLowerCase().trim();
  const map = {
    abdominals: "waist",
    abs: "waist",
    core: "waist",
    waist: "waist",
    chest: "chest",
    pectorals: "chest",
    lats: "back",
    "middle back": "back",
    "lower back": "back",
    traps: "back",
    back: "back",
    shoulders: "shoulders",
    delts: "shoulders",
    biceps: "upper arms",
    triceps: "upper arms",
    "upper arms": "upper arms",
    forearms: "lower arms",
    "lower arms": "lower arms",
    quadriceps: "upper legs",
    hamstrings: "upper legs",
    glutes: "upper legs",
    abductors: "upper legs",
    adductors: "upper legs",
    "upper legs": "upper legs",
    calves: "lower legs",
    "lower legs": "lower legs",
    neck: "neck",
    cardio: "cardio",
  };
  return map[v] || v || "other";
}

function normalizeEquipment(raw = "") {
  const v = (raw || "").toLowerCase().trim();
  if (!v || v === "body only" || v === "none") return "body weight";
  const map = {
    "e-z curl bar": "ez barbell",
    "ez curl bar": "ez barbell",
    "foam roll": "roller",
    "exercise ball": "stability ball",
    "medicine ball": "medicine ball",
    bands: "band",
    kettlebells: "kettlebell",
    machine: "leverage machine",
    other: "other",
  };
  return map[v] || v;
}

function inferDifficulty({ level, equipment, name = "" }) {
  if (level) return level.toLowerCase().trim();
  const n = name.toLowerCase();
  const eq = (equipment || "").toLowerCase();
  if (
    /snatch|clean and jerk|muscle[- ]up|handstand|planche|pistol|one arm|single leg/.test(
      n,
    )
  ) {
    return "expert";
  }
  if (eq === "barbell" || eq === "kettlebell" || eq === "olympic barbell") {
    return "intermediate";
  }
  if (eq === "body weight" || eq === "assisted" || eq === "machine") {
    return "beginner";
  }
  return "intermediate";
}

function splitDescriptionToSteps(desc = "") {
  if (!desc || typeof desc !== "string") return [];
  return desc
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function ensureRawFile(source) {
  await fs.mkdir(RAW_DIR, { recursive: true });
  let exists = false;
  try {
    await fs.access(source.file);
    exists = true;
  } catch {
    exists = false;
  }

  if (exists && !REFRESH) {
    console.log(`Using cached ${source.name}: ${source.file}`);
    return JSON.parse(await fs.readFile(source.file, "utf8"));
  }

  console.log(`Downloading ${source.name} from ${source.url}...`);
  const res = await fetch(source.url);
  if (!res.ok) {
    throw new Error(`Failed to download ${source.name}: ${res.status} ${res.statusText}`);
  }
  const text = await res.text();
  await fs.writeFile(source.file, text, "utf8");
  console.log(`Saved ${source.file} (${(text.length / 1024 / 1024).toFixed(2)} MB)`);
  return JSON.parse(text);
}

function normalizeFromExercisesDataset(item) {
  const enDesc =
    typeof item.instructions === "string"
      ? item.instructions
      : item.instructions?.en || "";
  const enSteps = Array.isArray(item.steps?.en)
    ? item.steps.en
    : splitDescriptionToSteps(enDesc);

  const equipment = normalizeEquipment(item.equipment);
  const bodyPart = normalizeBodyPart(item.body_part || item.category);
  const target = (item.target || item.muscle_group || bodyPart).toLowerCase().trim();
  const secondaryMuscles = Array.isArray(item.secondary_muscles)
    ? item.secondary_muscles.map((m) => String(m).toLowerCase().trim()).filter(Boolean)
    : [];

  const gifUrl = item.gif_url
    ? `${SOURCES.exercisesDataset.mediaBaseUrl}${item.gif_url}`
    : null;
  const thumbnailUrl = item.image
    ? `${SOURCES.exercisesDataset.mediaBaseUrl}${item.image}`
    : null;

  return {
    externalId: String(item.id || ""),
    name: titleCase(item.name || ""),
    description: enDesc,
    bodyPart,
    target,
    category: (item.category || "strength").toLowerCase().trim(),
    equipment,
    difficulty: inferDifficulty({ equipment, name: item.name }),
    force: null,
    mechanic: null,
    primaryMuscles: target ? [target] : [],
    secondaryMuscles,
    instructions: enSteps,
    gifUrl,
    imageUrl: thumbnailUrl,
    media: {
      gifUrl,
      localGif: null,
      thumbnailUrl,
      localThumbnail: null,
      images: thumbnailUrl ? [thumbnailUrl] : [],
      localImages: [],
    },
    sources: [SOURCES.exercisesDataset.name],
    attribution: item.attribution || null,
  };
}

function normalizeFromFreeExerciseDb(item) {
  const primaryMuscles = Array.isArray(item.primaryMuscles)
    ? item.primaryMuscles.map((m) => String(m).toLowerCase().trim()).filter(Boolean)
    : [];
  const secondaryMuscles = Array.isArray(item.secondaryMuscles)
    ? item.secondaryMuscles.map((m) => String(m).toLowerCase().trim()).filter(Boolean)
    : [];
  const equipment = normalizeEquipment(item.equipment);
  const target = primaryMuscles[0] || "other";
  const bodyPart = normalizeBodyPart(target);
  const images = Array.isArray(item.images)
    ? item.images.map((img) => `${SOURCES.freeExerciseDb.imageBaseUrl}${img}`)
    : [];
  const instructions = Array.isArray(item.instructions) ? item.instructions : [];

  return {
    externalId: String(item.id || ""),
    name: titleCase(item.name || ""),
    description: instructions.join(" "),
    bodyPart,
    target,
    category: (item.category || "strength").toLowerCase().trim(),
    equipment,
    difficulty: inferDifficulty({ level: item.level, equipment, name: item.name }),
    force: item.force ? item.force.toLowerCase().trim() : null,
    mechanic: item.mechanic ? item.mechanic.toLowerCase().trim() : null,
    primaryMuscles,
    secondaryMuscles,
    instructions,
    gifUrl: null,
    imageUrl: images[0] || null,
    media: {
      gifUrl: null,
      localGif: null,
      thumbnailUrl: images[0] || null,
      localThumbnail: null,
      images,
      localImages: [],
    },
    sources: [SOURCES.freeExerciseDb.name],
    attribution: SOURCES.freeExerciseDb.license,
  };
}

function mergeExercises(existing, incoming) {
  const secondarySet = new Set([
    ...existing.secondaryMuscles,
    ...incoming.secondaryMuscles,
  ]);
  const primarySet = new Set([
    ...existing.primaryMuscles,
    ...incoming.primaryMuscles,
  ]);
  const imageSet = new Set([
    ...(existing.media.images || []),
    ...(incoming.media.images || []),
  ]);
  const sourceSet = new Set([...existing.sources, ...incoming.sources]);

  return {
    ...existing,
    description:
      existing.description && existing.description.length >= (incoming.description || "").length
        ? existing.description
        : incoming.description || existing.description,
    difficulty: incoming.difficulty || existing.difficulty,
    force: existing.force || incoming.force,
    mechanic: existing.mechanic || incoming.mechanic,
    category:
      existing.category && existing.category !== existing.bodyPart
        ? existing.category
        : incoming.category || existing.category,
    primaryMuscles: [...primarySet],
    secondaryMuscles: [...secondarySet],
    instructions:
      existing.instructions.length >= incoming.instructions.length
        ? existing.instructions
        : incoming.instructions,
    gifUrl: existing.gifUrl || incoming.gifUrl,
    imageUrl: existing.imageUrl || incoming.imageUrl,
    media: {
      gifUrl: existing.media.gifUrl || incoming.media.gifUrl,
      localGif: null,
      thumbnailUrl: existing.media.thumbnailUrl || incoming.media.thumbnailUrl,
      localThumbnail: null,
      images: [...imageSet],
      localImages: [],
    },
    sources: [...sourceSet],
    attribution: existing.attribution || incoming.attribution,
  };
}

function countBy(items, key) {
  return items.reduce((acc, item) => {
    const val = item[key] || "unknown";
    acc[val] = (acc[val] || 0) + 1;
    return acc;
  }, {});
}

async function main() {
  const [rawFreeDb, rawExDb] = await Promise.all([
    ensureRawFile(SOURCES.freeExerciseDb),
    ensureRawFile(SOURCES.exercisesDataset),
  ]);

  console.log(
    `Loaded ${rawExDb.length} from exercises-dataset and ${rawFreeDb.length} from free-exercise-db`,
  );

  const byKey = new Map();
  let mergedCount = 0;

  // Insert exercises-dataset first so GIFs & thumbnails take priority
  for (const raw of rawExDb) {
    const normalized = normalizeFromExercisesDataset(raw);
    const key = normalizeKey(normalized.name);
    if (!key) continue;
    if (byKey.has(key)) {
      byKey.set(key, mergeExercises(byKey.get(key), normalized));
      mergedCount += 1;
    } else {
      byKey.set(key, normalized);
    }
  }

  // Merge free-exercise-db
  for (const raw of rawFreeDb) {
    const normalized = normalizeFromFreeExerciseDb(raw);
    const key = normalizeKey(normalized.name);
    if (!key) continue;
    if (byKey.has(key)) {
      byKey.set(key, mergeExercises(byKey.get(key), normalized));
      mergedCount += 1;
    } else {
      byKey.set(key, normalized);
    }
  }

  // Assign stable sequential IDs & unique slugs
  const usedSlugs = new Set();
  const exercises = [...byKey.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((ex, index) => {
      const exerciseId = String(index + 1).padStart(4, "0");
      let slug = toSlug(ex.name, `exercise-${exerciseId}`);
      if (usedSlugs.has(slug)) {
        slug = `${slug}-${exerciseId}`;
      }
      usedSlugs.add(slug);

      return {
        id: exerciseId,
        slug,
        name: ex.name,
        description: ex.description,
        bodyPart: ex.bodyPart,
        target: ex.target,
        category: ex.category,
        equipment: ex.equipment,
        difficulty: ex.difficulty,
        force: ex.force,
        mechanic: ex.mechanic,
        primaryMuscles: ex.primaryMuscles,
        secondaryMuscles: ex.secondaryMuscles,
        instructions: ex.instructions,
        gifUrl: ex.gifUrl,
        imageUrl: ex.imageUrl,
        media: ex.media,
        sources: ex.sources,
        attribution: ex.attribution,
      };
    });

  const summary = {
    totalExercises: exercises.length,
    mergedDuplicates: mergedCount,
    withGif: exercises.filter((e) => Boolean(e.media.gifUrl)).length,
    withImages: exercises.filter((e) => e.media.images.length > 0).length,
    withInstructions: exercises.filter((e) => e.instructions.length > 0).length,
    byBodyPart: countBy(exercises, "bodyPart"),
    byDifficulty: countBy(exercises, "difficulty"),
    byEquipment: countBy(exercises, "equipment"),
    generatedAt: new Date().toISOString(),
  };

  await fs.writeFile(OUT_FILE, JSON.stringify(exercises, null, 2), "utf8");
  await fs.writeFile(SUMMARY_FILE, JSON.stringify(summary, null, 2), "utf8");

  console.log("\n✅ Dataset built successfully!");
  console.log(`   Total unique exercises: ${summary.totalExercises}`);
  console.log(`   Merged overlaps:        ${summary.mergedDuplicates}`);
  console.log(`   With GIF animation:     ${summary.withGif}`);
  console.log(`   With images:            ${summary.withImages}`);
  console.log(`   With instructions:      ${summary.withInstructions}`);
  console.log(`   Saved to:               ${OUT_FILE}`);
}

main().catch((err) => {
  console.error("Failed to fetch/merge datasets:", err);
  process.exit(1);
});
