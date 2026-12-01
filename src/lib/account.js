export const CAMPOS_LABORALES = [
    { nombre: "empresa", label: "Empresa", maxLength: 120, autoComplete: "organization" },
    { nombre: "sucursal", label: "Sucursal", maxLength: 80, autoComplete: "off" },
    { nombre: "sector", label: "Sector", maxLength: 80, autoComplete: "off" },
    { nombre: "legajo", label: "Legajo", maxLength: 20, autoComplete: "off" }
];
export const REQUISITOS_PASSWORD = "Mínimo 8 caracteres, al menos una mayúscula y un número.";
export const PATRON_PASSWORD = "(?=.*[A-ZÁÉÍÓÚÜÑ])(?=.*[0-9]).{8,}";
const PASSWORD_VALIDO = new RegExp("^(?:" + PATRON_PASSWORD + ")$", "u");

export function validarPasswordCuenta(valor) {
    if (typeof valor !== "string" || !PASSWORD_VALIDO.test(valor)) throw new Error(REQUISITOS_PASSWORD);
    return valor;
}

export function normalizarDatosLaborales(datos, exigirTodos = true) {
    const resultado = {};
    for (const campo of CAMPOS_LABORALES) {
        if (!exigirTodos && !Object.prototype.hasOwnProperty.call(datos || {}, campo.nombre)) continue;
        const valor = datos?.[campo.nombre];
        if (typeof valor !== "string" || !valor.trim() || valor.trim().length > campo.maxLength || /[\x00-\x1f\x7f]/.test(valor)) throw new Error("El campo " + campo.label.toLowerCase() + " es obligatorio y debe ser válido.");
        resultado[campo.nombre] = valor.trim();
    }
    return resultado;
}

export function identidadDeCuenta(usuario, negocio) {
    const empresa = usuario?.empresa?.trim() || negocio.nombre;
    const detalle = [usuario?.sucursal ? "Sucursal " + usuario.sucursal : "", usuario?.sector || ""].filter(Boolean).join(" · ");
    return { nombre: empresa, detalle, descripcion: [empresa, detalle].filter(Boolean).join(" · ") };
}
