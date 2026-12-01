import mongoose from "mongoose";
import { Report } from "../models/Report.js";

const DIA = 86400000;

export async function obtenerVentasSemanales(reporteId, baseId) {
    validarId(reporteId);
    if (baseId) validarId(baseId);
    if (baseId && reporteId.toLowerCase() === baseId.toLowerCase()) throw error("Elegí dos reportes distintos.", 400);
    const reporte = await Report.findById(reporteId).lean();
    if (!reporte) throw error("El reporte seleccionado ya no existe.", 404);
    let base = null;
    if (baseId) {
        base = await Report.findById(baseId).lean();
        if (!base) throw error("El reporte base ya no existe.", 404);
    }
    return ventasSemanales(reporte, base);
}

export function ventasSemanales(reporte, base = null) {
    const actual = leerFuente(reporte), anterior = base ? leerFuente(base) : null;
    const advertencias = [...actual.advertencias, ...(anterior?.advertencias || [])];
    if (anterior && anterior.fin >= actual.inicio) throw error("La semana base debe ser anterior y no superponerse con la seleccionada.", 422);
    if (anterior && anterior.duracion !== actual.duracion) advertencias.push("Los períodos tienen distinta duración. Se comparan los importes registrados, sin prorratearlos.");
    return {
        reporte: actual.meta, base: anterior?.meta || null,
        total: actual.total, totalBase: anterior?.total ?? null,
        departamentos: [...new Set([...actual.departamentos.keys(), ...(anterior?.departamentos.keys() || [])])].map(clave => ({
            clave, nombre: actual.departamentos.get(clave)?.nombre || anterior.departamentos.get(clave).nombre,
            codigo: actual.departamentos.get(clave)?.codigo ?? anterior?.departamentos.get(clave)?.codigo ?? "",
            venta: actual.departamentos.get(clave)?.venta ?? null,
            ventaBase: anterior ? anterior.departamentos.get(clave)?.venta ?? null : null
        })).sort((a, b) => (b.venta ?? -Infinity) - (a.venta ?? -Infinity)),
        advertencias: [...new Set(advertencias)]
    };
}

export async function obtenerVentasMensuales(mes, seleccion) {
    const rango = rangoMes(mes);
    const ids = seleccion === undefined ? undefined : seleccion === "" ? [] : typeof seleccion === "string" ? seleccion.split(",") : null;
    if (ids === null || (ids && ids.length > 100)) throw error("La selección de reportes no es válida (máximo 100).", 400);
    ids?.forEach(validarId);
    const reportes = await Report.find({
        "periodo.inicio": { $lte: rango.fin }, "periodo.fin": { $gte: rango.inicio }
    }).select("nombreArchivo periodo productos createdAt").sort({ createdAt: -1, _id: -1 }).lean();
    return ventasMensuales(reportes, mes, ids?.map(id => id.toLowerCase()));
}

export function ventasMensuales(reportes, mes, ids) {
    const rango = rangoMes(mes), fuentes = new Map(), disponibles = [];
    for (const reporte of reportes) {
        const id = String(reporte._id);
        const opcion = { id, nombreArchivo: reporte.nombreArchivo, periodo: reporte.periodo, valido: true, motivo: "" };
        try {
            const fuente = leerFuente(reporte);
            if (fuente.inicio > rango.fin || fuente.fin < rango.inicio) continue;
            if (!fuente.completo) throw error("No tiene detalle diario completo y conciliable con la venta semanal.", 422);
            fuentes.set(id, fuente);
        } catch (fallo) {
            if (fallo.status !== 422) throw fallo;
            opcion.valido = false; opcion.motivo = fallo.message;
        }
        disponibles.push(opcion);
    }
    const seleccionados = [...new Set(ids === undefined ? [...fuentes.keys()] : ids)];
    for (const id of seleccionados) {
        if (!fuentes.has(id)) throw error("Un reporte seleccionado no pertenece al mes o no tiene datos diarios válidos. Revisá la selección.", 422);
    }
    const registros = new Map(), conflictos = [], advertencias = new Set();
    if (disponibles.some(r => !r.valido)) advertencias.add("Se excluyeron reportes sin detalle diario válido o con totales inconsistentes. Podés consultar el motivo en cada archivo.");
    for (const id of seleccionados) {
        const fuente = fuentes.get(id);
        fuente.advertencias.forEach(texto => advertencias.add(texto));
        for (const [fecha, departamentos] of fuente.diario) {
            if (fecha < rango.inicio || fecha > rango.fin) continue;
            if (!registros.has(fecha)) registros.set(fecha, new Map());
            for (const [clave, dato] of departamentos) {
                const previos = registros.get(fecha).get(clave) || [];
                previos.push({ ...dato, reporte: id });
                registros.get(fecha).set(clave, previos);
            }
        }
    }
    for (const [fecha, departamentos] of registros) {
        for (const [clave, datos] of departamentos) {
            if (datos.length > 1) conflictos.push({ fecha, clave, departamento: datos[0].nombre, reportes: datos.map(d => d.reporte) });
        }
    }
    const respuesta = { mes, reportes: disponibles, seleccionados, conflictos, advertencias: [...advertencias] };
    if (conflictos.length) return { ...respuesta, estado: "conflicto", total: null, dias: [], semanas: [], departamentos: [], diasConDatos: 0, diasDelMes: rango.dias };
    const dias = [], semanas = new Map(), totalesDepto = new Map();
    let total = 0;
    const coberturas = new Set();
    for (let instante = fechaNumero(rango.inicio); instante <= fechaNumero(rango.fin); instante += DIA) {
        const fecha = fechaTexto(instante);
        const datos = registros.get(fecha);
        const departamentos = datos ? [...datos.values()].map(items => sinReporte(items[0])) : [];
        const venta = datos ? sumar(departamentos.map(d => d.venta)) : null;
        dias.push({ fecha, venta, departamentos });
        const lunes = instante - ((new Date(instante).getUTCDay() + 6) % 7) * DIA;
        const clave = fechaTexto(lunes);
        if (!semanas.has(clave)) semanas.set(clave, { inicio: clave, fin: fechaTexto(lunes + 6 * DIA), desde: fecha, hasta: fecha, venta: null, diasConDatos: 0, departamentos: new Map() });
        const semana = semanas.get(clave); semana.hasta = fecha;
        if (venta !== null) {
            total = sumar([total, venta]); semana.venta = sumar([semana.venta ?? 0, venta]); semana.diasConDatos++;
            coberturas.add(JSON.stringify([...datos.keys()].sort()));
            for (const departamento of departamentos) {
                agregarDepartamento(totalesDepto, departamento);
                agregarDepartamento(semana.departamentos, departamento);
            }
        }
    }
    const diasConDatos = dias.filter(d => d.venta !== null).length;
    if (diasConDatos < rango.dias) advertencias.add("El mes tiene días sin información. El total incluye solo ventas registradas; no se completan días ausentes con cero.");
    if (coberturas.size > 1) advertencias.add("La cobertura de departamentos cambia entre días. Un departamento ausente no equivale a venta cero.");
    return {
        ...respuesta, estado: diasConDatos ? "ok" : "sin-datos", total: diasConDatos ? total : null, dias, diasConDatos, diasDelMes: rango.dias,
        semanas: [...semanas.values()].map(s => ({ ...s, departamentos: [...s.departamentos.values()] })),
        departamentos: [...totalesDepto.values()], advertencias: [...advertencias]
    };
}

function leerFuente(reporte) {
    const inicio = reporte?.periodo?.inicio, fin = reporte?.periodo?.fin;
    const a = fechaNumero(inicio), b = fechaNumero(fin);
    if (a === null || b === null || b < a) throw error("El reporte no tiene un período válido.", 422);
    if (!Array.isArray(reporte.productos) || !reporte.productos.length) throw error("El reporte no tiene productos.", 422);
    const duracion = Math.round((b - a) / DIA) + 1, departamentos = new Map(), diario = new Map(), advertencias = new Set();
    let total = 0, completo = true;
    for (const producto of reporte.productos) {
        const venta = dinero(producto.VentaTotal);
        const codigo = String(producto.DTO ?? "").trim();
        const nombre = String(producto.Departamento || "Sin departamento").trim();
        const clave = codigo ? "codigo:" + (/^\d+$/.test(codigo) ? codigo.replace(/^0+(?=\d)/, "") : codigo.toUpperCase())
            : "nombre:" + nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").toLowerCase();
        if (!codigo) advertencias.add("Algunos departamentos se identifican por nombre porque no tienen código.");
        agregarDepartamento(departamentos, { clave, codigo, nombre, venta });
        total = sumar([total, venta]);
        const ventas = producto.VentasPorFecha instanceof Map ? [...producto.VentasPorFecha.entries()] : Object.entries(producto.VentasPorFecha || {});
        if (ventas.length !== duracion) completo = false;
        let ventaDiaria = 0;
        for (const [fecha, dato] of ventas) {
            const instante = fechaNumero(fecha);
            if (instante === null || instante < a || instante > b || dato?.fecha !== fecha) throw error("El reporte tiene fechas diarias inconsistentes.", 422);
            const importe = dinero(dato.VentaTotal); ventaDiaria = sumar([ventaDiaria, importe]);
            if (!diario.has(fecha)) diario.set(fecha, new Map());
            agregarDepartamento(diario.get(fecha), { clave, codigo, nombre, venta: importe });
        }
        if (ventas.length === duracion && Math.abs(ventaDiaria - venta) > 0.010001) throw error("La venta semanal no coincide con su detalle diario. El reporte guardado necesita revisión antes de utilizarlo.", 422);
    }
    if (!completo) advertencias.add("El reporte no tiene detalle diario completo. Su total semanal no se usa para calcular el mes.");
    if (duracion !== 7) advertencias.add("El reporte abarca " + duracion + " días; no se extrapolan importes para completar una semana.");
    return { inicio, fin, duracion, total, departamentos, diario, completo, advertencias: [...advertencias],
        meta: { id: String(reporte._id), nombreArchivo: reporte.nombreArchivo, periodo: { inicio, fin } } };
}

function rangoMes(mes) {
    if (typeof mes !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw error("Elegí un mes válido (AAAA-MM).", 400);
    const inicio = mes + "-01", instante = fechaNumero(inicio);
    if (instante === null) throw error("El mes no es válido.", 400);
    const siguiente = new Date(instante); siguiente.setUTCMonth(siguiente.getUTCMonth() + 1);
    return { inicio, fin: fechaTexto(siguiente.getTime() - DIA), dias: Math.round((siguiente.getTime() - instante) / DIA) };
}
function fechaNumero(fecha) {
    if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
    const valor = Date.parse(fecha + "T00:00:00Z");
    return Number.isFinite(valor) && fechaTexto(valor) === fecha ? valor : null;
}
function fechaTexto(instante) { return new Date(instante).toISOString().slice(0, 10); }
function validarId(id) { if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) throw error("Identificador de reporte inválido.", 400); }
function dinero(valor) { if (typeof valor !== "number" || !Number.isFinite(valor)) throw error("El reporte contiene una venta inválida; no se reemplaza por cero.", 422); return valor; }
function sumar(valores) { const total = valores.reduce((a, b) => a + b, 0); if (!Number.isFinite(total)) throw error("La suma excede el rango numérico permitido.", 422); return total; }
function agregarDepartamento(mapa, dato) {
    if (!mapa.has(dato.clave)) mapa.set(dato.clave, { ...dato, venta: 0 });
    const registro = mapa.get(dato.clave); registro.venta = sumar([registro.venta, dato.venta]);
}
function sinReporte({ reporte, ...dato }) { return dato; }
function error(mensaje, status) { return Object.assign(new Error(mensaje), { status }); }
