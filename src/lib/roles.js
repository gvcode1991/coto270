export const ROLES = ["personal_linea", "referente", "postulante", "jefe", "admin"];

const LINEA = ["historial:ver", "historial:ultimo", "analisis:ver", "vencimientos:ver", "vencimientos:gestionar"];
const REFERENTE = [...LINEA.filter(p => p !== "historial:ultimo"), "graficos:ver", "reportes:ver", "reportes:cargar"];
const POSTULANTE = [...REFERENTE, "balances:gestionar", "productos:editar"];

const PERMISOS_POR_ROL = {
    admin: ["*"],
    personal_linea: LINEA,
    referente: REFERENTE,
    postulante: POSTULANTE,
    jefe: [...POSTULANTE, "negocio:gestionar", "vencimientos:importar"]
};

export function permisosDelRol(rol) {
    return [...(PERMISOS_POR_ROL[rol] || [])];
}

export function tienePermiso(usuario, permiso) {
    const permisos = permisosDelRol(usuario?.rol);
    return permisos.includes("*") || permisos.includes(permiso);
}
