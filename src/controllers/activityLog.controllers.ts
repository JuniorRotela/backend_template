import { Request, Response } from "express";
import { And, LessThan, MoreThanOrEqual } from "typeorm";
import { AppDataSource } from "../db";
import { AdminActivityLog } from "../entities/AdminActivityLog";
import { AuthenticatedRequest } from "../middleware/authenticate";

const ALLOWED_ACTIONS = new Set(["create", "update", "status_change"]);

export const createActivityLog = async (req: AuthenticatedRequest, res: Response) => {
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
    const repository = AppDataSource.getRepository(AdminActivityLog);
    const log = repository.create({
      user_id: req.user!.id,
      username: req.user!.username,
      user_level: Number(req.user!.id_level),
      action,
      entity_type: entityType,
      entity_id: entityId != null ? String(entityId).slice(0, 100) : null,
      description,
      metadata: metadata && typeof metadata === "object" && !Array.isArray(metadata) ? metadata : null,
    });

    const savedLog = await repository.save(log);
    return res.status(201).json(savedLog);
  } catch (error: any) {
    console.error("Error creando actividad administrativa:", error.message);
    return res.status(500).json({ message: "No se pudo registrar la actividad" });
  }
};

export const getActivityLogs = async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, action } = req.query;
    const where: Record<string, unknown> = {};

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
    if (start && end) where.created_at = And(MoreThanOrEqual(start), LessThan(end));
    else if (start) where.created_at = MoreThanOrEqual(start);
    else if (end) where.created_at = LessThan(end);

    const logs = await AppDataSource.getRepository(AdminActivityLog).find({
      where,
      order: { created_at: "DESC" },
      take: 500,
    });

    return res.json(logs);
  } catch (error: any) {
    console.error("Error consultando actividades administrativas:", error.message);
    return res.status(500).json({ message: "No se pudo consultar el historial" });
  }
};
