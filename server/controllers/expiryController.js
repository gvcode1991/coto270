import { importarListaVencimientos, listarVencimientos, guardarVencimiento, listarProximosVencimientos } from "../services/expiryService.js";

export async function listarProximos(req, res, next) {
    try { res.json(await listarProximosVencimientos(req.query)); } catch (error) { next(error); }
}

export async function listar(req, res, next) {
    try { res.json(await listarVencimientos(req.query)); } catch (error) { next(error); }
}
export async function importar(req, res, next) {
    try {
        const resultado = await importarListaVencimientos(req.body?.productos);
        res.json({ resultado, mensaje: `${resultado.creados} productos agregados; ${resultado.conservados} existentes conservados sin modificar sus fechas.` });
    } catch (error) { next(error); }
}
export async function guardar(req, res, next) {
    try { res.json({ producto: await guardarVencimiento(req.params.id, req.body, req.usuario), mensaje: "Fecha de vencimiento guardada." }); }
    catch (error) { next(error); }
}
