import assert from "node:assert/strict";
import { test } from "node:test";
import bcrypt from "bcrypt";
import { User } from "../server/models/User.js";
import { Activity } from "../server/models/Activity.js";
import { Session } from "../server/models/Session.js";
import { registrarUsuario, autenticarUsuario, recuperarPassword, actualizarPerfil } from "../server/services/authService.js";
import { normalizarDatosLaborales, validarPasswordCuenta, identidadDeCuenta, PATRON_PASSWORD } from "../src/lib/account.js";

const laborales = { empresa: "Empresa prueba", sucursal: "Centro", sector: "Ventas", legajo: "00123" };
const entrada = { ...laborales, nombre: "Persona", apellido: "Prueba", email: "persona@example.test", password: "Clave123!" };
const id = "507f1f77bcf86cd799439011";

test("empresa, sucursal, sector y legajo son obligatorios, acotados y no pierden ceros iniciales", () => {
    assert.deepEqual(normalizarDatosLaborales({ ...laborales, empresa: "  Empresa prueba  " }), laborales);
    for (const campo of Object.keys(laborales)) for (const valor of [undefined, null, "", "  ", {}, "a\nb", "x".repeat(121)]) assert.throws(() => normalizarDatosLaborales({ ...laborales, [campo]: valor }));
    assert.deepEqual(normalizarDatosLaborales({}, false), {});
});

test("password nueva pide ocho caracteres, mayuscula y numero igual en navegador y servidor", () => {
    const patron = new RegExp("^(?:" + PATRON_PASSWORD + ")$", "u");
    for (const clave of ["Clave123", "Ñandú123", "OTRA1234", "Una clave 2"]) {
        assert.equal(validarPasswordCuenta(clave), clave); assert.equal(patron.test(clave), true);
    }
    for (const clave of ["clave123", "SoloLetras", "12345678", "Abc123", "Ab1😀😀x", "", null, {}]) {
        assert.throws(() => validarPasswordCuenta(clave)); if (typeof clave === "string") assert.equal(patron.test(clave), false);
    }
});

test("registro persiste datos laborales, ignora permisos enviados y conserva aprobacion pendiente", async t => {
    t.mock.method(User, "init", async () => {}); t.mock.method(User, "exists", async () => null); t.mock.method(User, "countDocuments", async () => 2);
    let guardado;
    t.mock.method(User, "create", async datos => { guardado = datos; return { ...datos, _id: id, activo: true }; });
    t.mock.method(Activity, "create", async () => ({}));
    t.mock.method(Session, "create", () => assert.fail("Una cuenta pendiente no debe tener sesion."));
    const resultado = await registrarUsuario({ ...entrada, rol: "admin", estado: "aprobado" });
    assert.equal(resultado.requiereAprobacion, true); assert.equal(resultado.sesion, undefined);
    assert.equal(guardado.rol, "personal_linea"); assert.equal(guardado.estado, "pendiente");
    assert.equal(await bcrypt.compare(entrada.password, guardado.passwordHash), true);
    assert.equal(resultado.usuario.passwordHash, undefined);
    for (const campo of Object.keys(laborales)) assert.equal(resultado.usuario[campo], laborales[campo]);
});

test("registro y recuperacion rechazan passwords debiles antes de tocar la base", async t => {
    t.mock.method(User, "exists", () => assert.fail("No debe consultar la base."));
    t.mock.method(User, "findOne", () => assert.fail("No debe consultar la base."));
    for (const password of ["clave123", "SoloLetras", "12345678", "Abc123"]) {
        await assert.rejects(registrarUsuario({ ...entrada, password }), { status: 400 });
        await assert.rejects(recuperarPassword({ email: entrada.email, password, recoveryCode: "123" }), { status: 400 });
    }
    for (const campo of Object.keys(laborales)) await assert.rejects(registrarUsuario({ ...entrada, [campo]: "" }), { status: 400 });
});

test("login de cuenta existente con password anterior y sin datos laborales sigue funcionando", async t => {
    const usuario = { _id: id, nombre: "Anterior", email: entrada.email, rol: "personal_linea", activo: true, estado: "aprobado", passwordHash: bcrypt.hashSync("anterior", 4), save: async () => {} };
    t.mock.method(User, "findOne", async () => usuario);
    t.mock.method(Session, "create", async () => ({})); t.mock.method(Activity, "create", async () => ({}));
    const resultado = await autenticarUsuario({ email: entrada.email, password: "anterior" });
    assert.equal(resultado.usuario.empresa, ""); assert.equal(resultado.usuario.rol, "personal_linea");
});

test("editar datos laborales solo cambia el perfil propio; una actualizacion antigua no los borra", async t => {
    const usuario = { _id: id, ...entrada, rol: "personal_linea", estado: "aprobado", activo: true };
    t.mock.method(User, "findById", async () => usuario); t.mock.method(Activity, "create", async () => ({}));
    let campos;
    t.mock.method(User, "findOneAndUpdate", async (filtro, update) => { assert.equal(filtro._id, id); campos = update.$set; return { ...usuario, ...campos }; });
    const actualizado = await actualizarPerfil(id, { ...entrada, empresa: "Empresa nueva", sector: "Panadería", rol: "admin", aprobadoPor: id });
    assert.equal(actualizado.empresa, "Empresa nueva"); assert.equal(actualizado.sector, "Panadería"); assert.equal(actualizado.rol, "personal_linea");
    assert.equal(campos.rol, undefined); assert.equal(campos.password, undefined);
    await actualizarPerfil(id, { nombre: entrada.nombre, apellido: entrada.apellido, email: entrada.email, legajo: entrada.legajo });
    assert.equal(campos.empresa, undefined);
    assert.equal((await actualizarPerfil(id, { ...entrada, empresa: "Otra" })).empresa, "Otra");
    await assert.rejects(actualizarPerfil(id, { ...entrada, sucursal: "" }), { status: 400 });
});

test("identidad usa datos del usuario sin cambiar el negocio compartido y soporta cuentas antiguas", () => {
    const negocio = { nombre: "Elaborados", rubro: "otro" }, copia = structuredClone(negocio);
    assert.deepEqual(identidadDeCuenta(laborales, negocio), { nombre: "Empresa prueba", detalle: "Sucursal Centro · Ventas", descripcion: "Empresa prueba · Sucursal Centro · Ventas" });
    assert.equal(identidadDeCuenta(null, negocio).nombre, "Elaborados");
    assert.deepEqual(negocio, copia);
});
