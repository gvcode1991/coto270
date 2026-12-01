import { tienePermiso } from "./roles.js";

export function esAdmin(usuario) {
    return Boolean(usuario && usuario.rol === "admin");
}

export function puedeVerUsuarios(usuario) {
    return tienePermiso(usuario, "usuarios:ver");
}

export function puedeGestionarBalances(usuario) {
    return tienePermiso(usuario, "balances:gestionar");
}

export function puedeGuardarReportes(usuario) {
    return tienePermiso(usuario, "reportes:cargar");
}

export function puedeVerReportes(usuario) {
    return tienePermiso(usuario, "reportes:ver");
}

export function puedeAnalizar(usuario) {
    return tienePermiso(usuario, "analisis:ver");
}

export function puedeVerVencimientos(usuario) { return tienePermiso(usuario, "vencimientos:ver"); }
export function puedeGestionarVencimientos(usuario) { return tienePermiso(usuario, "vencimientos:gestionar"); }
export function puedeVerHistorial(usuario) { return tienePermiso(usuario, "historial:ver"); }
export function soloUltimoReporte(usuario) { return usuario?.rol === "personal_linea"; }
export function puedeVerGraficos(usuario) { return tienePermiso(usuario, "graficos:ver"); }
export function puedeGestionarInventario(usuario) { return tienePermiso(usuario, "productos:editar"); }
export function puedeGestionarNegocio(usuario) { return tienePermiso(usuario, "negocio:gestionar"); }
export function puedeImportarVencimientos(usuario) { return tienePermiso(usuario, "vencimientos:importar"); }

export function etiquetaRol(rol) {
    const etiquetas = {
        admin: "Administrador",
        referente: "Referente",
        personal_linea: "Personal de línea",
        postulante: "Postulante",
        jefe: "Jefe"
    };
    return etiquetas[rol] || "Sin rol válido";
}
