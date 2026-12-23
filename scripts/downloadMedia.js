import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const INPUT_FILE = path.join(ROOT, "data", "exercises.json");
const OUTPUT_FILE = path.join(ROOT, "data", "exercises.local.json");
const GIF_DIR = path.join(ROOT, "data", "media", "gifs");
const IMG_DIR = path.join(ROOT, "data", "media", "images");

function getArg(name, fallback) {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const CONCURRENCY = Math.max(1, Number(getArg("concurrency", "6")));
const LIMIT = Number(getArg("limit", "0")); // 0 = all
const TYPE = getArg("type", "all"); // all | gifs | images
const RETRIES = 3;

function getExtFromUrl(url, fallback = ".jpg") {
  try {
    const pathname = new URL(url).pathname;
    const ext = path.extname(pathname).toLowerCase();
    return ext && ext.length <= 5 ? ext : fallback;
  } catch {
    return fallback;
  }
}

async function fileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.size > 0;
  } catch {
    return false;
  }
}

async function downloadFile(url, destPath) {
  if (!url) return false;
  if (await fileExists(destPath)) return "skipped";

  for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        if (res.status === 404) return "missing";
        throw new Error(`HTTP ${res.status}`);
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(destPath, buffer);
      return "downloaded";
    } catch (err) {
      if (attempt === RETRIES) {
        console.warn(`  ✗ Failed (${url}): ${err.message}`);
        return "failed";
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  return "failed";
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const current = idx++;
      await worker(items[current], current);
    }
  }
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => next(),
  );
  await Promise.all(runners);
}

async function main() {
  await fs.mkdir(GIF_DIR, { recursive: true });
  await fs.mkdir(IMG_DIR, { recursive: true });

  const allExercises = JSON.parse(await fs.readFile(INPUT_FILE, "utf8"));
  const targets = LIMIT > 0 ? allExercises.slice(0, LIMIT) : allExercises;

  console.log(
    `Downloading media for ${targets.length} exercises (type=${TYPE}, concurrency=${CONCURRENCY})...`,
  );

  const stats = {
    gifs: { downloaded: 0, skipped: 0, missing: 0, failed: 0 },
    images: { downloaded: 0, skipped: 0, missing: 0, failed: 0 },
  };

  let done = 0;

  await runPool(targets, CONCURRENCY, async (ex) => {
    const slug = ex.slug || ex.id;

    // 1. GIF animation
    if ((TYPE === "all" || TYPE === "gifs") && ex.media?.gifUrl) {
      const ext = getExtFromUrl(ex.media.gifUrl, ".gif");
      const filename = `${slug}${ext}`;
      const dest = path.join(GIF_DIR, filename);
      const status = await downloadFile(ex.media.gifUrl, dest);
      if (status && stats.gifs[status] !== undefined) stats.gifs[status] += 1;
      if (status === "downloaded" || status === "skipped") {
        ex.media.localGif = `/media/gifs/${filename}`;
      }
    }

    // 2. Thumbnail + step images
    if (TYPE === "all" || TYPE === "images") {
      const images = Array.isArray(ex.media?.images) ? ex.media.images : [];
      const localImages = [];

      for (let i = 0; i < images.length; i += 1) {
        const imgUrl = images[i];
        const ext = getExtFromUrl(imgUrl, ".jpg");
        const filename = `${slug}-${i}${ext}`;
        const dest = path.join(IMG_DIR, filename);
        const status = await downloadFile(imgUrl, dest);
        if (status && stats.images[status] !== undefined) {
          stats.images[status] += 1;
        }
        if (status === "downloaded" || status === "skipped") {
          localImages.push(`/media/images/${filename}`);
        }
      }

      if (localImages.length > 0) {
        ex.media.localImages = localImages;
        ex.media.localThumbnail = localImages[0];
      }
    }

    done += 1;
    if (done % 50 === 0 || done === targets.length) {
      console.log(`Progress: ${done}/${targets.length}`);
    }
  });

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(allExercises, null, 2), "utf8");

  console.log("\n✅ Media download complete!");
  console.log("   GIFs:   ", stats.gifs);
  console.log("   Images: ", stats.images);
  console.log(`   Updated manifest: ${OUTPUT_FILE}`);
  console.log(
    "   Tip: Set PUBLIC_BASE_URL in .env to serve local media via your API.",
  );
}

main().catch((err) => {
  console.error("Media download failed:", err);
  process.exit(1);
});
