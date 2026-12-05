import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { AppDataSource } from "../db";

export interface AuthenticatedUser {
  id: number;
  username: string;
  id_level: number;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export const authenticate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Token de autenticación requerido" });
  }

  try {
    const token = authorization.slice(7);
    const secretKey = process.env.SECRET_KEY;
    if (!secretKey) throw new Error("SECRET_KEY debe estar configurada");

    const payload = jwt.verify(token, secretKey) as { id: number };
    const users = await AppDataSource.query(
      "SELECT id, username, id_level FROM users WHERE id = ? AND status_active = 1 LIMIT 1",
      [payload.id]
    );

    if (!users[0]) return res.status(401).json({ message: "Sesión inválida" });

    req.user = users[0];
    return next();
  } catch (error) {
    return res.status(401).json({ message: "Sesión inválida o expirada" });
  }
};

export const requireAdmin = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (Number(req.user?.id_level) !== 1) {
    return res.status(403).json({ message: "Solo los administradores pueden realizar esta acción" });
  }
  return next();
};
