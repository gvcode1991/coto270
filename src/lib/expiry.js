export const DEPARTAMENTO_VENCIMIENTOS = "25";
export const ESTADOS_VENCIMIENTO = ["sin-fecha", "vencido", "hoy", "proximo", "vigente"];

export function validarFechaVencimiento(fecha) {
    if (fecha === "") return fecha;
    if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error("Ingresá una fecha válida (AAAA-MM-DD).");
    const instante = Date.parse(fecha + "T00:00:00Z");
    if (!Number.isFinite(instante) || new Date(instante).toISOString().slice(0, 10) !== fecha) throw new Error("La fecha de vencimiento no existe.");
    return fecha;
}

export function hoyVencimientos(ahora = new Date()) {
    const partes = new Intl.DateTimeFormat("en", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(ahora);
    const campo = tipo => partes.find(p => p.type === tipo).value;
    return campo("year") + "-" + campo("month") + "-" + campo("day");
}

export function limiteProximo(hoy, dias = 7) {
    validarFechaVencimiento(hoy);
    if (!hoy || !Number.isSafeInteger(dias) || dias < 0 || dias > 365) throw new Error("El plazo no es válido.");
    return new Date(Date.parse(hoy + "T00:00:00Z") + dias * 86400000).toISOString().slice(0, 10);
}
export function diasParaVencer(fecha, hoy) {
    validarFechaVencimiento(fecha);
    validarFechaVencimiento(hoy);
    if (!fecha || !hoy) return null;
    return Math.round((Date.parse(fecha + "T00:00:00Z") - Date.parse(hoy + "T00:00:00Z")) / 86400000);
}
export function estadoVencimiento(fecha, hoy) {
    if (!fecha) return "Sin fecha";
    if (fecha < hoy) return "Vencido";
    if (fecha === hoy) return "Vence hoy";
    return fecha <= limiteProximo(hoy) ? "Próximo (7 días)" : "Vigente";
}

export function normalizarProductosVencimientos(productos) {
    if (!Array.isArray(productos) || !productos.length || productos.length > 5000) throw new Error("La lista debe contener entre 1 y 5000 productos.");
    const unicos = new Map();
    for (const fila of productos) {
        const PLU = typeof fila?.PLU === "number" && Number.isSafeInteger(fila.PLU) ? String(fila.PLU) : fila?.PLU;
        if (typeof PLU !== "string" || !/^\d{1,20}$/.test(PLU.trim())) throw new Error("Cada producto debe tener un PLU numérico válido.");
        if (typeof fila.Producto !== "string" || !fila.Producto.trim() || fila.Producto.trim().length > 500 || /[\x00-\x1f]/.test(fila.Producto)) throw new Error("Hay un producto sin descripción válida.");
        if (String(fila.DTO ?? "25").replace(/^0+/, "") !== "25") throw new Error("Solo se admiten productos del departamento 25.");
        const producto = { PLU: PLU.trim(), Producto: fila.Producto.trim(), DTO: DEPARTAMENTO_VENCIMIENTOS };
        if (unicos.has(producto.PLU) && unicos.get(producto.PLU).Producto !== producto.Producto) throw new Error("El PLU " + producto.PLU + " aparece con descripciones diferentes. Revisá la hoja.");
        unicos.set(producto.PLU, producto);
    }
    return [...unicos.values()];
}

export function leerListaVencimientos(filas) {
    if (!Array.isArray(filas)) throw new Error("La hoja no tiene una lista válida.");
    const normalizar = valor => String(valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    const encabezado = filas.findIndex(fila => fila.some(c => normalizar(c) === "plu") && fila.some(c => ["descripcion", "producto"].includes(normalizar(c))));
    if (encabezado < 0) throw new Error("La hoja necesita columnas PLU y Descripción o Producto.");
    const cabecera = filas[encabezado].map(normalizar), plu = cabecera.indexOf("plu");
    // En reportes de stock hay varias descripciones; la del producto sigue a PLU.
    const descripcion = ["descripcion", "producto"].includes(cabecera[plu + 1]) ? plu + 1 : cabecera.findIndex(c => ["descripcion", "producto"].includes(c));
    const dto = cabecera.findIndex(c => ["dto", "depto", "departamento"].includes(c));
    const productos = [];
    for (const fila of filas.slice(encabezado + 1)) {
        if (fila.every(c => c === "" || c == null)) continue;
        if (!fila[plu] && !fila[descripcion]) continue;
        productos.push({ PLU: fila[plu], Producto: fila[descripcion], DTO: dto < 0 ? "25" : fila[dto] });
    }
    return normalizarProductosVencimientos(productos);
}
