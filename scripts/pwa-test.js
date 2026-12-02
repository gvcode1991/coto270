import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { APP_VERSION } from "../src/constants.js";

const fuente = await readFile(new URL("../sw.js", import.meta.url), "utf8");
const manifiesto = JSON.parse(await readFile(new URL("../manifest.webmanifest", import.meta.url), "utf8"));

function entorno(base = "https://pulso.example/", codigo = fuente) {
    const listeners = {}, archivos = new Map(), llamadas = [];
    const caches = {
        async open(nombre) {
            if (!archivos.has(nombre)) archivos.set(nombre, new Map());
            const cache = archivos.get(nombre);
            return { async put(url, respuesta) { cache.set(url, respuesta.clone()); }, async match(url) { return cache.get(url)?.clone(); } };
        },
        async keys() { return [...archivos.keys()]; },
        async delete(nombre) { return archivos.delete(nombre); }
    };
    let desconectado = false, respuesta = () => new Response("publico");
    const contexto = vm.createContext({
        URL, Response, caches,
        self: { registration: { scope: base }, clients: { async claim() {} }, async skipWaiting() {}, addEventListener(nombre, handler) { listeners[nombre] = handler; } },
        async fetch(url, opciones) {
            llamadas.push({ url: typeof url === "string" ? url : url.url, opciones });
            if (desconectado) throw new TypeError("Sin red");
            return respuesta();
        }
    });
    vm.runInContext(codigo, contexto);
    return {
        archivos, llamadas,
        offline() { desconectado = true; }, respuesta(valor) { respuesta = valor; },
        async evento(nombre) { let trabajo; listeners[nombre]({ waitUntil(promesa) { trabajo = promesa; } }); await trabajo; },
        solicitar(ruta, { method = "GET", mode = "cors", authorization = false } = {}) {
            let promesa;
            listeners.fetch({ request: { url: new URL(ruta, base).href, method, mode, headers: new Headers(authorization ? { Authorization: "Bearer privado" } : {}) }, respondWith(valor) { promesa = valor; } });
            return promesa;
        }
    };
}

test("manifiesto abre cuenta en raiz y subcarpeta, iconos PNG tienen dimensiones reales y version SW coincide", async () => {
    assert.equal(manifiesto.name, "Pulso de Ventas");
    assert.equal(manifiesto.display, "standalone");
    for (const base of ["https://pulso.example/", "https://pulso.example/coto270/"]) {
        const manifestUrl = new URL("manifest.webmanifest", base);
        assert.equal(new URL(manifiesto.start_url, manifestUrl).href, base + "#/cuenta");
        assert.equal(new URL(manifiesto.scope, manifestUrl).href, base);
        for (const icono of manifiesto.icons) assert.ok(new URL(icono.src, manifestUrl).href.startsWith(base + "assets/pwa/"));
    }
    assert.ok(manifiesto.icons.some(i => i.purpose === "maskable"));
    for (const [archivo, lado] of [["icon-192.png", 192], ["icon-512.png", 512], ["icon-maskable-512.png", 512], ["apple-touch-icon.png", 180]]) {
        const datos = await readFile(new URL("../assets/pwa/" + archivo, import.meta.url));
        assert.equal(datos.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.equal(datos.readUInt32BE(16), lado);
        assert.equal(datos.readUInt32BE(20), lado);
    }
    assert.ok(fuente.includes(`const VERSION = "${APP_VERSION}"`));
});

test("instala solo archivos publicos sin cookies, no persiste HTML principal, JS React ni API", async () => {
    const e = entorno();
    await e.evento("install");
    assert.equal(e.llamadas.length, 9);
    for (const llamada of e.llamadas) {
        assert.equal(llamada.opciones.credentials, "omit");
        assert.equal(llamada.opciones.redirect, "error");
        assert.ok(!/\/api\/|\/src\/|\/vendor\/|\/index.html/.test(llamada.url));
    }
    const antes = [...e.archivos.values()][0].size;
    await e.solicitar("/#/cuenta", { mode: "navigate" });
    assert.equal([...e.archivos.values()][0].size, antes);
});

test("no intercepta API de ningun tipo, escrituras, autorizacion, recursos externos ni rutas desconocidas", () => {
    const e = entorno();
    for (const ruta of ["/api/auth/me", "/api/reports", "/api/catalog", "/api/balances", "/api/business", "/api/expiries", "/api/admin/users", "/api", "/api/no-existe"]) {
        for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]) assert.equal(e.solicitar(ruta, { method, mode: "navigate" }), undefined);
    }
    assert.equal(e.solicitar("/", { mode: "navigate", authorization: true }), undefined);
    assert.equal(e.solicitar("/offline.html", { authorization: true }), undefined);
    assert.equal(e.solicitar("/offline.html", { method: "POST" }), undefined);
    assert.equal(e.solicitar("https://externo.example/offline.html"), undefined);
    assert.equal(e.solicitar("/privado", { mode: "navigate" }), undefined);
    assert.equal(e.solicitar("/src/main.js"), undefined);
    assert.equal(e.solicitar("/manifest.webmanifest?privado=1"), undefined);
    assert.equal(e.llamadas.length, 0);
});

test("sin red muestra respaldo publico, ignora query de navegacion y no responde consultas API", async () => {
    const e = entorno("https://pulso.example/coto270/");
    await e.evento("install");
    e.offline();
    assert.equal(await (await e.solicitar("./?origen=pwa#/cuenta", { mode: "navigate" })).text(), "publico");
    assert.equal(await (await e.solicitar("./assets/pwa/icon-192.png")).text(), "publico");
    assert.equal(e.solicitar("/api/reports"), undefined);
    assert.equal(e.solicitar("./api/auth/login", { method: "POST" }), undefined);
});

test("rechaza recursos privados o fallidos durante instalacion", async () => {
    for (const respuesta of [
        () => new Response("privado", { headers: { "Cache-Control": "private" } }),
        () => new Response("privado", { headers: { "Cache-Control": "no-store" } }),
        () => new Response("privado", { headers: { Vary: "Cookie" } }),
        () => new Response("privado", { headers: { "Set-Cookie": "sesion=privada" } }),
        () => new Response("fallo", { status: 500 })
    ]) {
        const e = entorno(); e.respuesta(respuesta);
        await assert.rejects(e.evento("install"), /aviso sin conexion/);
        assert.equal([...e.archivos.values()][0].size, 0);
    }
});

test("version nueva elimina solo su cache antigua, no la de otras apps, y nunca recarga formularios", async () => {
    const e = entorno();
    const prefijo = "pulso-public-" + encodeURIComponent("/") + "-";
    e.archivos.set(prefijo + "anterior", new Map());
    e.archivos.set("otra-app", new Map());
    e.archivos.set("pulso-public-" + encodeURIComponent("/coto270/") + "-anterior", new Map());
    await e.evento("install");
    await e.evento("activate");
    assert.equal(e.archivos.has(prefijo + "anterior"), false);
    assert.equal(e.archivos.has(prefijo + APP_VERSION), true);
    assert.equal(e.archivos.size, 3);
    const registro = await readFile(new URL("../src/lib/pwa.js", import.meta.url), "utf8");
    assert.ok(registro.includes('updateViaCache: "none"'));
    assert.ok(!registro.includes("location.reload"));
});
