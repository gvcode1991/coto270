import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLES, tienePermiso } from "../server/config/permissions.js";
import { puedeGestionarInventario, puedeAnalizar, puedeGestionarBalances, puedeGuardarReportes, puedeVerReportes, puedeVerUsuarios, puedeVerHistorial, puedeVerGraficos, soloUltimoReporte } from "../src/lib/permissions.js";

test("la interfaz y el servidor usan la misma matriz de permisos", () => {
    for (const rol of [...ROLES, "desconocido"]) {
        const usuario = { rol };
        for (const [permiso, comprobar] of [
            ["analisis:ver", puedeAnalizar], ["balances:gestionar", puedeGestionarBalances],
            ["reportes:cargar", puedeGuardarReportes], ["reportes:ver", puedeVerReportes],
            ["usuarios:ver", puedeVerUsuarios], ["productos:editar", puedeGestionarInventario],
            ["historial:ver", puedeVerHistorial], ["graficos:ver", puedeVerGraficos]
        ]) assert.equal(comprobar(usuario), tienePermiso(usuario, permiso), `${rol}: ${permiso}`);
    }
});

test("linea tiene solo el ultimo historial; referente reportes; postulante inventario y balances; jefe sin usuarios", () => {
    assert.equal(tienePermiso({ rol: "referente" }, "productos:editar"), false);
    assert.equal(puedeAnalizar({ rol: "personal_linea" }), true);
    assert.equal(puedeAnalizar(null), false);
    assert.equal(puedeGestionarBalances({ rol: "referente" }), false);
    assert.equal(puedeVerReportes({ rol: "referente" }), true);
    assert.equal(puedeGestionarBalances({ rol: "postulante" }), true);
    assert.equal(puedeGestionarInventario({ rol: "postulante" }), true);
    assert.equal(puedeVerUsuarios({ rol: "jefe" }), false);
    assert.equal(puedeVerGraficos({ rol: "personal_linea" }), false);
    assert.equal(puedeGuardarReportes({ rol: "personal_linea" }), false);
    for (const rol of ROLES) assert.equal(soloUltimoReporte({ rol }), rol === "personal_linea");
});
