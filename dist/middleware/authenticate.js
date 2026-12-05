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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAdmin = exports.authenticate = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const db_1 = require("../db");
const authenticate = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    const authorization = req.headers.authorization;
    if (!(authorization === null || authorization === void 0 ? void 0 : authorization.startsWith("Bearer "))) {
        return res.status(401).json({ message: "Token de autenticación requerido" });
    }
    try {
        const token = authorization.slice(7);
        const secretKey = process.env.SECRET_KEY;
        if (!secretKey)
            throw new Error("SECRET_KEY debe estar configurada");
        const payload = jsonwebtoken_1.default.verify(token, secretKey);
        const users = yield db_1.AppDataSource.query("SELECT id, username, id_level FROM users WHERE id = ? AND status_active = 1 LIMIT 1", [payload.id]);
        if (!users[0])
            return res.status(401).json({ message: "Sesión inválida" });
        req.user = users[0];
        return next();
    }
    catch (error) {
        return res.status(401).json({ message: "Sesión inválida o expirada" });
    }
});
exports.authenticate = authenticate;
const requireAdmin = (req, res, next) => {
    var _a;
    if (Number((_a = req.user) === null || _a === void 0 ? void 0 : _a.id_level) !== 1) {
        return res.status(403).json({ message: "Solo los administradores pueden realizar esta acción" });
    }
    return next();
};
exports.requireAdmin = requireAdmin;
