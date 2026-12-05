"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const gourmet_controllers_1 = require("../controllers/gourmet.controllers");
const authenticate_1 = require("../middleware/authenticate");
const router = (0, express_1.Router)();
// Todas las rutas de gourmet requieren un Bearer JWT válido.
// Las mutaciones (crear/editar/eliminar clientes y cambiar el precio por kg)
// quedan reservadas a administradores (id_level = 1).
router.get("/gourmet/clients", authenticate_1.authenticate, gourmet_controllers_1.getGourmetClients);
router.post("/gourmet/clients", authenticate_1.authenticate, authenticate_1.requireAdmin, gourmet_controllers_1.createGourmetClient);
router.put("/gourmet/clients/:id", authenticate_1.authenticate, authenticate_1.requireAdmin, gourmet_controllers_1.updateGourmetClient);
router.delete("/gourmet/clients/:id", authenticate_1.authenticate, authenticate_1.requireAdmin, gourmet_controllers_1.deleteGourmetClient);
// Configuración gourmet (precio por kg)
router.get("/gourmet/config", authenticate_1.authenticate, gourmet_controllers_1.getGourmetConfig);
router.put("/gourmet/config", authenticate_1.authenticate, authenticate_1.requireAdmin, gourmet_controllers_1.updateGourmetConfig);
exports.default = router;
