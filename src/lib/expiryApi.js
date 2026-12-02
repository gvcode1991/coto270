const API_BASE = typeof window !== "undefined" && window.PULSO_API_URL ? window.PULSO_API_URL : "/api";
export function listarProximosVencimientos(pagina = 1) {
    return solicitar("/upcoming?" + new URLSearchParams({ pagina }));
}
export function listarVencimientos({ pagina, busqueda, estado }) {
    return solicitar("?" + new URLSearchParams({ pagina, busqueda, estado }));
}
export function importarVencimientos(productos) { return solicitar("/import", { method: "POST", body: JSON.stringify({ productos }) }); }
export function guardarVencimiento(id, fechaVencimiento, revision) {
    return solicitar("/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ fechaVencimiento, revision }) });
}
async function solicitar(ruta, opciones = {}) {
    const respuesta = await fetch(API_BASE + "/expiries" + ruta, { ...opciones, credentials: "include", headers: { Accept: "application/json", "Content-Type": "application/json" } });
    const datos = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(datos.mensaje || "No se pudo completar el control de vencimientos.");
    return datos;
}
