import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

async function abrirPwa(page, base = "/") {
    await page.goto(base + "#/cuenta");
    await expect(page.getByRole("heading", { name: "Iniciar sesión", exact: true })).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

async function archivosCache(page) {
    return page.evaluate(async () => {
        const resultados = [];
        for (const nombre of await caches.keys()) {
            if (!nombre.startsWith("pulso-public-")) continue;
            const cache = await caches.open(nombre);
            resultados.push(...(await cache.keys()).map(r => new URL(r.url).pathname));
        }
        return resultados;
    });
}

for (const base of ["/", "/coto270/"]) {
    test(`PWA ${base} instala worker y manifiesto, excluye API y recupera acceso tras desconexion`, async ({ page, context }, testInfo) => {
        await abrirPwa(page, base);
        const manifest = await page.evaluate(async () => {
            const href = document.querySelector('link[rel="manifest"]').href;
            return { url: href, datos: await (await fetch(href)).json() };
        });
        expect(new URL(manifest.datos.start_url, manifest.url).pathname).toBe(base);
        expect(new URL(manifest.datos.start_url, manifest.url).hash).toBe("#/cuenta");
        expect(new URL(manifest.datos.scope, manifest.url).pathname).toBe(base);
        expect(manifest.datos.display).toBe("standalone");
        const cache = await archivosCache(page);
        expect(cache).toHaveLength(9);
        expect(cache.every(ruta => ruta.startsWith(base) && !/\/api\/|\/src\/|\/vendor\/|\/index.html/.test(ruta))).toBe(true);

        const api = "/api/catalog?prueba=pwa";
        const respuestaApi = page.waitForResponse(r => r.url().endsWith(api));
        await page.evaluate(url => fetch(url).then(r => r.text()), api);
        expect((await respuestaApi).fromServiceWorker()).toBe(false);

        await context.setOffline(true);
        await expect(page.locator(".connection-notice")).toContainText("Sin conexión");
        const resultado = await page.evaluate(async () => {
            const intentos = [];
            for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
                try { const r = await fetch("/api/reports?prueba=pwa", { method }); intentos.push({ status: r.status, texto: await r.text() }); }
                catch { intentos.push({ fallo: true }); }
            }
            return intentos;
        });
        expect(resultado.every(r => r.fallo)).toBe(true);
        expect(await archivosCache(page)).toEqual(cache);
        await page.reload();
        await expect(page.getByRole("heading", { name: "Sin conexión", exact: true })).toBeVisible();
        await expect(page.locator("form")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath("pwa-sin-conexion.png"), fullPage: true });
        await page.getByRole("button", { name: "Volver a intentar", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Sin conexión", exact: true })).toBeVisible();
        await context.setOffline(false);
        await page.getByRole("button", { name: "Volver a intentar", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Iniciar sesión", exact: true })).toBeVisible();
        await expect(page).toHaveURL(new RegExp(base.replaceAll("/", "\\/") + "#\\/cuenta$"));
        expect(await archivosCache(page)).toEqual(cache);
    });
}

test("PWA Chromium cumple criterios tecnicos de instalacion y expone iconos validos", async ({ page, browserName, context }) => {
    test.skip(browserName !== "chromium", "El protocolo de instalabilidad es exclusivo de Chromium; iOS requiere validar instalación en un dispositivo real.");
    await abrirPwa(page);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");
    const manifest = await cdp.send("Page.getAppManifest");
    expect(manifest.errors).toEqual([]);
    const instalacion = await cdp.send("Page.getInstallabilityErrors");
    expect(instalacion.installabilityErrors).toEqual([]);
    await cdp.detach();
});

test("PWA reemplaza el worker, limpia cache anterior y conserva formularios abiertos", async ({ page }) => {
    await abrirPwa(page);
    await page.getByLabel("Correo", { exact: true }).fill("borrador@example.test");
    await page.evaluate(async () => {
        await caches.open("pulso-public-" + encodeURIComponent("/") + "-anterior");
        await caches.open("otra-aplicacion");
        await navigator.serviceWorker.register("/sw.js?actualizacion=prueba", { scope: "/", updateViaCache: "none" });
    });
    await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.includes("actualizacion=prueba"));
    await expect(page.getByLabel("Correo", { exact: true })).toHaveValue("borrador@example.test");
    await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain("pulso-public-" + encodeURIComponent("/") + "-anterior");
    const nombres = await page.evaluate(() => caches.keys());
    expect(nombres).not.toContain("pulso-public-" + encodeURIComponent("/") + "-anterior");
    expect(nombres).toContain("otra-aplicacion");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Iniciar sesión", exact: true })).toBeVisible();
});
