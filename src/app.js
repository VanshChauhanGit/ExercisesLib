import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import connectDB from "./config/db.js";
import exerciseRoutes from "./routes/exerciseRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEDIA_DIR = path.resolve(__dirname, "..", "data", "media");

const app = express();

app.set("trust proxy", 1);
app.use(cors());
app.use(express.json({ limit: "2mb" }));

// Serve self-hosted GIFs & images with long-lived caching
app.use(
  "/media",
  express.static(MEDIA_DIR, {
    maxAge: "30d",
    immutable: true,
  }),
);

app.get("/", (req, res) => {
  res.json({
    name: "ExerciseLib API",
    version: "1.0.0",
    description: "Public standalone exercise database & media API (2,082 exercises)",
    status: "ok",
    endpoints: {
      list: "/api/exercises?q=&bodyPart=&target=&equipment=&difficulty=&category=&hasGif=&page=1&limit=50",
      meta: "/api/exercises/meta",
      random: "/api/exercises/random?count=5&bodyPart=chest",
      detail: "/api/exercises/:idOrSlug",
      media: "/media/gifs/<slug>.gif and /media/images/<slug>-0.jpg",
    },
    writeAccess: "Protected via x-api-key (ADMIN_API_KEY)",
  });
});

// Edge caching for public read requests
app.use("/api", (req, res, next) => {
  if (req.method === "GET") {
    res.set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  }
  next();
});

// Ensure MongoDB connection on serverless environments (e.g. Vercel)
app.use("/api", async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    res.status(500).json({
      message: "Database connection failed",
      error: error.message,
    });
  }
});

app.use("/api/exercises", exerciseRoutes);

export default app;
