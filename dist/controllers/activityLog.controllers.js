"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getActivityLogs = exports.createActivityLog = void 0;
const typeorm_1 = require("typeorm");
const db_1 = require("../db");
const AdminActivityLog_1 = require("../entities/AdminActivityLog");
const ALLOWED_ACTIONS = new Set(["create", "update", "status_change"]);
const createActivityLog = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { action, entityType, entityId, description, metadata } = req.body;
    if (!ALLOWED_ACTIONS.has(action) || typeof entityType !== "string" || typeof description !== "string") {
        return res.status(400).json({ message: "Datos de actividad inválidos" });
    }
    if (entityType.length > 100 || description.length > 10000) {
        return res.status(400).json({ message: "La actividad supera el tamaño permitido" });
    }
    if (metadata && (typeof metadata !== "object" || Array.isArray(metadata) || JSON.stringify(metadata).length > 10000)) {
        return res.status(400).json({ message: "Metadatos inválidos o demasiado grandes" });
    }
    try {
        const repository = db_1.AppDataSource.getRepository(AdminActivityLog_1.AdminActivityLog);
        const log = repository.create({
            user_id: req.user.id,
            username: req.user.username,
            user_level: Number(req.user.id_level),
            action,
            entity_type: entityType,
            entity_id: entityId != null ? String(entityId).slice(0, 100) : null,
            description,
            metadata: metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : null,
        });
        const savedLog = yield repository.save(log);
        return res.status(201).json(savedLog);
    }
    catch (error) {
        console.error("Error creando actividad administrativa:", error.message);
        return res.status(500).json({ message: "No se pudo registrar la actividad" });
    }
});
exports.createActivityLog = createActivityLog;
const getActivityLogs = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { startDate, endDate, action } = req.query;
        const where = {};
        if (action && action !== "all") {
            if (!ALLOWED_ACTIONS.has(String(action))) {
                return res.status(400).json({ message: "Acción inválida" });
            }
            where.action = String(action);
        }
        const start = startDate ? new Date(String(startDate)) : null;
        const end = endDate ? new Date(String(endDate)) : null;
        if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))) {
            return res.status(400).json({ message: "Rango de fechas inválido" });
        }
        if (start && end)
            where.created_at = (0, typeorm_1.And)((0, typeorm_1.MoreThanOrEqual)(start), (0, typeorm_1.LessThan)(end));
        else if (start)
            where.created_at = (0, typeorm_1.MoreThanOrEqual)(start);
        else if (end)
            where.created_at = (0, typeorm_1.LessThan)(end);
        const logs = yield db_1.AppDataSource.getRepository(AdminActivityLog_1.AdminActivityLog).find({
            where,
            order: { created_at: "DESC" },
            take: 500,
        });
        return res.json(logs);
    }
    catch (error) {
        console.error("Error consultando actividades administrativas:", error.message);
        return res.status(500).json({ message: "No se pudo consultar el historial" });
    }
});
exports.getActivityLogs = getActivityLogs;
