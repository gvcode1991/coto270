import { ROLES } from "../../src/lib/roles.js";

export function planificarRoles(usuarios) {
    const ordenados = [...usuarios].sort((a, b) => {
        const fecha = p => Number.isFinite(Date.parse(p.createdAt)) ? Date.parse(p.createdAt) : 0;
        return fecha(a) - fecha(b) || String(a._id).localeCompare(String(b._id));
    });
    const admins = ordenados.filter(u => u.rol === "admin");
    const principal = admins.find(u => u.activo !== false && u.estado === "aprobado") || admins[0]
        || ordenados.find(u => u.activo !== false && u.estado === "aprobado") || ordenados[0];
    return ordenados.map(u => {
        const rol = u === principal ? "admin" : u.rol === "admin" || u.rol === "gerente" ? "jefe" : u.rol === "operador" || !ROLES.includes(u.rol) ? "personal_linea" : u.rol;
        return { id: u._id, rol, anterior: u.rol, cambiar: rol !== u.rol, administradorUnico: rol === "admin" ? "principal" : undefined };
    });
}
