import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { APP_VERSION } from "../src/constants.js";
import { NOVEDADES } from "../src/data/releases.js";
import { limiteProximo, diasParaVencer, estadoVencimiento, hoyVencimientos } from "../src/lib/expiry.js";
import { ExpiryProduct } from "../server/models/ExpiryProduct.js";
import { listarProximosVencimientos } from "../server/services/expiryService.js";
import { expiryRoutes } from "../server/routes/expiryRoutes.js";
import { requerirUsuario } from "../server/middleware/auth.js";

test("novedades versionadas, unicas y ordenadas con la version actual primero", async () => {
    assert.equal(NOVEDADES[0].version, APP_VERSION);
    assert.equal(new Set(NOVEDADES.map(r => r.version)).size, NOVEDADES.length);
    assert.equal(JSON.parse(await readFile(new URL("../package.json", import.meta.url))).version, APP_VERSION);
    for (let i = 0; i < NOVEDADES.length; i++) {
        assert.ok(NOVEDADES[i].cambios.length);
        assert.ok(NOVEDADES[i].cambios.every(c => typeof c === "string" && c.trim()));
        if (i) assert.ok(NOVEDADES[i - 1].version.split(".").reduce((n, v) => n * 1000 + Number(v), 0) > NOVEDADES[i].version.split(".").reduce((n, v) => n * 1000 + Number(v), 0));
    }
});

test("plazo de catorce dias conserva calendario entre meses, anios y bisiestos sin alterar filtro de siete dias", () => {
    for (const [hoy, hasta] of [["2026-12-25", "2027-01-08"], ["2028-02-20", "2028-03-05"], ["2026-11-25", "2026-12-09"]]) {
        assert.equal(limiteProximo(hoy, 14), hasta);
        assert.equal(diasParaVencer(hasta, hoy), 14);
        assert.equal(diasParaVencer(hoy, hoy), 0);
    }
    assert.equal(diasParaVencer("2026-12-15", "2026-12-01"), 14);
    assert.equal(diasParaVencer("2026-12-16", "2026-12-01"), 15);
    assert.equal(diasParaVencer("2026-11-30", "2026-12-01"), -1);
    assert.equal(diasParaVencer("", "2026-12-01"), null);
    assert.equal(estadoVencimiento("2026-12-09", "2026-12-01"), "Vigente");
    assert.equal(limiteProximo("2026-12-01"), "2026-12-08");
    assert.equal(hoyVencimientos(new Date("2026-12-02T01:00:00Z")), "2026-12-01");
    assert.throws(() => limiteProximo("2026-02-30", 14));
    assert.throws(() => limiteProximo("", 14));
    assert.throws(() => limiteProximo("2026-12-01", -1));
});

test("avisos consultan solo dto25 entre hoy y dia14, paginan de diez y solo leen campos necesarios", async t => {
    const hoy = hoyVencimientos(), hasta = limiteProximo(hoy, 14);
    const productos = Array.from({ length: 12 }, (_, i) => ({ PLU: String(i), DTO: "25", fechaVencimiento: i ? hasta : hoy }));
    productos.push({ DTO: "25", fechaVencimiento: "" }, { DTO: "25", fechaVencimiento: limiteProximo(hoy, 15) }, { DTO: "23", fechaVencimiento: hoy }, { DTO: "25", fechaVencimiento: "2000-01-01" });
    const filtrar = filtro => {
        assert.deepEqual(filtro, { DTO: "25", fechaVencimiento: { $gte: hoy, $lte: hasta } });
        return productos.filter(p => p.DTO === filtro.DTO && p.fechaVencimiento >= hoy && p.fechaVencimiento <= hasta);
    };
    t.mock.method(ExpiryProduct, "countDocuments", async filtro => filtrar(filtro).length);
    t.mock.method(ExpiryProduct, "find", filtro => {
        let inicio, limite;
        const q = {
            sort(orden) { assert.deepEqual(orden, { fechaVencimiento: 1, Producto: 1, _id: 1 }); return q; },
            skip(valor) { inicio = valor; return q; },
            limit(valor) { limite = valor; assert.equal(valor, 10); return q; },
            select(valor) { assert.equal(valor, "PLU Producto DTO fechaVencimiento"); return q; },
            then(resolve, reject) { return Promise.resolve(filtrar(filtro).slice(inicio, inicio + limite)).then(resolve, reject); }
        };
        return q;
    });
    t.mock.method(ExpiryProduct, "findOneAndUpdate", () => assert.fail("No debe escribir"));
    const primera = await listarProximosVencimientos({ limite: 100, dias: 365, hoy: "2000-01-01" });
    assert.equal(primera.productos.length, 10);
    assert.equal(primera.productos[0].fechaVencimiento, hoy);
    assert.equal(primera.hasta, hasta);
    assert.equal(primera.paginacion.total, 12);
    assert.equal((await listarProximosVencimientos({ pagina: 2 })).productos.length, 2);
    assert.equal((await listarProximosVencimientos({ pagina: 99 })).paginacion.pagina, 2);
    await assert.rejects(listarProximosVencimientos({ pagina: "-1" }));
});

test("avisos exigen sesion y permiso de lectura sin agregar permisos de escritura", () => {
    let estado;
    const res = { status(codigo) { estado = codigo; return { json() {} }; } };
    requerirUsuario({}, res, () => assert.fail("Sin sesion"));
    assert.equal(estado, 401);
    const ruta = expiryRoutes.stack.find(c => c.route?.path === "/upcoming").route;
    assert.deepEqual(Object.keys(ruta.methods), ["get"]);
    for (const rol of [null, "desconocido"]) {
        ruta.stack[0].handle({ usuario: rol ? { rol } : null }, res, () => assert.fail("Sin permiso"));
        assert.equal(estado, 403);
    }
    for (const rol of ["personal_linea", "referente", "postulante", "jefe", "admin"]) {
        let permitido = false;
        ruta.stack[0].handle({ usuario: { rol } }, res, () => { permitido = true; });
        assert.equal(permitido, true);
    }
});
