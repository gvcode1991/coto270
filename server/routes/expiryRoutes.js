import { Router } from "express";
import { listar, importar, guardar } from "../controllers/expiryController.js";
import { requerirBaseDeDatos } from "../middleware/databaseRequired.js";
import { requerirUsuario, requerirAdmin, requerirPermiso } from "../middleware/auth.js";

export const expiryRoutes = Router();
expiryRoutes.use(requerirBaseDeDatos, requerirUsuario);
expiryRoutes.get("/", requerirPermiso("vencimientos:ver"), listar);
expiryRoutes.post("/import", requerirAdmin, importar);
expiryRoutes.patch("/:id", requerirPermiso("vencimientos:gestionar"), guardar);
