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
exports.updateGourmetConfig = exports.getGourmetConfig = exports.deleteGourmetClient = exports.updateGourmetClient = exports.createGourmetClient = exports.getGourmetClients = void 0;
const db_1 = require("../db");
const GourmetClient_1 = require("../entities/GourmetClient");
const GourmetConfig_1 = require("../entities/GourmetConfig");
const DEFAULT_PRICE_PER_KG = 80000;
// Normaliza textos opcionales: trim, vacío → null y respeta el largo de la columna.
const normalizeOptionalText = (value, maxLength) => {
    if (value === undefined || value === null)
        return null;
    const text = String(value).trim();
    if (!text)
        return null;
    return text.slice(0, maxLength);
};
const parseId = (raw) => {
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
};
const getFirstConfig = () => __awaiter(void 0, void 0, void 0, function* () {
    const repository = db_1.AppDataSource.getRepository(GourmetConfig_1.GourmetConfig);
    const configs = yield repository.find({ order: { id: "ASC" }, take: 1 });
    return configs[0] || null;
});
// ─── Clientes gourmet ─────────────────────────────────────────
const getGourmetClients = (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const clients = yield db_1.AppDataSource.getRepository(GourmetClient_1.GourmetClient).find({
            order: { name: "ASC" },
        });
        return res.json(clients);
    }
    catch (error) {
        console.error("🚀 ~ getGourmetClients ~ error:", error);
        return res.status(500).json({ message: "No se pudieron obtener los clientes gourmet" });
    }
});
exports.getGourmetClients = getGourmetClients;
const createGourmetClient = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { name, address, phone, company } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ message: "El nombre del cliente es obligatorio" });
    }
    const trimmedName = name.trim();
    if (trimmedName.length > 150) {
        return res.status(400).json({ message: "El nombre del cliente no puede superar los 150 caracteres" });
    }
    try {
        const repository = db_1.AppDataSource.getRepository(GourmetClient_1.GourmetClient);
        const client = repository.create({ name: trimmedName });
        client.address = normalizeOptionalText(address, 255);
        client.phone = normalizeOptionalText(phone, 50);
        client.company = normalizeOptionalText(company, 150);
        const savedClient = yield repository.save(client);
        console.log("🚀 ~ createGourmetClient ~ cliente creado:", savedClient.id);
        return res.status(201).json(savedClient);
    }
    catch (error) {
        console.error("🚀 ~ createGourmetClient ~ error:", error);
        return res.status(500).json({ message: "No se pudo crear el cliente gourmet" });
    }
});
exports.createGourmetClient = createGourmetClient;
const updateGourmetClient = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const id = parseId(req.params.id);
    if (id === null) {
        return res.status(400).json({ message: "ID de cliente inválido" });
    }
    const { name, address, phone, company } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    const updates = {};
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
    if (address !== undefined)
        updates.address = normalizeOptionalText(address, 255);
    if (phone !== undefined)
        updates.phone = normalizeOptionalText(phone, 50);
    if (company !== undefined)
        updates.company = normalizeOptionalText(company, 150);
    try {
        const repository = db_1.AppDataSource.getRepository(GourmetClient_1.GourmetClient);
        const client = yield repository.findOneBy({ id });
        if (!client) {
            return res.status(404).json({ message: "Cliente gourmet no encontrado" });
        }
        repository.merge(client, updates);
        const savedClient = yield repository.save(client);
        console.log("🚀 ~ updateGourmetClient ~ cliente actualizado:", savedClient.id);
        return res.json(savedClient);
    }
    catch (error) {
        console.error("🚀 ~ updateGourmetClient ~ error:", error);
        return res.status(500).json({ message: "No se pudo actualizar el cliente gourmet" });
    }
});
exports.updateGourmetClient = updateGourmetClient;
const deleteGourmetClient = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = parseId(req.params.id);
    if (id === null) {
        return res.status(400).json({ message: "ID de cliente inválido" });
    }
    try {
        const repository = db_1.AppDataSource.getRepository(GourmetClient_1.GourmetClient);
        const client = yield repository.findOneBy({ id });
        if (!client) {
            return res.status(404).json({ message: "Cliente gourmet no encontrado" });
        }
        yield repository.remove(client);
        console.log("🚀 ~ deleteGourmetClient ~ cliente eliminado:", id);
        return res.json({ message: "Cliente eliminado" });
    }
    catch (error) {
        console.error("🚀 ~ deleteGourmetClient ~ error:", error);
        return res.status(500).json({ message: "No se pudo eliminar el cliente gourmet" });
    }
});
exports.deleteGourmetClient = deleteGourmetClient;
// ─── Configuración gourmet (precio por kg) ────────────────────
const getGourmetConfig = (_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const repository = db_1.AppDataSource.getRepository(GourmetConfig_1.GourmetConfig);
        let config = yield getFirstConfig();
        if (!config) {
            config = yield repository.save(repository.create({ price_per_kg: DEFAULT_PRICE_PER_KG }));
            console.log("🚀 ~ getGourmetConfig ~ configuración creada con precio por defecto:", config.price_per_kg);
        }
        return res.json({
            id: config.id,
            price_per_kg: config.price_per_kg,
            updated_at: config.updated_at,
        });
    }
    catch (error) {
        console.error("🚀 ~ getGourmetConfig ~ error:", error);
        return res.status(500).json({ message: "No se pudo obtener la configuración gourmet" });
    }
});
exports.getGourmetConfig = getGourmetConfig;
const updateGourmetConfig = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { price_per_kg } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    if (typeof price_per_kg !== "number" && typeof price_per_kg !== "string") {
        return res.status(400).json({ message: "El precio por kg debe ser un número mayor a cero" });
    }
    const numericPrice = Number(price_per_kg);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        return res.status(400).json({ message: "El precio por kg debe ser un número mayor a cero" });
    }
    if (numericPrice > 100000000) {
        return res.status(400).json({ message: "El precio por kg es demasiado alto" });
    }
    try {
        const repository = db_1.AppDataSource.getRepository(GourmetConfig_1.GourmetConfig);
        let config = yield getFirstConfig();
        if (!config) {
            config = repository.create({ price_per_kg: DEFAULT_PRICE_PER_KG });
        }
        config.price_per_kg = Math.round(numericPrice);
        const savedConfig = yield repository.save(config);
        console.log("🚀 ~ updateGourmetConfig ~ precio por kg actualizado:", savedConfig.price_per_kg);
        return res.json({
            id: savedConfig.id,
            price_per_kg: savedConfig.price_per_kg,
            updated_at: savedConfig.updated_at,
        });
    }
    catch (error) {
        console.error("🚀 ~ updateGourmetConfig ~ error:", error);
        return res.status(500).json({ message: "No se pudo actualizar la configuración gourmet" });
    }
});
exports.updateGourmetConfig = updateGourmetConfig;
