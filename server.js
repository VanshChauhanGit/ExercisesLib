import "dotenv/config";
import app from "./src/app.js";
import connectDB from "./src/config/db.js";

const PORT = Number(process.env.PORT) || 5050;

async function start() {
  try {
    await connectDB({ timeoutMs: 2500 });
  } catch (err) {
    console.warn(`MongoDB unavailable (${err.message}). Serving live API from data/exercises.json.`);
  }
  app.listen(PORT, () => {
    console.log(`ExercisesLib running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
