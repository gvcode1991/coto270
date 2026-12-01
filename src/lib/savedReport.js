export function prepararReporteGuardado(reporte) {
    if (!reporte?._id || !Array.isArray(reporte.productos) || !reporte.productos.length) {
        throw new Error("El reporte guardado no contiene productos para analizar.");
    }
    const productos = reporte.productos.map(producto => {
        if (!producto || !String(producto.PLU ?? "").trim() || typeof producto.Producto !== "string" || !producto.Producto.trim()) throw invalido();
        validarNumero(producto.UniKg); validarNumero(producto.VentaTotal);
        const diario = producto.VentasPorFecha || {};
        if (typeof diario !== "object" || Array.isArray(diario)) throw invalido();
        const VentasPorFecha = Object.fromEntries(Object.entries(diario).map(([fecha, venta]) => {
            const instante = Date.parse(fecha + "T00:00:00Z");
            if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !Number.isFinite(instante) || new Date(instante).toISOString().slice(0, 10) !== fecha || venta?.fecha !== fecha) throw invalido();
            validarNumero(venta.UniKg); validarNumero(venta.VentaTotal);
            return [fecha, { ...venta }];
        }));
        return { ...producto, VentasPorFecha };
    });
    return { productos, nombreArchivo: reporte.nombreArchivo || "Reporte guardado", id: String(reporte._id) };
}

function validarNumero(valor) { if (typeof valor !== "number" || !Number.isFinite(valor)) throw invalido(); }
function invalido() { return new Error("El reporte guardado contiene datos inválidos. No se cargó ni se modificó el histórico."); }
