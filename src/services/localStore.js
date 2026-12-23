import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "..", "data");
const EXERCISES_PATH = path.join(DATA_DIR, "exercises.json");
const SUMMARY_PATH = path.join(DATA_DIR, "summary.json");

let cachedExercises = null;
let cachedSummary = null;

function toSlug(name = "") {
  return String(name)
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function loadExercises() {
  if (cachedExercises) return cachedExercises;
  const raw = fs.readFileSync(EXERCISES_PATH, "utf8");
  const parsed = JSON.parse(raw);
  cachedExercises = parsed.map((item) => ({
    ...item,
    exerciseId: item.exerciseId || item.id,
    slug: item.slug || toSlug(item.name),
    bodyPart: String(item.bodyPart || "").toLowerCase().trim(),
    target: String(item.target || "").toLowerCase().trim(),
    equipment: String(item.equipment || "").toLowerCase().trim(),
    difficulty: String(item.difficulty || "intermediate").toLowerCase().trim(),
    category: String(item.category || "strength").toLowerCase().trim(),
    force: item.force ? String(item.force).toLowerCase().trim() : null,
    mechanic: item.mechanic ? String(item.mechanic).toLowerCase().trim() : null,
  }));
  return cachedExercises;
}

export function getSummaryData() {
  if (cachedSummary) return cachedSummary;
  if (fs.existsSync(SUMMARY_PATH)) {
    cachedSummary = JSON.parse(fs.readFileSync(SUMMARY_PATH, "utf8"));
    return cachedSummary;
  }
  const items = loadExercises();
  const byBodyPart = {};
  const byDifficulty = {};
  const byEquipment = {};
  let withGif = 0;
  let withImages = 0;
  let withInstructions = 0;

  for (const ex of items) {
    byBodyPart[ex.bodyPart] = (byBodyPart[ex.bodyPart] || 0) + 1;
    byDifficulty[ex.difficulty] = (byDifficulty[ex.difficulty] || 0) + 1;
    byEquipment[ex.equipment] = (byEquipment[ex.equipment] || 0) + 1;
    if (ex.gifUrl || ex.media?.gifUrl || ex.media?.localGif) withGif++;
    if (ex.imageUrl || ex.media?.thumbnailUrl || (ex.media?.images && ex.media.images.length)) withImages++;
    if (ex.instructions && ex.instructions.length) withInstructions++;
  }

  cachedSummary = {
    totalExercises: items.length,
    withGif,
    withImages,
    withInstructions,
    byBodyPart,
    byDifficulty,
    byEquipment,
    generatedAt: new Date().toISOString(),
  };
  return cachedSummary;
}

function formatLocalExercise(obj, req) {
  const baseUrl =
    (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "") ||
    `${req.protocol}://${req.get("host")}`;

  const resolvedGif = obj.media?.localGif
    ? `${baseUrl}${obj.media.localGif}`
    : obj.gifUrl || obj.media?.gifUrl || null;
  const resolvedImage = obj.media?.localThumbnail
    ? `${baseUrl}${obj.media.localThumbnail}`
    : obj.imageUrl || obj.media?.thumbnailUrl || null;

  return {
    ...obj,
    id: obj.exerciseId || obj.id || String(obj._id || ""),
    gifUrl: resolvedGif,
    imageUrl: resolvedImage,
  };
}

function matchesFilter(ex, query) {
  const { q, bodyPart, target, equipment, difficulty, category, force, mechanic, hasGif } =
    query;

  if (q && String(q).trim()) {
    const needle = String(q).trim().toLowerCase();
    const haystack = `${ex.name} ${ex.target} ${ex.bodyPart} ${ex.equipment} ${(ex.primaryMuscles || []).join(" ")}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  if (bodyPart && bodyPart !== "all" && ex.bodyPart !== String(bodyPart).toLowerCase().trim()) {
    return false;
  }
  if (target && target !== "all" && ex.target !== String(target).toLowerCase().trim()) {
    return false;
  }
  if (equipment && equipment !== "all" && ex.equipment !== String(equipment).toLowerCase().trim()) {
    return false;
  }
  if (difficulty && difficulty !== "all" && ex.difficulty !== String(difficulty).toLowerCase().trim()) {
    return false;
  }
  if (category && category !== "all" && ex.category !== String(category).toLowerCase().trim()) {
    return false;
  }
  if (force && ex.force !== String(force).toLowerCase().trim()) {
    return false;
  }
  if (mechanic && ex.mechanic !== String(mechanic).toLowerCase().trim()) {
    return false;
  }
  if (hasGif === "true") {
    const has = Boolean(ex.gifUrl || ex.media?.gifUrl || ex.media?.localGif);
    if (!has) return false;
  }
  return true;
}

export function listLocal(req) {
  const items = loadExercises();
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const sortBy = ["name", "bodyPart", "target", "equipment", "difficulty", "createdAt"].includes(
    req.query.sortBy,
  )
    ? req.query.sortBy
    : "name";
  const order = req.query.order === "desc" ? -1 : 1;

  const filtered = items.filter((ex) => matchesFilter(ex, req.query));
  filtered.sort((a, b) => {
    const va = String(a[sortBy] || "").toLowerCase();
    const vb = String(b[sortBy] || "").toLowerCase();
    if (va < vb) return -1 * order;
    if (va > vb) return 1 * order;
    return 0;
  });

  const total = filtered.length;
  const start = (page - 1) * limit;
  const slice = filtered.slice(start, start + limit);

  return {
    data: slice.map((ex) => formatLocalExercise(ex, req)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

export function metaLocal() {
  const items = loadExercises();
  const bodyParts = new Set();
  const targets = new Set();
  const equipment = new Set();
  const difficulties = new Set();
  const categories = new Set();

  for (const ex of items) {
    if (ex.bodyPart) bodyParts.add(ex.bodyPart);
    if (ex.target) targets.add(ex.target);
    if (ex.equipment) equipment.add(ex.equipment);
    if (ex.difficulty) difficulties.add(ex.difficulty);
    if (ex.category) categories.add(ex.category);
  }

  return {
    total: items.length,
    bodyParts: [...bodyParts].sort(),
    targets: [...targets].sort(),
    equipment: [...equipment].sort(),
    difficulties: [...difficulties].sort(),
    categories: [...categories].sort(),
  };
}

export function randomLocal(req) {
  const items = loadExercises();
  const count = Math.min(50, Math.max(1, Number(req.query.count) || 5));
  const filtered = items.filter((ex) => matchesFilter(ex, req.query));
  const copy = [...filtered];

  // Fisher-Yates partial shuffle
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return {
    data: copy.slice(0, count).map((ex) => formatLocalExercise(ex, req)),
  };
}

export function getOneLocal(idOrSlug, req) {
  const items = loadExercises();
  const found = items.find(
    (ex) => ex.exerciseId === idOrSlug || ex.id === idOrSlug || ex.slug === idOrSlug,
  );
  return found ? formatLocalExercise(found, req) : null;
}

export function createLocal(body, req) {
  const items = loadExercises();
  const exerciseId = body.exerciseId || body.id || `custom-${Date.now()}`;
  const slug = body.slug || toSlug(body.name);
  const exists = items.some((ex) => ex.exerciseId === exerciseId || ex.slug === slug);
  if (exists) {
    const err = new Error("Duplicate exerciseId or slug");
    err.code = 11000;
    throw err;
  }
  const created = {
    ...body,
    id: exerciseId,
    exerciseId,
    slug,
    bodyPart: String(body.bodyPart).toLowerCase().trim(),
    target: String(body.target).toLowerCase().trim(),
    equipment: String(body.equipment).toLowerCase().trim(),
    difficulty: String(body.difficulty || "intermediate").toLowerCase().trim(),
    category: String(body.category || "strength").toLowerCase().trim(),
    sources: body.sources || ["custom"],
    createdAt: new Date().toISOString(),
  };
  items.push(created);
  cachedSummary = null;
  return formatLocalExercise(created, req);
}

export function updateLocal(idOrSlug, patch, req) {
  const items = loadExercises();
  const idx = items.findIndex(
    (ex) => ex.exerciseId === idOrSlug || ex.id === idOrSlug || ex.slug === idOrSlug,
  );
  if (idx === -1) return null;
  items[idx] = { ...items[idx], ...patch, updatedAt: new Date().toISOString() };
  cachedSummary = null;
  return formatLocalExercise(items[idx], req);
}

export function deleteLocal(idOrSlug) {
  const items = loadExercises();
  const idx = items.findIndex(
    (ex) => ex.exerciseId === idOrSlug || ex.id === idOrSlug || ex.slug === idOrSlug,
  );
  if (idx === -1) return null;
  const [removed] = items.splice(idx, 1);
  cachedSummary = null;
  return { message: "Exercise deleted", id: removed.exerciseId || removed.id };
}
