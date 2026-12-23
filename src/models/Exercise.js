import mongoose from "mongoose";

const mediaSchema = new mongoose.Schema(
  {
    gifUrl: { type: String, default: null },
    localGif: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    localThumbnail: { type: String, default: null },
    images: { type: [String], default: [] },
    localImages: { type: [String], default: [] },
  },
  { _id: false },
);

const exerciseSchema = new mongoose.Schema(
  {
    exerciseId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    description: {
      type: String,
      default: "",
    },
    bodyPart: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    target: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    category: {
      type: String,
      default: "strength",
      lowercase: true,
      trim: true,
      index: true,
    },
    equipment: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    difficulty: {
      type: String,
      enum: ["beginner", "intermediate", "expert"],
      default: "intermediate",
      index: true,
    },
    force: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },
    mechanic: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },
    primaryMuscles: {
      type: [String],
      default: [],
    },
    secondaryMuscles: {
      type: [String],
      default: [],
    },
    instructions: {
      type: [String],
      default: [],
    },
    // Top-level convenience fields matching FitNova's existing UI
    gifUrl: {
      type: String,
      default: null,
    },
    imageUrl: {
      type: String,
      default: null,
    },
    media: {
      type: mediaSchema,
      default: () => ({}),
    },
    sources: {
      type: [String],
      default: [],
    },
    attribution: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

exerciseSchema.index({
  name: "text",
  description: "text",
  target: "text",
  bodyPart: "text",
  equipment: "text",
});

const Exercise = mongoose.model("Exercise", exerciseSchema);

export default Exercise;
