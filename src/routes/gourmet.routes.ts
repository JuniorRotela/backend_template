import { Router } from "express";
import {
  createGourmetClient,
  deleteGourmetClient,
  getGourmetClients,
  getGourmetConfig,
  updateGourmetClient,
  updateGourmetConfig,
} from "../controllers/gourmet.controllers";
import { authenticate, requireAdmin } from "../middleware/authenticate";

const router = Router();

// Todas las rutas de gourmet requieren un Bearer JWT válido.
// Las mutaciones (crear/editar/eliminar clientes y cambiar el precio por kg)
// quedan reservadas a administradores (id_level = 1).
router.get("/gourmet/clients", authenticate, getGourmetClients);
router.post("/gourmet/clients", authenticate, requireAdmin, createGourmetClient);
router.put("/gourmet/clients/:id", authenticate, requireAdmin, updateGourmetClient);
router.delete("/gourmet/clients/:id", authenticate, requireAdmin, deleteGourmetClient);

// Configuración gourmet (precio por kg)
router.get("/gourmet/config", authenticate, getGourmetConfig);
router.put("/gourmet/config", authenticate, requireAdmin, updateGourmetConfig);

export default router;
