import { isObjectIdOrHexString } from "mongoose";
import { ExpiryProduct } from "../models/ExpiryProduct.js";
import { paginar } from "../lib/pagination.js";
import { normalizarProductosVencimientos, validarFechaVencimiento, hoyVencimientos, limiteProximo, ESTADOS_VENCIMIENTO } from "../../src/lib/expiry.js";

export async function importarListaVencimientos(productos) {
    const lista = validar(() => normalizarProductosVencimientos(productos));
    await ExpiryProduct.init();
    const resultado = await ExpiryProduct.bulkWrite(lista.map(producto => ({ updateOne: {
        filter: { DTO: "25", PLU: producto.PLU },
        update: { $setOnInsert: { ...producto, fechaVencimiento: "", revision: 0, createdAt: new Date(), updatedAt: new Date() } },
        upsert: true, timestamps: false
    } })), { ordered: false });
    return { creados: resultado.upsertedCount || 0, conservados: lista.length - (resultado.upsertedCount || 0), unicos: lista.length };
}

export async function listarVencimientos(parametros = {}) {
    const hoy = hoyVencimientos(), filtro = { DTO: "25" };
    if (parametros.busqueda != null && parametros.busqueda !== "") {
        if (typeof parametros.busqueda !== "string" || parametros.busqueda.length > 120) throw fallo("La búsqueda no es válida.", 400);
        const texto = parametros.busqueda.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filtro.$or = [{ PLU: { $regex: texto, $options: "i" } }, { Producto: { $regex: texto, $options: "i" } }];
    }
    const estado = parametros.estado;
    if (estado && !ESTADOS_VENCIMIENTO.includes(estado)) throw fallo("El estado no es válido.", 400);
    if (estado === "sin-fecha") filtro.fechaVencimiento = "";
    if (estado === "vencido") filtro.fechaVencimiento = { $ne: "", $lt: hoy };
    if (estado === "hoy") filtro.fechaVencimiento = hoy;
    if (estado === "proximo") filtro.fechaVencimiento = { $gt: hoy, $lte: limiteProximo(hoy) };
    if (estado === "vigente") filtro.fechaVencimiento = { $gt: limiteProximo(hoy) };
    const { registros, paginacion } = await paginar(ExpiryProduct, filtro, { ...parametros, limite: 10 }, { orden: { fechaVencimiento: 1, Producto: 1, _id: 1 } });
    return { productos: registros, paginacion, hoy };
}

export async function guardarVencimiento(id, datos, usuario) {
    if (!isObjectIdOrHexString(id)) throw fallo("El producto no es válido.", 400);
    const fecha = validar(() => validarFechaVencimiento(datos?.fechaVencimiento));
    if (!Number.isSafeInteger(datos.revision) || datos.revision < 0) throw fallo("Actualizá la lista antes de guardar.", 400);
    const producto = await ExpiryProduct.findOneAndUpdate({ _id: id, DTO: "25", revision: datos.revision }, {
        $set: { fechaVencimiento: fecha, actualizadoPor: usuario.id }, $inc: { revision: 1 }
    }, { new: true, runValidators: true, upsert: false });
    if (!producto) throw fallo("El producto cambió o ya no existe. Recargá la lista antes de volver a editar.", 409);
    return producto;
}

export async function listarProximosVencimientos(parametros = {}) {
    const hoy = hoyVencimientos(), hasta = limiteProximo(hoy, 14);
    const { registros, paginacion } = await paginar(ExpiryProduct,
        { DTO: "25", fechaVencimiento: { $gte: hoy, $lte: hasta } },
        { pagina: parametros.pagina, limite: 10 },
        { orden: { fechaVencimiento: 1, Producto: 1, _id: 1 }, seleccion: "PLU Producto DTO fechaVencimiento" });
    return { productos: registros, paginacion, hoy, hasta };
}

function validar(accion) { try { return accion(); } catch (error) { throw fallo(error.message, 400); } }
function fallo(mensaje, status) { return Object.assign(new Error(mensaje), { status }); }
