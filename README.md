# ExercisesLib

Public standalone exercise database, media store (**GIFs & images**), interactive API playground, and REST API covering **2,082 unique exercises**.

- **Live Webpage & API:** https://exerciseslib.vercel.app/
- **GitHub Repository:** https://github.com/VanshChauhanGit/ExercisesLib
- Read (`GET`) endpoints are **public** with CDN edge caching (`s-maxage=300`).
- Write (`POST` / `PUT` / `DELETE`) endpoints are **protected** by `ADMIN_API_KEY` (`x-api-key` header or `Authorization: Bearer <key>`).

## What's Inside

- `data/exercises.json` — Normalized, deduplicated dataset merged from:
  - [`yuhonas/free-exercise-db`](https://github.com/yuhonas/free-exercise-db) (897 exercises, Public Domain / Unlicense)
  - [`hasaneyldrm/exercises-dataset`](https://github.com/hasaneyldrm/exercises-dataset) (1,324 exercises with GIF animations & thumbnails)
- `data/summary.json` — Counts by body part, difficulty, equipment, and media coverage.
- `data/media/gifs/` & `data/media/images/` — Local storage for downloaded GIF animations and step/thumbnail images (served at `/media/...`).
- `scripts/fetchDatasets.js` — Downloads, normalizes, deduplicates, and merges raw JSON datasets.
- `scripts/downloadMedia.js` — Resumable, concurrent downloader for all GIFs and images.
- `scripts/seedDatabase.js` — Idempotent MongoDB bulk upserter (`bulkWrite`).
- `scripts/stats.js` — Prints dataset and local media statistics.
- `public/` — Interactive light/dark webpage, Exercise Explorer, and Live Public API Playground served at `/`.
- `src/` — Express 5 + Mongoose 9 REST API (with automatic `data/exercises.json` fallback when MongoDB is unavailable).
- `api/index.js` & `vercel.json` — Ready-to-deploy Vercel serverless configuration.

> **Licensing note:** The metadata from `free-exercise-db` is Public Domain (Unlicense). Items sourced from `exercises-dataset` carry attribution metadata (`© Gym visual — https://gymvisual.com/`); review media licensing before commercial redistribution.

## Quickstart (Local)

```bash
cd exerciseslib
cp .env.example .env
npm install
```

### 1. Rebuild / refresh the merged JSON dataset (already generated: 2,082 exercises)
```bash
npm run fetch-data
# or force re-download raw sources:
node scripts/fetchDatasets.js --refresh
```

### 2. Download GIFs & images locally
Test with a small batch first:
```bash
node scripts/downloadMedia.js --limit=20 --concurrency=6
```
Then download all GIFs & images (resumable — skips files that already exist):
```bash
npm run download-media
# or only GIFs / only images:
node scripts/downloadMedia.js --type=gifs
node scripts/downloadMedia.js --type=images
```
This writes `data/exercises.local.json` with local `/media/...` paths.

### 3. Seed MongoDB
Make sure `MONGO_URI` and `PUBLIC_BASE_URL` are set in `.env`, then run:
```bash
npm run seed
```

### 4. Start the API
```bash
npm run dev
```

## Deploy Live (Vercel + MongoDB Atlas)

1. **Commit & push** `exerciseslib/` to GitHub (`origin`), or move it into its own standalone `exerciseslib` repo.
2. **Create a new Vercel project** named **`exerciseslib`**:
   - **Root Directory**: `exerciseslib` (leave blank if using a standalone repo)
   - **Framework Preset**: Other
3. **Add Environment Variables** in Vercel:
   - `MONGO_URI` — your MongoDB Atlas connection string (e.g. `mongodb+srv://.../exerciseslib`)
   - `PUBLIC_BASE_URL` — `https://exerciseslib.vercel.app` (or your CDN URL if hosting media on Cloudflare R2 / S3 / Cloudinary)
   - `ADMIN_API_KEY` — a strong secret key to protect `POST`/`PUT`/`DELETE` (leave empty for a strictly read-only public API)
4. **Seed MongoDB Atlas** once from your machine:
   ```bash
   cd exerciseslib
   MONGO_URI="mongodb+srv://YOUR_ATLAS_URI/exerciseslib" npm run seed
   ```
5. **Verify live**:
   - `GET https://exerciseslib.vercel.app/`
   - `GET https://exerciseslib.vercel.app/api/exercises/meta`
   - `GET https://exerciseslib.vercel.app/api/exercises?limit=20&bodyPart=chest`

> **Media hosting note:** Vercel serverless functions cannot bundle hundreds of MB of local GIFs/images in `data/media/`. Until you upload `data/media/` to object storage (Cloudflare R2, AWS S3, or Cloudinary) and set `PUBLIC_BASE_URL` to that bucket/CDN URL, keep using the HTTPS URLs already stored in `exercises.json` (saved into MongoDB automatically by `npm run seed`).

## API Endpoints

| Method | Endpoint | Auth | Description |
| ------ | -------- | ---- | ----------- |
| `GET` | `/` | Public | API info & endpoint directory |
| `GET` | `/api/exercises` | Public | Search, filter (`q`, `bodyPart`, `target`, `equipment`, `difficulty`, `category`, `hasGif`), sort & paginate (`page`, `limit`) |
| `GET` | `/api/exercises/meta` | Public | Distinct values & total count |
| `GET` | `/api/exercises/random?count=5` | Public | Random exercises (supports same filters) |
| `GET` | `/api/exercises/:idOrSlug` | Public | Full exercise details by `exerciseId`, `slug`, or Mongo `_id` |
| `POST` | `/api/exercises` | `x-api-key` | Add a custom exercise |
| `PUT` | `/api/exercises/:idOrSlug` | `x-api-key` | Update an exercise |
| `DELETE` | `/api/exercises/:idOrSlug` | `x-api-key` | Delete an exercise |
| `GET` | `/media/gifs/<slug>.gif` | Public | Self-hosted exercise GIF animation |
| `GET` | `/media/images/<slug>-0.jpg` | Public | Self-hosted exercise image |
