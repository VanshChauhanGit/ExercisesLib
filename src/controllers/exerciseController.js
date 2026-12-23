import mongoose from "mongoose";
import Exercise from "../models/Exercise.js";
import {
  listLocal,
  metaLocal,
  randomLocal,
  getOneLocal,
  createLocal,
  updateLocal,
  deleteLocal,
  getSummaryData,
} from "../services/localStore.js";

function toSlug(name = "") {
  return name
    .toLowerCase()
    .replace(/['’"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatExercise(doc, req) {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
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
    id: obj.exerciseId || String(obj._id),
    gifUrl: resolvedGif,
    imageUrl: resolvedImage,
  };
}

function buildFilter(query) {
  const filter = {};
  const { q, bodyPart, target, equipment, difficulty, category, force, mechanic, hasGif } =
    query;

  if (q && String(q).trim()) {
    const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: escaped, $options: "i" } },
      { target: { $regex: escaped, $options: "i" } },
      { bodyPart: { $regex: escaped, $options: "i" } },
      { equipment: { $regex: escaped, $options: "i" } },
    ];
  }
  if (bodyPart && bodyPart !== "all") {
    filter.bodyPart = String(bodyPart).toLowerCase().trim();
  }
  if (target && target !== "all") {
    filter.target = String(target).toLowerCase().trim();
  }
  if (equipment && equipment !== "all") {
    filter.equipment = String(equipment).toLowerCase().trim();
  }
  if (difficulty && difficulty !== "all") {
    filter.difficulty = String(difficulty).toLowerCase().trim();
  }
  if (category && category !== "all") {
    filter.category = String(category).toLowerCase().trim();
  }
  if (force) {
    filter.force = String(force).toLowerCase().trim();
  }
  if (mechanic) {
    filter.mechanic = String(mechanic).toLowerCase().trim();
  }
  if (hasGif === "true") {
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ gifUrl: { $ne: null } }, { "media.localGif": { $ne: null } }] },
    ];
  }

  return filter;
}

export async function listExercises(req, res) {
  try {
    if (req.dataSource === "local-json") {
      return res.json(listLocal(req));
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const sortBy = ["name", "bodyPart", "target", "equipment", "difficulty", "createdAt"].includes(
      req.query.sortBy,
    )
      ? req.query.sortBy
      : "name";
    const order = req.query.order === "desc" ? -1 : 1;

    const filter = buildFilter(req.query);
    const [items, total] = await Promise.all([
      Exercise.find(filter)
        .sort({ [sortBy]: order })
        .skip((page - 1) * limit)
        .limit(limit),
      Exercise.countDocuments(filter),
    ]);

    res.json({
      data: items.map((doc) => formatExercise(doc, req)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch exercises", error: err.message });
  }
}

export async function getMeta(req, res) {
  try {
    if (req.dataSource === "local-json") {
      return res.json(metaLocal());
    }

    const [total, bodyParts, targets, equipment, difficulties, categories] =
      await Promise.all([
        Exercise.countDocuments(),
        Exercise.distinct("bodyPart"),
        Exercise.distinct("target"),
        Exercise.distinct("equipment"),
        Exercise.distinct("difficulty"),
        Exercise.distinct("category"),
      ]);

    res.json({
      total,
      bodyParts: bodyParts.sort(),
      targets: targets.sort(),
      equipment: equipment.sort(),
      difficulties: difficulties.sort(),
      categories: categories.sort(),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch metadata", error: err.message });
  }
}

export async function getSummary(req, res) {
  try {
    if (req.dataSource === "local-json") {
      return res.json(getSummaryData());
    }

    const [totalExercises, withGif, withImages, withInstructions, bpAgg, diffAgg, eqAgg] =
      await Promise.all([
        Exercise.countDocuments(),
        Exercise.countDocuments({
          $or: [{ gifUrl: { $ne: null } }, { "media.localGif": { $ne: null } }],
        }),
        Exercise.countDocuments({
          $or: [
            { imageUrl: { $ne: null } },
            { "media.thumbnailUrl": { $ne: null } },
            { "media.images.0": { $exists: true } },
          ],
        }),
        Exercise.countDocuments({ "instructions.0": { $exists: true } }),
        Exercise.aggregate([{ $group: { _id: "$bodyPart", count: { $sum: 1 } } }]),
        Exercise.aggregate([{ $group: { _id: "$difficulty", count: { $sum: 1 } } }]),
        Exercise.aggregate([{ $group: { _id: "$equipment", count: { $sum: 1 } } }]),
      ]);

    const toMap = (rows) =>
      rows.reduce((acc, row) => {
        if (row._id) acc[row._id] = row.count;
        return acc;
      }, {});

    res.json({
      totalExercises,
      withGif,
      withImages,
      withInstructions,
      byBodyPart: toMap(bpAgg),
      byDifficulty: toMap(diffAgg),
      byEquipment: toMap(eqAgg),
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch summary", error: err.message });
  }
}

export async function getRandomExercises(req, res) {
  try {
    if (req.dataSource === "local-json") {
      return res.json(randomLocal(req));
    }

    const count = Math.min(50, Math.max(1, Number(req.query.count) || 5));
    const filter = buildFilter(req.query);
    const docs = await Exercise.aggregate([
      { $match: filter },
      { $sample: { size: count } },
    ]);
    res.json({
      data: docs.map((doc) => formatExercise(doc, req)),
    });
  } catch (err) {
    res.status(500).json({ message: "Failed to sample exercises", error: err.message });
  }
}

export async function getExercise(req, res) {
  try {
    const { idOrSlug } = req.params;

    if (req.dataSource === "local-json") {
      const doc = getOneLocal(idOrSlug, req);
      if (!doc) {
        return res.status(404).json({ message: "Exercise not found" });
      }
      return res.json(doc);
    }

    const orQuery = [{ exerciseId: idOrSlug }, { slug: idOrSlug }];
    if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
      orQuery.push({ _id: idOrSlug });
    }
    const doc = await Exercise.findOne({ $or: orQuery });
    if (!doc) {
      return res.status(404).json({ message: "Exercise not found" });
    }
    res.json(formatExercise(doc, req));
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch exercise", error: err.message });
  }
}

export async function createExercise(req, res) {
  try {
    const body = req.body || {};
    if (!body.name || !body.bodyPart || !body.target || !body.equipment) {
      return res.status(400).json({
        message: "Required fields: name, bodyPart, target, equipment",
      });
    }

    if (req.dataSource === "local-json") {
      const created = createLocal(body, req);
      return res.status(201).json(created);
    }

    const exerciseId = body.exerciseId || body.id || `custom-${Date.now()}`;
    const slug = body.slug || toSlug(body.name);

    const created = await Exercise.create({
      ...body,
      exerciseId,
      slug,
      sources: body.sources || ["custom"],
    });

    res.status(201).json(formatExercise(created, req));
  } catch (err) {
    const status = err.code === 11000 ? 409 : 400;
    res.status(status).json({ message: "Failed to create exercise", error: err.message });
  }
}

export async function updateExercise(req, res) {
  try {
    const { idOrSlug } = req.params;

    if (req.dataSource === "local-json") {
      const updated = updateLocal(idOrSlug, req.body || {}, req);
      if (!updated) {
        return res.status(404).json({ message: "Exercise not found" });
      }
      return res.json(updated);
    }

    const orQuery = [{ exerciseId: idOrSlug }, { slug: idOrSlug }];
    if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
      orQuery.push({ _id: idOrSlug });
    }
    const updated = await Exercise.findOneAndUpdate(
      { $or: orQuery },
      { $set: req.body },
      { new: true, runValidators: true },
    );
    if (!updated) {
      return res.status(404).json({ message: "Exercise not found" });
    }
    res.json(formatExercise(updated, req));
  } catch (err) {
    res.status(400).json({ message: "Failed to update exercise", error: err.message });
  }
}

export async function deleteExercise(req, res) {
  try {
    const { idOrSlug } = req.params;

    if (req.dataSource === "local-json") {
      const deleted = deleteLocal(idOrSlug);
      if (!deleted) {
        return res.status(404).json({ message: "Exercise not found" });
      }
      return res.json(deleted);
    }

    const orQuery = [{ exerciseId: idOrSlug }, { slug: idOrSlug }];
    if (mongoose.Types.ObjectId.isValid(idOrSlug)) {
      orQuery.push({ _id: idOrSlug });
    }
    const deleted = await Exercise.findOneAndDelete({ $or: orQuery });
    if (!deleted) {
      return res.status(404).json({ message: "Exercise not found" });
    }
    res.json({ message: "Exercise deleted", id: deleted.exerciseId });
  } catch (err) {
    res.status(500).json({ message: "Failed to delete exercise", error: err.message });
  }
}
