import { Router } from "express";
import { listar, listarProximos, importar, guardar } from "../controllers/expiryController.js";
import { requerirBaseDeDatos } from "../middleware/databaseRequired.js";
import { requerirUsuario, requerirPermiso } from "../middleware/auth.js";

export const expiryRoutes = Router();
expiryRoutes.use(requerirBaseDeDatos, requerirUsuario);
expiryRoutes.get("/", requerirPermiso("vencimientos:ver"), listar);
expiryRoutes.get("/upcoming", requerirPermiso("vencimientos:ver"), listarProximos);
expiryRoutes.post("/import", requerirPermiso("vencimientos:importar"), importar);
expiryRoutes.patch("/:id", requerirPermiso("vencimientos:gestionar"), guardar);
