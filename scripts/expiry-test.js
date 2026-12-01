import assert from "node:assert/strict";
import { test } from "node:test";
import { leerListaVencimientos, normalizarProductosVencimientos, validarFechaVencimiento, hoyVencimientos, estadoVencimiento, limiteProximo } from "../src/lib/expiry.js";
import { ExpiryProduct } from "../server/models/ExpiryProduct.js";
import { importarListaVencimientos, guardarVencimiento, listarVencimientos } from "../server/services/expiryService.js";
import { expiryRoutes } from "../server/routes/expiryRoutes.js";
import { tienePermiso } from "../src/lib/roles.js";

const id = "507f1f77bcf86cd799439011", usuario = { id };
const producto = { PLU: "001", Producto: "GALLETAS PAQ 100 GRM", DTO: "25" };

test("importa lista simple y stock con multiples descripciones sin confundir sucursal ni fechas de venta", () => {
    assert.deepEqual(leerListaVencimientos([["Plu", "Descripción"], ["001", "GALLETAS PAQ 100 GRM"], ["001", "GALLETAS PAQ 100 GRM"], ["", ""]]), [producto]);
    const stock = leerListaVencimientos([["Reporte stock"], ["Sucursal", "Descripción", "Depto", "Descripción", "Plu", "Descripción", "Fecha ult venta"], [61, "CENTRO", 25, "PANADERIA", "001", producto.Producto, "01/11/2026"]]);
    assert.deepEqual(stock, [producto]);
    assert.equal(stock[0].fechaVencimiento, undefined);
});

test("rechaza otros departamentos, PLU invalidos, duplicados conflictivos y hojas sin cabecera", () => {
    for (const cambio of [{ DTO: "28" }, { PLU: "TOTAL" }, { PLU: {} }, { Producto: "" }]) assert.throws(() => normalizarProductosVencimientos([{ ...producto, ...cambio }]));
    assert.throws(() => normalizarProductosVencimientos([producto, { ...producto, Producto: "OTRO" }]));
    assert.throws(() => leerListaVencimientos([["Producto", "Cantidad"], ["PAN", 5]]));
    assert.throws(() => normalizarProductosVencimientos([]));
    assert.throws(() => normalizarProductosVencimientos(Array(5001).fill(producto)));
    assert.equal(normalizarProductosVencimientos([{ ...producto, DTO: "025" }])[0].DTO, "25");
});

test("fechas sin inventar ceros: vacio permite quitar fecha, vencidos son validos y fechas imposibles no", () => {
    for (const fecha of ["", "2026-01-01", "2028-02-29"]) assert.equal(validarFechaVencimiento(fecha), fecha);
    for (const fecha of [null, undefined, "2026-02-29", "2026-13-01", "01/12/2026", {}, "2026-12-01T00:00:00Z"]) assert.throws(() => validarFechaVencimiento(fecha));
    assert.equal(hoyVencimientos(new Date("2026-12-01T02:59:00Z")), "2026-11-30");
    assert.equal(hoyVencimientos(new Date("2026-12-01T03:00:00Z")), "2026-12-01");
    assert.equal(limiteProximo("2026-12-28"), "2027-01-04");
    assert.equal(estadoVencimiento("", "2026-12-01"), "Sin fecha");
    assert.equal(estadoVencimiento("2026-11-30", "2026-12-01"), "Vencido");
    assert.equal(estadoVencimiento("2026-12-01", "2026-12-01"), "Vence hoy");
    assert.equal(estadoVencimiento("2026-12-08", "2026-12-01"), "Próximo (7 días)");
    assert.equal(estadoVencimiento("2026-12-09", "2026-12-01"), "Vigente");
});

test("reimportar conserva nombres y fechas de productos existentes y solo inserta nuevos", async t => {
    const filas = [{ ...producto, fechaVencimiento: "2026-12-05", revision: 3 }];
    t.mock.method(ExpiryProduct, "init", async () => {});
    t.mock.method(ExpiryProduct, "bulkWrite", async operaciones => {
        let upsertedCount = 0;
        for (const { updateOne: op } of operaciones) {
            assert.equal(op.update.$set, undefined);
            assert.equal(op.timestamps, false);
            if (!filas.some(p => p.PLU === op.filter.PLU)) { filas.push(structuredClone(op.update.$setOnInsert)); upsertedCount++; }
        }
        return { upsertedCount };
    });
    const antes = structuredClone(filas[0]);
    const resultado = await importarListaVencimientos([{ ...producto, Producto: "CAMBIADO", fechaVencimiento: "2020-01-01" }, { ...producto, PLU: "002" }]);
    assert.equal(resultado.creados, 1); assert.equal(resultado.conservados, 1);
    assert.deepEqual(filas[0], antes); assert.equal(filas[1].fechaVencimiento, "");
    assert.equal((await importarListaVencimientos([{ ...producto, PLU: "002" }])).creados, 0);
});

test("actualiza solo fecha y autor con control de revision y no permite sobrescribir edicion ajena", async t => {
    let fila = { ...producto, _id: id, revision: 0, fechaVencimiento: "" };
    t.mock.method(ExpiryProduct, "findOneAndUpdate", async (filtro, update, opciones) => {
        assert.equal(filtro.DTO, "25"); assert.equal(opciones.upsert, false);
        assert.deepEqual(Object.keys(update.$set).sort(), ["actualizadoPor", "fechaVencimiento"]);
        if (filtro.revision !== fila.revision) return null;
        fila = { ...fila, ...update.$set, revision: fila.revision + 1 }; return fila;
    });
    const guardado = await guardarVencimiento(id, { fechaVencimiento: "2026-12-05", revision: 0, Producto: "FALSO", DTO: "28", actualizadoPor: "FALSO" }, usuario);
    assert.equal(guardado.Producto, producto.Producto); assert.equal(guardado.actualizadoPor, id);
    await assert.rejects(guardarVencimiento(id, { fechaVencimiento: "2026-12-06", revision: 0 }, usuario), { status: 409 });
    assert.equal(fila.fechaVencimiento, "2026-12-05");
    assert.equal((await guardarVencimiento(id, { fechaVencimiento: "", revision: 1 }, usuario)).fechaVencimiento, "");
});

test("rechaza solicitudes invalidas antes de tocar MongoDB y propaga fallos sin confirmar guardado", async t => {
    t.mock.method(ExpiryProduct, "findOneAndUpdate", () => assert.fail("No debe escribir"));
    await assert.rejects(guardarVencimiento("otro", { fechaVencimiento: "", revision: 0 }, usuario), { status: 400 });
    for (const datos of [{ fechaVencimiento: "2026-02-30", revision: 0 }, { fechaVencimiento: "", revision: "0" }, { fechaVencimiento: "", revision: -1 }, {}]) await assert.rejects(guardarVencimiento(id, datos, usuario), { status: 400 });
    t.mock.method(ExpiryProduct, "findOneAndUpdate", async () => { throw new Error("Sin conexion"); });
    await assert.rejects(guardarVencimiento(id, { fechaVencimiento: "", revision: 0 }, usuario), /Sin conexion/);
});

test("listado filtra departamento, estado y texto literal con maximo diez productos por pagina", async t => {
    let filtro;
    t.mock.method(ExpiryProduct, "countDocuments", async consulta => { filtro = consulta; return 0; });
    t.mock.method(ExpiryProduct, "find", () => {
        const q = { sort() { return q; }, skip() { return q; }, limit(limite) { assert.equal(limite, 10); return q; }, then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); } }; return q;
    });
    const resultado = await listarVencimientos({ busqueda: "pan.*", estado: "vencido", limite: 100 });
    assert.equal(filtro.DTO, "25"); assert.equal(filtro.fechaVencimiento.$ne, "");
    assert.equal(filtro.$or[0].PLU.$regex, "pan\\.\\*");
    assert.equal(resultado.paginacion.limite, 10);
    await assert.rejects(listarVencimientos({ busqueda: {} }), { status: 400 });
    await assert.rejects(listarVencimientos({ estado: "desconocido" }), { status: 400 });
});

test("rutas protegen importacion admin y edicion operativa; gerente solo lectura", () => {
    const rutas = expiryRoutes.stack.filter(c => c.route).map(c => c.route);
    for (const [path, rol] of [["/import", "personal_linea"], ["/import", "referente"], ["/:id", "desconocido"], ["/", "desconocido"]]) {
        let estado;
        rutas.find(r => r.path === path).stack[0].handle({ usuario: { rol } }, { status(codigo) { estado = codigo; return { json() {} }; } }, () => assert.fail("Sin permiso"));
        assert.equal(estado, 403);
    }
    for (const rol of ["admin", "jefe", "postulante", "referente", "personal_linea"]) assert.equal(tienePermiso({ rol }, "vencimientos:gestionar"), true);
    assert.equal(tienePermiso({ rol: "jefe" }, "vencimientos:importar"), true);
    assert.equal(ExpiryProduct.schema.indexes().some(([campos, opciones]) => campos.DTO === 1 && campos.PLU === 1 && opciones.unique), true);
});
