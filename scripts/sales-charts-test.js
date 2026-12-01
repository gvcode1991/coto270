import assert from "node:assert/strict";
import { test } from "node:test";
import { Report } from "../server/models/Report.js";
import { ventasSemanales, ventasMensuales, obtenerVentasSemanales, obtenerVentasMensuales } from "../server/services/salesChartsService.js";
import { reportRoutes } from "../server/routes/reportRoutes.js";
import { listarReportesParaGraficos } from "../src/lib/reportApi.js";

const ID1 = "507f1f77bcf86cd799439011", ID2 = "507f1f77bcf86cd799439012";
function reporte(inicio = "2026-11-23", { id = ID1, codigo = "023", dias = 7, diario = 100, nombre = "Panadería", producto = "PAN", venta } = {}) {
    const fechas = Array.from({ length: dias }, (_, i) => new Date(Date.parse(inicio + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10));
    return { _id: id, nombreArchivo: id + ".ods", periodo: { inicio, fin: fechas.at(-1), fechas }, productos: [{
        PLU: "001", Producto: producto, DTO: codigo, Departamento: nombre, VentaTotal: venta ?? diario * dias,
        VentasPorFecha: Object.fromEntries(fechas.map(fecha => [fecha, { fecha, VentaTotal: diario }]))
    }] };
}

test("semanas compara solo pesos y vincula codigos con ceros iniciales sin depender de unidades", () => {
    const base = reporte(undefined, { diario: 50, codigo: "23" });
    const actual = reporte("2026-11-30", { id: ID2, diario: 100 });
    const resultado = ventasSemanales(actual, base);
    assert.equal(resultado.total, 700); assert.equal(resultado.totalBase, 350);
    assert.equal(resultado.departamentos.length, 1);
    assert.equal(resultado.departamentos[0].ventaBase, 350);
    assert.equal(resultado.departamentos[0].venta, 700);
    assert.equal(resultado.departamentos[0].unidades, undefined);
    assert.throws(() => ventasSemanales(base, actual), { status: 422 });
});

test("mes cuenta solo sus fechas aunque la semana cruce el limite del mes o del anio", () => {
    const fuente = reporte("2026-11-30");
    const copia = structuredClone(fuente);
    const noviembre = ventasMensuales([fuente], "2026-11");
    const diciembre = ventasMensuales([fuente], "2026-12");
    assert.equal(noviembre.total, 100); assert.equal(diciembre.total, 600);
    assert.equal(diciembre.diasConDatos, 6);
    assert.equal(diciembre.semanas[0].inicio, "2026-11-30");
    assert.equal(diciembre.semanas[0].desde, "2026-12-01");
    assert.equal(diciembre.semanas[0].hasta, "2026-12-06");
    const anual = ventasMensuales([reporte("2026-12-28")], "2027-01");
    assert.equal(anual.total, 300);
    assert.deepEqual(fuente, copia);
});

test("dia sin informacion es null y dia con venta cero conserva cero; total diario y semanal concilian", () => {
    const resultado = ventasMensuales([reporte("2026-12-01", { dias: 1, diario: 0 }), reporte("2026-12-08", { id: ID2, dias: 1, diario: -50 })], "2026-12");
    assert.equal(resultado.total, -50);
    assert.equal(resultado.dias[0].venta, 0);
    assert.equal(resultado.dias[1].venta, null);
    assert.equal(resultado.diasConDatos, 2);
    assert.equal(resultado.dias.reduce((total, dia) => total + (dia.venta ?? 0), 0), resultado.total);
    assert.equal(resultado.semanas.reduce((total, semana) => total + (semana.venta ?? 0), 0), resultado.total);
    assert.ok(resultado.advertencias.some(a => a.includes("días sin información")));
});

test("dos revisiones de un departamento y dia bloquean el total hasta elegir una", () => {
    const original = reporte(), revision = reporte(undefined, { id: ID2, codigo: "23", diario: 200 });
    const conflicto = ventasMensuales([original, revision], "2026-11");
    assert.equal(conflicto.estado, "conflicto"); assert.equal(conflicto.total, null);
    assert.equal(conflicto.conflictos.length, 7);
    const elegido = ventasMensuales([original, revision], "2026-11", [ID2, ID2]);
    assert.equal(elegido.total, 1400); assert.equal(elegido.conflictos.length, 0);
    assert.equal(elegido.seleccionados.length, 1);
    const vacio = ventasMensuales([original], "2026-11", []);
    assert.equal(vacio.total, null); assert.equal(vacio.estado, "sin-datos");
    assert.throws(() => ventasMensuales([original], "2026-11", [ID2]), { status: 422 });
});

test("reportes de departamentos distintos pueden cubrir los mismos dias sin duplicarse", () => {
    const resultado = ventasMensuales([reporte(), reporte(undefined, { id: ID2, codigo: "28", nombre: "Pastas", diario: 20 })], "2026-11");
    assert.equal(resultado.total, 840); assert.equal(resultado.departamentos.length, 2);
    assert.equal(resultado.diasConDatos, 7); assert.equal(resultado.conflictos.length, 0);
});

test("nombres sin codigo se normalizan y coberturas distintas generan advertencia", () => {
    const a = reporte(undefined, { codigo: "", nombre: "Panadería" });
    const b = reporte(undefined, { id: ID2, codigo: "", nombre: "PANADERIA" });
    assert.equal(ventasMensuales([a, b], "2026-11").estado, "conflicto");
    const parcial = reporte("2026-11-30", { id: ID2, dias: 1, codigo: "28", nombre: "Pastas" });
    assert.ok(ventasMensuales([reporte(), parcial], "2026-11").advertencias.some(a => a.includes("cobertura de departamentos")));
});

test("excluye ventas semanales duplicadas frente al diario, sin recalcular ni guardar", () => {
    const corrupto = reporte(undefined, { venta: 1400 });
    const copia = structuredClone(corrupto);
    assert.throws(() => ventasSemanales(corrupto), { status: 422 });
    const mes = ventasMensuales([corrupto], "2026-11");
    assert.equal(mes.reportes[0].valido, false); assert.equal(mes.total, null);
    assert.match(mes.reportes[0].motivo, /no coincide/);
    assert.deepEqual(corrupto, copia);
});

test("reportes sin diario se permiten por semana con advertencia pero no en los totales mensuales", () => {
    const fuente = reporte(); fuente.productos[0].VentasPorFecha = {};
    assert.equal(ventasSemanales(fuente).total, 700);
    assert.equal(ventasMensuales([fuente], "2026-11").total, null);
    assert.equal(ventasMensuales([fuente], "2026-11").reportes[0].valido, false);
});

test("fechas y valores inconsistentes se rechazan en lugar de ocultarlos como ceros", () => {
    for (const valor of [NaN, Infinity, null, "100"]) {
        const fuente = reporte(); fuente.productos[0].VentaTotal = valor;
        assert.throws(() => ventasSemanales(fuente), { status: 422 });
    }
    const fuente = reporte(); fuente.productos[0].VentasPorFecha["2026-12-01"] = { fecha: "2026-12-01", VentaTotal: 1 };
    assert.throws(() => ventasSemanales(fuente), { status: 422 });
    for (const mes of ["2026-13", "2026-2", {}, ["2026-12"]]) assert.throws(() => ventasMensuales([], mes), { status: 400 });
    assert.equal(ventasMensuales([], "2028-02").diasDelMes, 29);
});

test("consultas verifican ids y periodos sin leer ni escribir la base en solicitudes invalidas", async t => {
    let lecturas = 0;
    t.mock.method(Report, "findById", id => ({ lean: async () => { lecturas++; return id === ID1 ? reporte() : null; } }));
    await assert.rejects(obtenerVentasSemanales("invalido"), { status: 400 });
    await assert.rejects(obtenerVentasSemanales(ID1, ID1.toUpperCase()), { status: 400 });
    assert.equal(lecturas, 0);
    assert.equal((await obtenerVentasSemanales(ID1)).total, 700);
    await assert.rejects(obtenerVentasSemanales(ID2), { status: 404 });
    await assert.rejects(obtenerVentasMensuales("2026-12", ["invalido"]), { status: 400 });
    let filtro;
    t.mock.method(Report, "find", consulta => {
        filtro = consulta;
        const q = { select() { return q; }, sort() { return q; }, lean: async () => [reporte()] }; return q;
    });
    t.mock.method(Report, "create", () => assert.fail("No se deben guardar datos."));
    const mes = await obtenerVentasMensuales("2026-11", ID1.toUpperCase());
    assert.equal(mes.total, 700);
    assert.deepEqual(filtro, { "periodo.inicio": { $lte: "2026-11-30" }, "periodo.fin": { $gte: "2026-11-01" } });
});

test("las rutas de ventas exigen permiso de lectura y preceden al detalle por id", () => {
    const rutas = reportRoutes.stack.filter(c => c.route).map(c => c.route);
    for (const path of ["/weekly-sales", "/monthly-sales"]) {
        const indice = rutas.findIndex(r => r.path === path);
        assert.ok(indice >= 0 && indice < rutas.findIndex(r => r.path === "/:id"));
        let estado;
        rutas[indice].stack[0].handle({ usuario: { rol: "personal_linea" } }, { status(codigo) { estado = codigo; return { json() {} }; } }, () => assert.fail("Sin permiso."));
        assert.equal(estado, 403);
    }
});

test("los selectores recuperan todo el historial paginado y no solo las primeras cien semanas", async t => {
    const paginas = [];
    t.mock.method(globalThis, "fetch", async entrada => {
        const url = new URL(entrada, "http://prueba.local"), pagina = Number(url.searchParams.get("pagina"));
        assert.equal(url.searchParams.get("limite"), "100"); paginas.push(pagina);
        return new Response(JSON.stringify({ reportes: Array.from({ length: pagina === 1 ? 100 : 5 }, (_, i) => ({ _id: String((pagina - 1) * 100 + i) })),
            paginacion: { pagina, totalPaginas: 2 } }));
    });
    assert.equal((await listarReportesParaGraficos()).length, 105);
    assert.deepEqual(paginas, [1, 2]);
});
