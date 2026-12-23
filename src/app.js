import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import connectDB from "./config/db.js";
import exerciseRoutes from "./routes/exerciseRoutes.js";
import { getSummary } from "./controllers/exerciseController.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEDIA_DIR = path.resolve(__dirname, "..", "data", "media");
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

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

// Serve static web UI assets (CSS, JS, icons)
app.use(
  express.static(PUBLIC_DIR, {
    index: false,
  }),
);

function apiInfoPayload(dataSource = "auto") {
  return {
    name: "ExercisesLib API",
    version: "1.0.0",
    description: "Public standalone exercise database & media API (2,082 exercises)",
    status: "ok",
    dataSource,
    endpoints: {
      info: "/api/info",
      summary: "/api/summary",
      list: "/api/exercises?q=&bodyPart=&target=&equipment=&difficulty=&category=&hasGif=&page=1&limit=50",
      meta: "/api/exercises/meta",
      random: "/api/exercises/random?count=5&bodyPart=chest",
      detail: "/api/exercises/:idOrSlug",
      media: "/media/gifs/<slug>.gif and /media/images/<slug>-0.jpg",
    },
    writeAccess: "Protected via x-api-key (ADMIN_API_KEY)",
  };
}

// Root serves interactive web app for browsers, JSON directory for pure API clients
app.get("/", (req, res) => {
  const acceptsHtml = req.accepts(["html", "json"]) === "html";
  if (acceptsHtml) {
    return res.sendFile(path.join(PUBLIC_DIR, "index.html"));
  }
  return res.json(apiInfoPayload());
});

// Edge caching for public read requests
app.use("/api", (req, res, next) => {
  if (req.method === "GET") {
    res.set("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  }
  next();
});

// Ensure MongoDB connection when available; gracefully fall back to local JSON dataset
let dbFailedAt = 0;
app.use("/api", async (req, res, next) => {
  const now = Date.now();
  // Avoid waiting on timeout on every single request if DB was just unreachable
  if (dbFailedAt && now - dbFailedAt < 15000) {
    req.dataSource = "local-json";
    res.set("X-Data-Source", "local-json");
    return next();
  }

  try {
    await connectDB({ timeoutMs: 2000 });
    dbFailedAt = 0;
    req.dataSource = "mongodb";
    res.set("X-Data-Source", "mongodb");
    next();
  } catch {
    dbFailedAt = now;
    req.dataSource = "local-json";
    res.set("X-Data-Source", "local-json");
    next();
  }
});

app.get("/api", (req, res) => {
  res.json(apiInfoPayload(req.dataSource));
});

app.get("/api/info", (req, res) => {
  res.json(apiInfoPayload(req.dataSource));
});

app.get("/api/summary", getSummary);

app.use("/api/exercises", exerciseRoutes);

export default app;
