import { Router } from "express";
import {
  listExercises,
  getMeta,
  getRandomExercises,
  getExercise,
  createExercise,
  updateExercise,
  deleteExercise,
} from "../controllers/exerciseController.js";
import requireAdmin from "../middleware/adminAuth.js";

const router = Router();

router.get("/", listExercises);
router.get("/meta", getMeta);
router.get("/random", getRandomExercises);
router.get("/:idOrSlug", getExercise);
router.post("/", requireAdmin, createExercise);
router.put("/:idOrSlug", requireAdmin, updateExercise);
router.delete("/:idOrSlug", requireAdmin, deleteExercise);

export default router;
