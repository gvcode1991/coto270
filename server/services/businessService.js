import { Business } from "../models/Business.js";
import { NEGOCIO_PREDETERMINADO, validarNegocio } from "../../src/lib/business.js";
import { tienePermiso } from "../config/permissions.js";

export async function obtenerNegocio() {
    const negocio = await Business.findById("principal").lean();
    return negocio ? { nombre: negocio.nombre, rubro: negocio.rubro, configurado: true } : { ...NEGOCIO_PREDETERMINADO };
}

export async function guardarNegocio(datos, usuario) {
    if (!tienePermiso(usuario, "negocio:gestionar")) {
        const error = new Error("No tiene permisos para editar el negocio.");
        error.status = 403;
        throw error;
    }
    const negocio = validarNegocio(datos);
    const guardado = await Business.findOneAndUpdate(
        { _id: "principal" }, { $set: negocio },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return { nombre: guardado.nombre, rubro: guardado.rubro, configurado: true };
}
