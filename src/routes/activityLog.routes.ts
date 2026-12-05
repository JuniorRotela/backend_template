import { Router } from "express";
import { createActivityLog, getActivityLogs } from "../controllers/activityLog.controllers";
import { authenticate, requireAdmin } from "../middleware/authenticate";

const router = Router();

router.post("/activity-logs", authenticate, createActivityLog);
router.get("/activity-logs", authenticate, requireAdmin, getActivityLogs);

export default router;
