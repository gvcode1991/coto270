import assert from "node:assert/strict";
import { test } from "node:test";
import { User } from "../server/models/User.js";
import { Report } from "../server/models/Report.js";
import { Session } from "../server/models/Session.js";
import { Activity } from "../server/models/Activity.js";
import { planificarRoles } from "../server/services/roleMigration.js";
import { registrarUsuario } from "../server/services/authService.js";
import { actualizarRolUsuario, actualizarEstadoUsuario, cambiarActividadUsuario } from "../server/services/adminService.js";
import { listarReportes, obtenerReporte } from "../server/services/reportService.js";
import { reportRoutes } from "../server/routes/reportRoutes.js";
import { ROLES, tienePermiso } from "../src/lib/roles.js";
import { migrarSeguridadUsuarios } from "../server/services/securityMigration.js";
import { seleccionarReporteCercano, hoyReportes } from "../server/lib/reportPriority.js";

const ID1 = "507f1f77bcf86cd799439011", ID2 = "507f1f77bcf86cd799439012";

test("matriz completa de los cinco roles, con administracion exclusiva del admin", () => {
    const comunes = ["historial:ver", "analisis:ver", "vencimientos:ver", "vencimientos:gestionar"];
    const referente = [...comunes, "reportes:ver", "reportes:cargar", "graficos:ver"];
    const postulante = [...referente, "balances:gestionar", "productos:editar"];
    const jefe = [...postulante, "negocio:gestionar", "vencimientos:importar"];
    const matriz = { personal_linea: comunes, referente, postulante, jefe, admin: [...jefe, "usuarios:ver"] };
    assert.deepEqual(ROLES, ["personal_linea", "referente", "postulante", "jefe", "admin"]);
    for (const rol of ROLES) for (const permiso of matriz.admin) assert.equal(tienePermiso({ rol }, permiso), matriz[rol].includes(permiso), rol + ": " + permiso);
    for (const rol of ["gerente", "operador", "desconocido"]) for (const permiso of matriz.admin) assert.equal(tienePermiso({ rol }, permiso), false);
});

test("migracion determinista conserva un admin activo, convierte roles sin mutar cuentas y es idempotente", () => {
    const usuarios = [
        { _id: "1", rol: "admin", activo: false, createdAt: "2020-01-01" },
        { _id: "2", rol: "admin", activo: true, estado: "aprobado", createdAt: "2021-01-01" },
        { _id: "3", rol: "operador" }, { _id: "4", rol: "gerente" }, { _id: "5", rol: "referente" }
    ];
    const copia = structuredClone(usuarios), plan = planificarRoles(usuarios), rol = id => plan.find(c => c.id === id).rol;
    assert.equal(rol("1"), "jefe"); assert.equal(rol("2"), "admin"); assert.equal(rol("3"), "personal_linea"); assert.equal(rol("4"), "jefe");
    assert.equal(plan.filter(c => c.rol === "admin").length, 1);
    assert.deepEqual(usuarios, copia);
    assert.equal(planificarRoles(usuarios.map(u => ({ ...u, rol: rol(u._id) }))).some(c => c.cambiar), false);
    assert.deepEqual(planificarRoles([]), []);
});

test("modelo genera clave unica para admin y valida los roles nuevos", async () => {
    const datos = { nombre: "Persona", apellido: "Prueba", email: "p@example.test", passwordHash: "hash" };
    const admin = new User({ ...datos, rol: "admin" }); await admin.validate();
    assert.equal(admin.administradorUnico, "principal");
    const linea = new User(datos); await linea.validate();
    assert.equal(linea.rol, "personal_linea"); assert.equal(linea.administradorUnico, undefined);
    assert.ok(User.schema.indexes().some(([campos, opciones]) => campos.administradorUnico === 1 && opciones.unique && opciones.sparse));
});

test("dos registros iniciales simultaneos dejan un admin y un personal de linea pendiente", async t => {
    const creados = [];
    t.mock.method(User, "init", async () => {}); t.mock.method(User, "exists", async () => null); t.mock.method(User, "countDocuments", async () => 0);
    t.mock.method(User, "create", async datos => {
        if (datos.rol === "admin" && creados.some(u => u.rol === "admin")) throw Object.assign(new Error("administrador_unico"), { code: 11000, keyPattern: { administradorUnico: 1 } });
        const u = { ...datos, _id: creados.length ? ID2 : ID1, activo: true }; creados.push(u); return u;
    });
    t.mock.method(Activity, "create", async () => ({}));
    const sesiones = t.mock.method(Session, "create", async datos => datos);
    const entrada = { nombre: "Persona", apellido: "Prueba", password: "ClavePrueba123!", empresa: "Empresa prueba", sucursal: "Centro", sector: "Ventas", legajo: "001" };
    const resultados = await Promise.all([registrarUsuario({ ...entrada, email: "a@example.test" }), registrarUsuario({ ...entrada, email: "b@example.test" })]);
    assert.equal(creados.filter(u => u.rol === "admin").length, 1); assert.equal(creados.find(u => u.rol !== "admin").estado, "pendiente");
    assert.equal(resultados.filter(r => r.sesion).length, 1); assert.equal(sesiones.mock.callCount(), 1);
});

test("no se permite otro admin ni rechazar, desactivar o degradar al administrador", async t => {
    let objetivo = { _id: ID1, rol: "admin", save() { assert.fail("No debe guardar"); } };
    t.mock.method(User, "findById", async () => objetivo);
    const administrador = { id: ID1, rol: "admin" };
    await assert.rejects(actualizarRolUsuario({ usuarioId: ID1, rol: "jefe", administrador }), { status: 403 });
    await assert.rejects(actualizarEstadoUsuario({ usuarioId: ID1, estado: "rechazado", administrador }), { status: 403 });
    await assert.rejects(cambiarActividadUsuario({ usuarioId: ID1, activo: false, administrador }), { status: 403 });
    objetivo = { ...objetivo, _id: ID2, rol: "jefe" };
    await assert.rejects(actualizarRolUsuario({ usuarioId: ID2, rol: "admin", administrador }), { status: 409 });
    await assert.rejects(actualizarRolUsuario({ usuarioId: ID2, rol: "referente", administrador: { id: ID1, rol: "jefe" } }), { status: 403 });
});

test("linea solo obtiene el periodo cercano a hoy: no otro por id ni mediante filtros manipulados", async t => {
    const linea = { rol: "personal_linea" };
    const detalle = t.mock.method(Report, "findById", id => ({ select: async () => ({ _id: id }) }));
    t.mock.method(Report, "countDocuments", async filtro => { assert.equal(filtro._id, ID2); return 0; });
    t.mock.method(Report, "find", () => {
        const q = { sort() { return q; }, select() { return q; }, skip() { return q; }, limit() { return q; },
            lean: async () => [
                { _id: ID1, periodo: { inicio: "2000-01-01", fin: "2000-01-07" }, createdAt: "2099-01-01" },
                { _id: ID2, periodo: { inicio: hoyReportes(), fin: hoyReportes() }, createdAt: "2000-01-01" }
            ], then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); } }; return q;
    });
    await assert.rejects(obtenerReporte(ID1, linea), { status: 403 }); assert.equal(detalle.mock.callCount(), 0);
    assert.equal((await obtenerReporte(ID2, linea))._id, ID2);
    await listarReportes({ pagina: 99, busqueda: "viejo", desde: "2020-01-01", hasta: "2020-12-31" }, linea);
    for (const rol of ["referente", "postulante", "jefe", "admin"]) assert.equal((await obtenerReporte(ID1, { rol }))._id, ID1);
});

test("prioridad por periodo no por subida: contiene hoy primero y semana cerrada antes que un futuro equidistante", () => {
    const reporte = (id, inicio, fin, createdAt = "2026-12-01") => ({ _id: id, periodo: { inicio, fin }, createdAt });
    const antiguo = reporte("antiguo", "2020-01-01", "2020-01-07", "2099-01-01");
    const actual = reporte("actual", "2026-11-30", "2026-12-06", "2026-11-01");
    const copia = structuredClone(actual);
    assert.equal(seleccionarReporteCercano([antiguo, actual], "2026-12-01")._id, "actual");
    const pasado = reporte("pasado", "2026-11-23", "2026-11-29");
    const futuro = reporte("futuro", "2026-12-03", "2026-12-09");
    assert.equal(seleccionarReporteCercano([futuro, pasado], "2026-12-01")._id, "pasado");
    assert.equal(seleccionarReporteCercano([antiguo, futuro], "2026-12-01")._id, "futuro");
    const mensual = reporte("mes", "2026-12-01", "2026-12-31");
    assert.equal(seleccionarReporteCercano([mensual, actual], "2026-12-01")._id, "actual");
    assert.deepEqual(actual, copia);
});

test("prioridad ignora fechas invalidas o ausentes y usa guardado solo como ultimo desempate", () => {
    const a = { _id: ID1, periodo: { inicio: "2026-12-01", fin: "2026-12-07" }, createdAt: "2026-12-08" };
    const b = { ...a, _id: ID2, createdAt: "2026-12-09" };
    const invalidos = [{ _id: "sin-fecha" }, { periodo: { inicio: "2026-02-30", fin: "2026-03-01" } }, { periodo: { inicio: "2026-12-07", fin: "2026-12-01" } }];
    assert.equal(seleccionarReporteCercano(invalidos, "2026-12-01"), null);
    assert.equal(seleccionarReporteCercano([...invalidos, a, b], "2026-12-01")._id, ID2);
    assert.equal(seleccionarReporteCercano([a, { ...b, createdAt: a.createdAt }], "2026-12-01")._id, ID2);
    assert.equal(hoyReportes(new Date("2026-12-01T02:59:00Z")), "2026-11-30");
    assert.equal(hoyReportes(new Date("2026-12-01T03:00:00Z")), "2026-12-01");
    assert.throws(() => seleccionarReporteCercano([], "2026-02-30"));
});

test("linea no accede a comparaciones ni graficos por rutas directas", () => {
    const rutas = reportRoutes.stack.filter(c => c.route).map(c => c.route);
    for (const path of ["/compare", "/weekly-sales", "/monthly-sales"]) {
        let estado;
        rutas.find(r => r.path === path).stack[0].handle({ usuario: { rol: "personal_linea" } }, { status(codigo) { estado = codigo; return { json() {} }; } }, () => assert.fail("Sin permiso"));
        assert.equal(estado, 403);
    }
});

test("cambiar un rol permitido revoca solo las sesiones de esa cuenta y conserva al admin", async t => {
    const objetivo = { _id: ID2, rol: "personal_linea", save: async () => {} };
    t.mock.method(User, "findById", async () => objetivo);
    const sesiones = t.mock.method(Session, "deleteMany", async () => ({}));
    t.mock.method(Activity, "create", async () => ({}));
    await actualizarRolUsuario({ usuarioId: ID2, rol: "postulante", administrador: { id: ID1, rol: "admin" } });
    assert.equal(objetivo.rol, "postulante");
    assert.deepEqual(sesiones.mock.calls[0].arguments[0], { usuario: ID2 });
});

test("migracion de inicio conserva identidades y contrasenas, revoca roles cambiados una sola vez", async t => {
    const filas = [
        { _id: ID1, rol: "admin", nombre: "Principal", passwordHash: "original", activo: false, estado: "aprobado" },
        { _id: ID2, rol: "operador", nombre: "Linea", passwordHash: "otro", activo: true, estado: "aprobado" }
    ];
    t.mock.method(User.collection, "countDocuments", async () => filas.length);
    t.mock.method(User.collection, "updateMany", async () => ({}));
    t.mock.method(User.collection, "find", () => ({ toArray: async () => structuredClone(filas) }));
    t.mock.method(User.collection, "updateOne", async (filtro, update) => {
        const fila = filas.find(f => f._id === filtro._id && (!filtro.rol || f.rol === filtro.rol));
        if (fila) { Object.assign(fila, update.$set); for (const campo of Object.keys(update.$unset || {})) delete fila[campo]; }
        return { modifiedCount: fila ? 1 : 0 };
    });
    t.mock.method(User, "init", async () => {});
    const sesiones = t.mock.method(Session, "deleteMany", async () => ({}));
    await migrarSeguridadUsuarios(); await migrarSeguridadUsuarios();
    assert.equal(filas[0].rol, "admin"); assert.equal(filas[0].administradorUnico, "principal");
    assert.equal(filas[0].activo, false);
    assert.equal(filas[1].rol, "personal_linea");
    assert.equal(filas[0].passwordHash, "original"); assert.equal(filas[1].passwordHash, "otro");
    assert.equal(sesiones.mock.callCount(), 1); assert.deepEqual(sesiones.mock.calls[0].arguments[0], { usuario: { $in: [ID2] } });
});
