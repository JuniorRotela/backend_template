import { Request, Response } from "express";
import { AppDataSource } from "../db";
import { GourmetClient } from "../entities/GourmetClient";
import { GourmetConfig } from "../entities/GourmetConfig";

const DEFAULT_PRICE_PER_KG = 80000;

// Normaliza textos opcionales: trim, vacío → null y respeta el largo de la columna.
const normalizeOptionalText = (value: unknown, maxLength: number): string | null => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.slice(0, maxLength);
};

const parseId = (raw: string): number | null => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const getFirstConfig = async (): Promise<GourmetConfig | null> => {
  const repository = AppDataSource.getRepository(GourmetConfig);
  const configs = await repository.find({ order: { id: "ASC" }, take: 1 });
  return configs[0] || null;
};

// ─── Clientes gourmet ─────────────────────────────────────────
export const getGourmetClients = async (_req: Request, res: Response) => {
  try {
    const clients = await AppDataSource.getRepository(GourmetClient).find({
      order: { name: "ASC" },
    });
    return res.json(clients);
  } catch (error: any) {
    console.error("🚀 ~ getGourmetClients ~ error:", error);
    return res.status(500).json({ message: "No se pudieron obtener los clientes gourmet" });
  }
};

export const createGourmetClient = async (req: Request, res: Response) => {
  const { name, address, phone, company } = req.body ?? {};

  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ message: "El nombre del cliente es obligatorio" });
  }

  const trimmedName = name.trim();
  if (trimmedName.length > 150) {
    return res.status(400).json({ message: "El nombre del cliente no puede superar los 150 caracteres" });
  }

  try {
    const repository = AppDataSource.getRepository(GourmetClient);
    const client = repository.create({ name: trimmedName });
    client.address = normalizeOptionalText(address, 255) as string;
    client.phone = normalizeOptionalText(phone, 50) as string;
    client.company = normalizeOptionalText(company, 150) as string;

    const savedClient = await repository.save(client);
    console.log("🚀 ~ createGourmetClient ~ cliente creado:", savedClient.id);
    return res.status(201).json(savedClient);
  } catch (error: any) {
    console.error("🚀 ~ createGourmetClient ~ error:", error);
    return res.status(500).json({ message: "No se pudo crear el cliente gourmet" });
  }
};

export const updateGourmetClient = async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ message: "ID de cliente inválido" });
  }

  const { name, address, phone, company } = req.body ?? {};
  const updates: Record<string, unknown> = {};

  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "El nombre del cliente es obligatorio" });
    }
    const trimmedName = name.trim();
    if (trimmedName.length > 150) {
      return res.status(400).json({ message: "El nombre del cliente no puede superar los 150 caracteres" });
    }
    updates.name = trimmedName;
  }

  if (address !== undefined) updates.address = normalizeOptionalText(address, 255);
  if (phone !== undefined) updates.phone = normalizeOptionalText(phone, 50);
  if (company !== undefined) updates.company = normalizeOptionalText(company, 150);

  try {
    const repository = AppDataSource.getRepository(GourmetClient);
    const client = await repository.findOneBy({ id });
    if (!client) {
      return res.status(404).json({ message: "Cliente gourmet no encontrado" });
    }

    repository.merge(client, updates as any);
    const savedClient = await repository.save(client);
    console.log("🚀 ~ updateGourmetClient ~ cliente actualizado:", savedClient.id);
    return res.json(savedClient);
  } catch (error: any) {
    console.error("🚀 ~ updateGourmetClient ~ error:", error);
    return res.status(500).json({ message: "No se pudo actualizar el cliente gourmet" });
  }
};

export const deleteGourmetClient = async (req: Request, res: Response) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ message: "ID de cliente inválido" });
  }

  try {
    const repository = AppDataSource.getRepository(GourmetClient);
    const client = await repository.findOneBy({ id });
    if (!client) {
      return res.status(404).json({ message: "Cliente gourmet no encontrado" });
    }

    await repository.remove(client);
    console.log("🚀 ~ deleteGourmetClient ~ cliente eliminado:", id);
    return res.json({ message: "Cliente eliminado" });
  } catch (error: any) {
    console.error("🚀 ~ deleteGourmetClient ~ error:", error);
    return res.status(500).json({ message: "No se pudo eliminar el cliente gourmet" });
  }
};

// ─── Configuración gourmet (precio por kg) ────────────────────
export const getGourmetConfig = async (_req: Request, res: Response) => {
  try {
    const repository = AppDataSource.getRepository(GourmetConfig);
    let config = await getFirstConfig();

    if (!config) {
      config = await repository.save(repository.create({ price_per_kg: DEFAULT_PRICE_PER_KG }));
      console.log("🚀 ~ getGourmetConfig ~ configuración creada con precio por defecto:", config.price_per_kg);
    }

    return res.json({
      id: config.id,
      price_per_kg: config.price_per_kg,
      updated_at: config.updated_at,
    });
  } catch (error: any) {
    console.error("🚀 ~ getGourmetConfig ~ error:", error);
    return res.status(500).json({ message: "No se pudo obtener la configuración gourmet" });
  }
};

export const updateGourmetConfig = async (req: Request, res: Response) => {
  const { price_per_kg } = req.body ?? {};

  if (typeof price_per_kg !== "number" && typeof price_per_kg !== "string") {
    return res.status(400).json({ message: "El precio por kg debe ser un número mayor a cero" });
  }

  const numericPrice = Number(price_per_kg);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return res.status(400).json({ message: "El precio por kg debe ser un número mayor a cero" });
  }
  if (numericPrice > 100_000_000) {
    return res.status(400).json({ message: "El precio por kg es demasiado alto" });
  }

  try {
    const repository = AppDataSource.getRepository(GourmetConfig);
    let config = await getFirstConfig();
    if (!config) {
      config = repository.create({ price_per_kg: DEFAULT_PRICE_PER_KG });
    }

    config.price_per_kg = Math.round(numericPrice);
    const savedConfig = await repository.save(config);
    console.log("🚀 ~ updateGourmetConfig ~ precio por kg actualizado:", savedConfig.price_per_kg);

    return res.json({
      id: savedConfig.id,
      price_per_kg: savedConfig.price_per_kg,
      updated_at: savedConfig.updated_at,
    });
  } catch (error: any) {
    console.error("🚀 ~ updateGourmetConfig ~ error:", error);
    return res.status(500).json({ message: "No se pudo actualizar la configuración gourmet" });
  }
};
