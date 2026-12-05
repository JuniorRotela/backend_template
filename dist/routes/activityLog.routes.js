"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const activityLog_controllers_1 = require("../controllers/activityLog.controllers");
const authenticate_1 = require("../middleware/authenticate");
const router = (0, express_1.Router)();
router.post("/activity-logs", authenticate_1.authenticate, activityLog_controllers_1.createActivityLog);
router.get("/activity-logs", authenticate_1.authenticate, authenticate_1.requireAdmin, activityLog_controllers_1.getActivityLogs);
exports.default = router;
