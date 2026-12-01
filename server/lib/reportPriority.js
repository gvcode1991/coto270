export function hoyReportes(ahora = new Date()) {
    const partes = new Intl.DateTimeFormat("en", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(ahora);
    const campo = tipo => partes.find(p => p.type === tipo).value;
    return campo("year") + "-" + campo("month") + "-" + campo("day");
}

export function seleccionarReporteCercano(reportes, hoy = hoyReportes()) {
    const actual = instante(hoy);
    if (actual === null) throw new Error("La fecha de referencia no es válida.");
    let elegido = null, prioridadElegida;
    for (const reporte of reportes) {
        const inicio = instante(reporte.periodo?.inicio), fin = instante(reporte.periodo?.fin);
        if (inicio === null || fin === null || fin < inicio) continue;
        const guardado = reporte.createdAt instanceof Date ? reporte.createdAt.getTime() : Date.parse(reporte.createdAt);
        const prioridad = [Math.max(inicio - actual, actual - fin, 0), inicio > actual ? 1 : 0,
            Math.abs(fin - actual), -inicio, -(Number.isFinite(guardado) ? guardado : 0)];
        const diferencia = elegido ? prioridad.map((valor, i) => valor - prioridadElegida[i]).find(valor => valor !== 0) : -1;
        if (!elegido || diferencia < 0 || (!diferencia && String(reporte._id) > String(elegido._id))) {
            elegido = reporte; prioridadElegida = prioridad;
        }
    }
    return elegido;
}

function instante(fecha) {
    if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
    const valor = Date.parse(fecha + "T00:00:00Z");
    return Number.isFinite(valor) && new Date(valor).toISOString().slice(0, 10) === fecha ? valor : null;
}
