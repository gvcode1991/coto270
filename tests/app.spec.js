import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import * as XLSX from "xlsx";
import { calcularComparacion } from "../server/services/reportComparisonService.js";
import { ventasSemanales, ventasMensuales } from "../server/services/salesChartsService.js";
import { calcularTotalesUniKg } from "../src/lib/products.js";
import { formatoMoneda, formatearUniKgPorTipo } from "../src/lib/formatters.js";
import { hoyVencimientos, limiteProximo } from "../src/lib/expiry.js";
import { APP_VERSION } from "../src/constants.js";
import { NOVEDADES } from "../src/data/releases.js";

// API fixtures must not be bypassed by WebKit's service-worker network handling.
// PWA behaviour is tested separately against the real server in pwa.spec.js.
test.use({ serviceWorkers: "block" });

test("novedades primero en menu, marca enlazada y avisos de catorce dias paginados", async ({ page }, testInfo) => {
    const { errores } = await preparar(page, "personal_linea");
    const hoy = hoyVencimientos(), hasta = limiteProximo(hoy, 14);
    const productos = Array.from({ length: 12 }, (_, i) => ({ _id: String(i), PLU: String(100 + i), Producto: `Aviso ${i}`, fechaVencimiento: i ? hasta : hoy }));
    await page.route("**/api/expiries/upcoming?*", ruta => {
        const pagina = Number(new URL(ruta.request().url()).searchParams.get("pagina"));
        return ruta.fulfill({ json: { productos: productos.slice((pagina - 1) * 10, pagina * 10), hoy, hasta, paginacion: { pagina, limite: 10, total: 12, totalPaginas: 2 } } });
    });
    await page.goto("/#/cuenta");
    if (await page.locator("#menuToggle").isVisible()) await page.locator("#menuToggle").click();
    await expect(page.locator(".sidebar-nav > a").first()).toHaveText("Novedades");
    await page.locator(".sidebar-brand-link").click();
    await expect(page).toHaveURL(/#\/novedades$/);
    await expect(page.getByRole("heading", { name: "Novedades", exact: true })).toBeVisible();
    const tabla = page.getByRole("region", { name: "Productos próximos a vencer" });
    await expect(tabla.locator("tbody tr")).toHaveCount(10);
    await expect(tabla.getByText("Vence hoy", { exact: true })).toBeVisible();
    await expect(tabla.getByText("Pedir oferta", { exact: true })).toHaveCount(10);
    await expect(page.getByText(`Versión ${APP_VERSION} · Actual`)).toBeVisible();
    await expect(page.getByText("Versión 5.33.0", { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("novedades.png"), fullPage: true });
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(tabla.locator("tbody tr")).toHaveCount(2);
    await expect(tabla.getByText("Aviso 11", { exact: true })).toBeVisible();
    expect(errores).toEqual([]);
});

test("novedades muestra solo la actual y pagina anteriores de cinco sin mezclar versiones", async ({ page }, testInfo) => {
    const { errores } = await preparar(page);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    await page.goto("/#/novedades");
    const versiones = page.locator(".news-releases");
    await expect(versiones.locator(".news-release")).toHaveCount(1);
    await expect(versiones.locator(".news-release")).toHaveAttribute("open", "");
    const boton = versiones.getByRole("button", { name: "Ver anteriores", exact: true });
    await expect(boton).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#news-history")).toHaveCount(0);
    await boton.click();
    const historial = page.getByRole("region", { name: "Actualizaciones anteriores", exact: true });
    const registros = NOVEDADES.slice(1);
    const paginas = Math.ceil(registros.length / 5);
    const vistas = [];
    for (let pagina = 1; pagina <= paginas; pagina++) {
        const esperadas = registros.slice((pagina - 1) * 5, pagina * 5).map(r => `Versión ${r.version}`);
        await expect(historial.locator(".news-release")).toHaveCount(esperadas.length);
        await expect(historial.locator("summary")).toHaveText(esperadas);
        await expect(historial.getByRole("status")).toContainText(`Página ${pagina} de ${paginas}`);
        vistas.push(...await historial.locator("summary").allTextContents());
        if (pagina === 1) {
            await expect(historial.getByRole("button", { name: "Anterior", exact: true })).toBeDisabled();
            await historial.locator("summary").first().click();
            await expect(historial.locator(".news-release ul").first()).toBeVisible();
            await page.screenshot({ path: testInfo.outputPath("novedades-historial.png"), fullPage: true });
        }
        if (pagina < paginas) await historial.getByRole("button", { name: "Siguiente", exact: true }).click();
    }
    expect(vistas).toEqual(registros.map(r => `Versión ${r.version}`));
    await expect(historial.getByRole("button", { name: "Siguiente", exact: true })).toBeDisabled();
    await expect(versiones.locator(":scope > .news-release summary")).toHaveText(`Versión ${APP_VERSION} · Actual`);
    await versiones.getByRole("button", { name: "Ocultar anteriores", exact: true }).click();
    await expect(historial).toHaveCount(0);
    await expect(versiones.locator(".news-release")).toHaveCount(1);
    await boton.click();
    await expect(historial.locator("summary")).toHaveText(registros.slice(0, 5).map(r => `Versión ${r.version}`));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errores).toEqual([]);
});

test("novedades publicas sin consultar vencimientos privados y logo de acceso navega", async ({ page }) => {
    const { errores } = await preparar(page);
    let consultas = 0;
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    await page.route("**/api/expiries/**", ruta => { consultas++; return ruta.fulfill({ status: 401, json: {} }); });
    await page.goto("/#/cuenta");
    await page.locator(".workspace-brand").click();
    await expect(page).toHaveURL(/#\/novedades$/);
    await expect(page.getByRole("heading", { name: "Actualizaciones de la aplicación" })).toBeVisible();
    await expect(page.getByText("Iniciá sesión para consultar los próximos vencimientos.", { exact: false })).toBeVisible();
    await expect(page.locator(".news-expiries")).toHaveCount(0);
    expect(consultas).toBe(0);
    expect(errores).toEqual([]);
});

test("novedades diferencia errores de lista vacia y permite actualizar", async ({ page }) => {
    const { errores } = await preparar(page);
    let fallo = true;
    await page.route("**/api/expiries/upcoming?*", ruta => ruta.fulfill(fallo
        ? { status: 503, json: { mensaje: "No se pudieron consultar las fechas." } }
        : { json: { productos: [], hoy: hoyVencimientos(), hasta: limiteProximo(hoyVencimientos(), 14), paginacion: { pagina: 1, limite: 10, total: 0, totalPaginas: 1 } } }));
    await page.goto("/#/novedades");
    await expect(page.getByRole("alert")).toHaveText("No se pudieron consultar las fechas.");
    await expect(page.getByText("No hay productos con vencimiento", { exact: false })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Actualizaciones de la aplicación" })).toBeVisible();
    fallo = false;
    await page.getByRole("button", { name: "Actualizar", exact: true }).click();
    await expect(page.getByText("No hay productos con vencimiento entre hoy y los próximos 14 días.")).toBeVisible();
    expect(errores).toEqual([]);
});

test("novedades sin base no muestra falsos totales y respeta tema oscuro", async ({ page }, testInfo) => {
    const { errores } = await preparar(page);
    let consultas = 0;
    await page.route("**/api/health", ruta => ruta.fulfill({ json: { estado: "activo", baseDeDatos: "desconectado" } }));
    await page.route("**/api/expiries/**", ruta => { consultas++; return ruta.fulfill({ status: 503, json: {} }); });
    await page.addInitScript(() => localStorage.setItem("pulsoTema", "dark"));
    await page.goto("/#/novedades");
    await expect(page.getByText("La conexión no está disponible.", { exact: false })).toBeVisible();
    await expect(page.locator("body")).toHaveClass(/theme-dark/);
    await expect(page.getByRole("button", { name: "Actualizar", exact: true })).toBeDisabled();
    expect(consultas).toBe(0);
    await page.screenshot({ path: testInfo.outputPath("novedades-sin-conexion.png"), fullPage: true });
    expect(errores).toEqual([]);
});

function comparacionPrueba() {
    const crear = (inicio, id, actual) => {
        const fechas = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${inicio}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10));
        const filas = Array.from({ length: 16 }, (_, i) => ({
            PLU: String(actual && i === 15 ? 99 : i).padStart(3, "0"), Producto: `Producto ${String(i).padStart(2, "0")}`,
            DTO: i % 2 ? "28" : "25", Departamento: i % 2 ? "PASTAS" : "PANADERIA", UnidadMedida: i % 2 ? "kg" : "uni",
            UniKg: actual ? 12 : 10, VentaTotal: actual ? 150 : 100,
            VentasPorFecha: Object.fromEntries(fechas.map(fecha => [fecha, { fecha, etiqueta: fecha, UniKg: (actual ? 12 : 10) / 7, VentaTotal: (actual ? 150 : 100) / 7 }]))
        }));
        return { _id: id, nombreArchivo: `Reporte ${id}`, periodo: { inicio, fin: fechas.at(-1), fechas }, productos: filas };
    };
    return calcularComparacion(crear("2026-11-02", "0", false), crear("2026-11-09", "104", true));
}

async function preparar(page, rol = "admin") {
    let persona = { id: "prueba", nombre: "Prueba", apellido: "Usuario", legajo: "123", rol, email: "prueba@example.test" };
    let negocio = { nombre: "Elaborados", rubro: "otro", configurado: false };
    const productos = Array.from({ length: 25 }, (_, i) => ({
        _id: (i + 1).toString(16).padStart(24, "0"), PLU: String(100 + i),
        Producto: `Producto ${String(i).padStart(2, "0")}`, DTO: "25", Departamento: "Panaderia",
        UnidadMedida: "uni", Categoria: "producto-final", Activo: true
    }));
    const historico = { ...productos[0], Producto: "Harina historica", UnidadMedida: "kg", Categoria: "materia-prima", CantidadContada: 12.5 };
    const balances = Array.from({ length: 45 }, (_, i) => ({ _id: String(i), fecha: "2026-06-25", tipo: "cierre", estado: "contado", productos: [{ ...historico }] }));
    const reportes = Array.from({ length: 105 }, (_, i) => ({ _id: String(i), nombreArchivo: `Reporte ${i}`, periodo: { inicio: "2026-06-15", fin: "2026-06-21" }, resumen: { productos: 1, ventaTotal: 1234 }, updatedAt: "2026-06-21T12:00:00Z" }));
    const guardados = [];
    const usuarios = [
        { _id: "507f1f77bcf86cd799439011", nombre: "Administrador", email: "admin@example.test", rol: "admin", estado: "aprobado", activo: true },
        { _id: "507f1f77bcf86cd799439013", nombre: "Operador", email: "operador@example.test", rol: "personal_linea", estado: "aprobado", activo: true }
    ];
    const actividad = Array.from({ length: 125 }, (_, i) => ({ _id: String(i), tipo: `login_${i}`, usuario: { email: "operador@example.test" }, createdAt: "2026-10-14T12:00:00Z" }));
    const accionesAdmin = { eliminaciones: 0, limpiezas: 0 };
    const errores = [];
    page.on("pageerror", error => errores.push(error.message));
    await page.route("https://res.cloudinary.com/**", ruta => ruta.abort());
    function paginar(registros, url, clave) {
        const limite = Number(url.searchParams.get("limite") || 10);
        const totalPaginas = Math.max(1, Math.ceil(registros.length / limite));
        const pagina = Math.min(Number(url.searchParams.get("pagina") || 1), totalPaginas);
        return { [clave]: registros.slice((pagina - 1) * limite, pagina * limite), paginacion: { pagina, limite, total: registros.length, totalPaginas } };
    }
    await page.route("**/api/**", async ruta => {
        const solicitud = ruta.request();
        const url = new URL(solicitud.url());
        const endpoint = url.pathname;
        let json = {}, status = 200;
        if (endpoint === "/api/health") json = { estado: "activo", baseDeDatos: "conectado" };
        else if (endpoint === "/api/auth/me" && solicitud.method() === "GET") json = { usuario: persona };
        else if (endpoint === "/api/auth/me" && solicitud.method() === "PATCH") {
            const { nombre, apellido, email, legajo, empresa, sucursal, sector } = solicitud.postDataJSON();
            persona = { ...persona, nombre, apellido, email, legajo, empresa, sucursal, sector };
            json = { usuario: persona, mensaje: "Tus datos se guardaron correctamente." };
        }
        else if (endpoint === "/api/business" && solicitud.method() === "GET") json = { negocio };
        else if (endpoint === "/api/business" && solicitud.method() === "PUT") {
            negocio = { ...solicitud.postDataJSON(), configurado: true };
            json = { negocio, mensaje: "Los datos de tu negocio se guardaron." };
        } else if (endpoint === "/api/admin/users" && solicitud.method() === "GET") json = { usuarios };
        else if (endpoint.startsWith("/api/admin/users/") && solicitud.method() === "DELETE") {
            const indice = usuarios.findIndex(item => item._id === endpoint.split("/").at(-1));
            usuarios.splice(indice, 1);
            accionesAdmin.eliminaciones += 1;
            json = { mensaje: "Usuario eliminado y sesiones cerradas." };
        } else if (endpoint === "/api/admin/activity" && solicitud.method() === "GET") json = paginar(actividad, url, "actividad");
        else if (endpoint === "/api/admin/activity" && solicitud.method() === "DELETE") {
            const eliminados = actividad.length;
            actividad.length = 0;
            accionesAdmin.limpiezas += 1;
            json = { mensaje: `Registros eliminados: ${eliminados}.`, eliminados };
        } else if (endpoint === "/api/catalog" && solicitud.method() === "GET") {
            const texto = (url.searchParams.get("busqueda") || "").toLowerCase();
            const categoria = url.searchParams.get("categoria");
            json = paginar(productos.filter(p => (!categoria || p.Categoria === categoria) && `${p.PLU} ${p.Producto} ${p.Departamento}`.toLowerCase().includes(texto)), url, "productos");
        } else if (endpoint === "/api/catalog" && solicitud.method() === "POST") {
            const datos = solicitud.postDataJSON();
            const indice = productos.findIndex(p => p._id === datos.id);
            if (productos.some(p => p.PLU === datos.PLU && p._id !== datos.id)) {
                status = 409; json = { mensaje: "El PLU ya pertenece a otro producto." };
            } else {
                productos[indice] = { ...productos[indice], ...datos };
                json = { producto: productos[indice], mensaje: "Producto guardado en inventario." };
            }
        } else if (endpoint === "/api/balances" && solicitud.method() === "GET") json = paginar(balances, url, "balances");
        else if (endpoint === "/api/balances" && solicitud.method() === "POST") {
            const datos = solicitud.postDataJSON(); guardados.push(datos);
            json = { balance: { ...datos, _id: datos.id || "nuevo" }, mensaje: "Balance guardado correctamente." };
        } else if (endpoint === "/api/reports") {
            const texto = (url.searchParams.get("busqueda") || "").toLowerCase();
            const desde = url.searchParams.get("desde"), hasta = url.searchParams.get("hasta");
            const accesibles = persona.rol === "personal_linea" ? reportes.slice(-1) : reportes;
            json = paginar(accesibles.filter(r => r.nombreArchivo.toLowerCase().includes(texto) && (!desde || r.periodo.fin >= desde) && (!hasta || r.periodo.inicio <= hasta)), url, "reportes");
        }
        else if (endpoint.startsWith("/api/reports/")) json = { reporte: { ...reportes[Number(endpoint.split("/").at(-1))], productos: [historico] } };
        else if (endpoint.endsWith("/sessions")) json = { sesiones: [] };
        else if (endpoint.endsWith("/activity")) json = { actividad: [] };
        await ruta.fulfill({ status, json });
    });
    return { guardados, errores, accionesAdmin };
}

test("acceso renovado conserva registro y recuperacion, logo nitido y ambos temas sin desbordar", async ({ page }, testInfo) => {
    const { errores } = await preparar(page);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    await page.addInitScript(() => localStorage.setItem("pulsoTema", "dark"));
    await page.goto("/#/cuenta");
    await expect(page.locator(".auth-access-panel form")).toBeVisible();
    for (const selector of [".workspace-brand img", ".sidebar-brand-logo"]) {
        await expect(page.locator(selector)).toHaveAttribute("src", "assets/images/pulso-de-ventas-mark.svg");
        await expect.poll(() => page.locator(selector).evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    }
    await expect(page.locator("body")).toHaveClass(/theme-dark/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("acceso-oscuro.png"), fullPage: true });
    await page.getByRole("button", { name: "Cambiar a tema claro", exact: true }).click();
    await expect(page.locator("body")).not.toHaveClass(/theme-dark/);
    await page.screenshot({ path: testInfo.outputPath("acceso-claro.png"), fullPage: true });
    await completarRegistro(page);
    await expect(page.getByLabel("Empresa", { exact: true })).toHaveValue("Mercado del Centro");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("registro-renovado.png"), fullPage: true });
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page.getByRole("button", { name: "Olvidé mi contraseña", exact: true }).click();
    await expect(page.getByLabel("Nueva contraseña", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar codigo al correo", exact: true })).toBeVisible();
    await expect(page.getByLabel("Codigo de recuperacion", { exact: true })).toBeVisible();
    await expect(page.getByText("Formulario de demostración.", { exact: false })).toHaveCount(0);
    expect(errores).toEqual([]);
});

async function navegar(page, vista) {
    const movil = await page.locator("#menuToggle").isVisible();
    if (movil) await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
    await page.locator(".sidebar-nav").getByRole("link", { name: vista, exact: true }).click();
    if (movil) await expect(page.locator("#menuToggle")).toHaveAttribute("aria-expanded", "false");
}

function planillaPrueba(tipo = "xlsx") {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([
        ["Departamento", "PLU", "Producto", "Unidades Venta", "$ Venta PVP"],
        ["25 PANADERIA", "100", "PAN COTO 1 UNI", 5, 2500],
        ["28 PASTAS PROPIAS", "200", "FIDEOS 1 KGM", 2.5, 6000]
    ]), "Ventas");
    return XLSX.write(libro, { type: "buffer", bookType: tipo });
}

function planillaConTotal() {
    const fechas = Array.from({ length: 7 }, (_, i) => `2026-11-${23 + i}`);
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([
        ["Departamento", "Grupo", "Producto", "", ...fechas.flatMap(fecha => [fecha, ""]), "Total", ""],
        ["", "", "", "", ...Array.from({ length: 8 }, () => ["Unidades Venta", "$ Venta PVP"]).flat()],
        ["023 PANADERIA", "PAN", 101, "PAN 1 UNI", ...Array.from({ length: 7 }, () => [1, 100]).flat(), 7, 700],
        ["028 PASTAS", "PASTA", 102, "PASTAS 1 KGM", ...Array.from({ length: 7 }, () => [0.5, 200]).flat(), 3.5, 1400]
    ]), "Ventas");
    return XLSX.write(libro, { type: "buffer", bookType: "ods" });
}

test("inicia sesion y abre inventario desde el menu", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    await page.route("**/api/auth/login", ruta => {
        expect(ruta.request().postDataJSON()).toMatchObject({ email: "prueba@example.test", password: "Prueba123!" });
        return ruta.fulfill({ json: { usuario: { id: "prueba", nombre: "Prueba", rol: "admin" }, mensaje: "Sesion iniciada" } });
    });
    await page.goto("/#/cuenta");
    await page.getByLabel("Correo", { exact: true }).fill("prueba@example.test");
    await page.getByLabel("Contraseña", { exact: true }).fill("Prueba123!");
    await expect(page.getByRole("button", { name: "Iniciar sesión", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await expect(page.getByRole("button", { name: "Cargar reporte" })).toBeVisible();
    await navegar(page, "Inventario");
    await expect(page.locator(".catalog-table tbody tr")).toHaveCount(10);
    expect(errores).toEqual([]);
});

async function completarRegistro(page) {
    await page.getByRole("button", { name: "Registrarse", exact: true }).click();
    for (const [label, valor] of [["Nombre", "Gabriel"], ["Apellido", "Prueba"], ["Empresa", "Mercado del Centro"], ["Sucursal", "Norte"], ["Sector", "Panadería"], ["Legajo", "00123"], ["Correo", "registro@example.test"]]) {
        await page.getByLabel(label, { exact: true }).fill(valor);
    }
    await page.getByLabel("Contraseña", { exact: true }).fill("Clave123!");
}

test("registro pide datos laborales y password fuerte, muestra Mi cuenta pendiente sin dar acceso protegido", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    let registros = 0;
    const protegidas = [];
    page.on("request", r => { if (/\/api\/auth\/(sessions|activity)/.test(new URL(r.url()).pathname)) protegidas.push(r.url()); });
    await page.route("**/api/auth/register", ruta => {
        registros++;
        const cuerpo = ruta.request().postDataJSON();
        expect(cuerpo).toMatchObject({ empresa: "Mercado del Centro", sucursal: "Norte", sector: "Panadería", legajo: "00123", password: "Clave123!" });
        return ruta.fulfill({ status: 201, json: { usuario: { ...cuerpo, id: "pendiente", password: undefined, rol: "personal_linea", estado: "pendiente" }, requiereAprobacion: true, recoveryCode: "codigo-prueba", mensaje: "Cuenta pendiente." } });
    });
    await page.goto("/#/cuenta"); await completarRegistro(page);
    await expect(page.locator("#password-requisitos")).toContainText("Mínimo 8 caracteres");
    await expect(page.getByLabel("Contraseña", { exact: true })).toHaveAttribute("aria-describedby", "password-requisitos");
    await page.getByLabel("Contraseña", { exact: true }).fill("solominuscula1");
    await page.getByRole("button", { name: "Solicitar cuenta", exact: true }).click();
    expect(registros).toBe(0);
    expect(await page.getByLabel("Contraseña", { exact: true }).evaluate(e => e.validity.patternMismatch)).toBe(true);
    await page.getByLabel("Contraseña", { exact: true }).fill("Clave123!");
    await page.getByLabel("Sector", { exact: true }).fill("");
    await page.getByRole("button", { name: "Solicitar cuenta", exact: true }).click(); expect(registros).toBe(0);
    await page.getByLabel("Sector", { exact: true }).fill("Panadería");
    await page.screenshot({ path: test.info().outputPath("registro-laboral.png"), fullPage: true, scale: "css" });
    await page.getByRole("button", { name: "Solicitar cuenta", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mi cuenta", exact: true })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Pendiente de aprobación");
    await expect(page.locator(".account-panel")).toContainText("Legajo: 00123");
    await expect(page.locator(".workspace-identity")).toContainText("Mercado del Centro");
    await expect(page.locator(".workspace-identity")).toContainText("Sucursal Norte · Panadería");
    await expect(page.locator(".sidebar-nav a[href='#/historial']")).toHaveCount(0);
    expect(protegidas).toEqual([]); expect(registros).toBe(1);
    await expect(page).toHaveURL(/#\/cuenta$/);
    await page.screenshot({ path: test.info().outputPath("mi-cuenta-pendiente.png"), fullPage: true, scale: "css" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "Ir a iniciar sesión", exact: true }).click();
    await expect(page.getByLabel("Contraseña", { exact: true })).toHaveValue("");
    expect(errores).toEqual([]);
});

test("registro inicial aprobado abre Mi cuenta y personaliza identidad sin modificar negocio global", async ({ page }) => {
    const { errores } = await preparar(page);
    let actual = null;
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: actual } }));
    await page.route("**/api/auth/register", ruta => {
        const { password, recoveryCode, ...datos } = ruta.request().postDataJSON();
        actual = { ...datos, id: "inicial", rol: "admin", estado: "aprobado" };
        return ruta.fulfill({ status: 201, json: { usuario: actual, recoveryCode: "codigo-inicial-prueba", requiereAprobacion: false, mensaje: "Cuenta creada." } });
    });
    await page.goto("/#/cuenta"); await completarRegistro(page);
    await page.getByRole("button", { name: "Solicitar cuenta", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mi cuenta", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/#\/cuenta$/);
    await expect(page.locator(".account-panel")).toContainText("Empresa: Mercado del Centro");
    await expect(page.locator(".recovery-code code")).toHaveText("codigo-inicial-prueba");
    await expect(page.locator(".business-name")).toHaveText("Mercado del Centro");
    await expect(page.locator(".business-details")).toHaveText("Sucursal Norte · Panadería");
    await page.reload();
    await expect(page.locator(".account-panel")).toContainText("Sucursal: Norte");
    await expect(page.locator(".recovery-code code")).toHaveCount(0);
    await expect(page).toHaveTitle(/Mercado del Centro.*Sucursal Norte.*Panadería/);
    await navegar(page, "Cargar ventas");
    await expect(page.locator(".app-hero-description")).toContainText("Mercado del Centro · Sucursal Norte · Panadería");
    await navegar(page, "Tu negocio");
    await expect(page.getByLabel("Nombre del comercio")).toHaveValue("Elaborados");
    expect(errores).toEqual([]);
});

test("cerrar sesion tras registrarse no deja visibles codigo ni datos de la cuenta anterior", async ({ page }) => {
    await preparar(page);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    await page.route("**/api/auth/register", ruta => {
        const { password, recoveryCode, ...datos } = ruta.request().postDataJSON();
        return ruta.fulfill({ status: 201, json: { usuario: { ...datos, id: "inicial", rol: "admin", estado: "aprobado" }, recoveryCode: "codigo-inicial-prueba", requiereAprobacion: false } });
    });
    await page.goto("/#/cuenta"); await completarRegistro(page);
    await page.getByRole("button", { name: "Solicitar cuenta", exact: true }).click();
    await expect(page.locator(".recovery-code code")).toHaveText("codigo-inicial-prueba");
    await page.getByRole("button", { name: "Cerrar sesion", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Iniciar sesión", exact: true })).toBeVisible();
    await expect(page.locator(".recovery-code code")).toHaveCount(0);
    await expect(page.getByLabel("Correo", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Contraseña", { exact: true })).toHaveValue("");
    await expect(page.locator(".workspace-topbar")).not.toContainText("Mercado del Centro");
});

test("registro fallido conserva campos y no presenta una cuenta como creada", async ({ page }) => {
    await preparar(page);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: null } }));
    await page.route("**/api/auth/register", ruta => ruta.fulfill({ status: 409, json: { mensaje: "Ya existe esa cuenta." } }));
    await page.goto("/#/cuenta"); await completarRegistro(page);
    await page.getByRole("button", { name: "Solicitar cuenta", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Ya existe esa cuenta");
    await expect(page.getByRole("heading", { name: "Mi cuenta", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Empresa", { exact: true })).toHaveValue("Mercado del Centro");
    await expect(page.getByRole("button", { name: "Solicitar cuenta", exact: true })).toBeEnabled();
});

test("mi cuenta permite editar los datos propios, cancelar y conservarlos al recargar", async ({ page }) => {
    const { errores } = await preparar(page, "personal_linea");
    await page.goto("/#/cuenta");
    await page.getByRole("button", { name: "Editar mis datos", exact: true }).click();
    await page.getByLabel("Nombre", { exact: true }).fill("Cambio sin guardar");
    await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await expect(page.locator(".account-panel")).toContainText("Prueba");
    await page.getByRole("button", { name: "Editar mis datos", exact: true }).click();
    await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Prueba");
    await page.getByLabel("Nombre", { exact: true }).fill("Gabriel");
    await page.getByLabel("Apellido", { exact: true }).fill("Villamayor");
    await page.getByLabel("Legajo", { exact: true }).fill("456");
    await page.getByLabel("Empresa", { exact: true }).fill("Comercio del barrio");
    await page.getByLabel("Sucursal", { exact: true }).fill("Centro");
    await page.getByLabel("Sector", { exact: true }).fill("Panadería");
    await page.getByLabel("Correo", { exact: true }).fill("nuevo@example.test");
    await expect(page.getByLabel("Contraseña actual para cambiar el correo")).toBeVisible();
    await page.getByLabel("Contraseña actual para cambiar el correo").fill("Prueba123!");
    await page.screenshot({ path: test.info().outputPath("editar-perfil.png"), fullPage: true, scale: "css" });
    await page.getByRole("button", { name: "Guardar mis datos", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("se guardaron");
    await expect(page.locator(".account-panel")).toContainText("nuevo@example.test");
    await page.reload();
    await expect(page.locator(".account-panel")).toContainText("Gabriel");
    await expect(page.locator(".account-panel")).toContainText("456");
    await expect(page.locator(".workspace-identity")).toContainText("Comercio del barrio");
    await expect(page.locator(".workspace-identity")).toContainText("Sucursal Centro · Panadería");
    await expect(page.locator(".business-name")).toHaveText("Comercio del barrio");
    await expect(page.locator(".business-details")).toHaveText("Sucursal Centro · Panadería");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errores).toEqual([]);
});

test("mi cuenta conserva los datos anteriores cuando falla el guardado", async ({ page }) => {
    await preparar(page);
    await page.route("**/api/auth/me", async ruta => {
        if (ruta.request().method() !== "PATCH") return ruta.fallback();
        await ruta.fulfill({ status: 409, json: { mensaje: "Ya existe una cuenta con ese correo." } });
    });
    await page.goto("/#/cuenta");
    await page.getByRole("button", { name: "Editar mis datos", exact: true }).click();
    await page.getByLabel("Correo", { exact: true }).fill("ocupado@example.test");
    await page.getByLabel("Empresa", { exact: true }).fill("Empresa prueba");
    await page.getByLabel("Sucursal", { exact: true }).fill("Centro");
    await page.getByLabel("Sector", { exact: true }).fill("Ventas");
    await page.getByLabel("Contraseña actual para cambiar el correo").fill("Prueba123!");
    await page.getByRole("button", { name: "Guardar mis datos", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Ya existe");
    await expect(page.locator(".account-panel")).toContainText("prueba@example.test");
    await expect(page.getByLabel("Contraseña actual para cambiar el correo")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Guardar mis datos", exact: true })).toBeEnabled();
});

test("configura el negocio, actualiza su identidad y persiste al recargar", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.goto("/#/negocio");
    await expect(page.getByLabel("Nombre del comercio")).toHaveValue("Elaborados");
    await expect(page.getByRole("button", { name: "Guardar cambios", exact: true })).toBeEnabled();
    await page.getByLabel("Nombre del comercio").fill("Almacén La Esquina");
    await page.getByLabel("Rubro", { exact: true }).selectOption("almacen");
    await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("se guardaron");
    await expect(page.locator(".business-name")).toHaveText("Almacén La Esquina");
    await expect(page.locator(".workspace-identity")).toContainText("Almacén La Esquina");
    await page.reload();
    await expect(page.getByLabel("Nombre del comercio")).toHaveValue("Almacén La Esquina");
    await expect(page.getByLabel("Rubro", { exact: true })).toHaveValue("almacen");
    // Safari movil no incluye todos los enlaces en Tab por defecto; se comprueba su activacion.
    if (test.info().project.name === "ios") await page.locator(".skip-link").focus();
    else await page.keyboard.press("Tab");
    await expect(page.locator(".skip-link")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#contenido")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("negocio-claro.png"), fullPage: true, scale: "css" });
    await page.getByRole("button", { name: "Cambiar a tema oscuro" }).click();
    await expect(page.locator("body")).toHaveClass(/theme-dark/);
    await page.screenshot({ path: test.info().outputPath("negocio-oscuro.png"), fullPage: true, scale: "css" });
    if (await page.locator("#menuToggle").isVisible()) {
        await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
        await expect(page.locator(".sidebar-nav").getByRole("link", { name: "Tu negocio", exact: true })).toBeVisible();
        await page.screenshot({ path: test.info().outputPath("menu-movil.png"), scale: "css" });
        await page.keyboard.press("Escape");
        await expect(page.locator("#menuToggle")).toHaveAttribute("aria-expanded", "false");
        await expect(page.locator("#menuToggle")).toBeFocused();
    }
    await navegar(page, "Inventario");
    await expect(page.locator(".catalog-table tbody tr")).toHaveCount(10);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("inventario-oscuro.png"), fullPage: true, scale: "css" });
    await navegar(page, "Cargar ventas");
    await page.getByRole("button", { name: "Cambiar a tema claro" }).click();
    await expect(page.locator("body")).toHaveClass(/theme-light/);
    await page.screenshot({ path: test.info().outputPath("carga-claro.png"), fullPage: true, scale: "css" });
    expect(errores).toEqual([]);
});

test("tu negocio rechaza nombre invalido y conserva la identidad cuando falla el guardado", async ({ page }) => {
    await preparar(page);
    await page.route("**/api/business", ruta => ruta.request().method() === "PUT"
        ? ruta.fulfill({ status: 500, json: { mensaje: "No se pudo guardar el negocio." } }) : ruta.fallback());
    await page.goto("/#/negocio");
    await expect(page.getByRole("button", { name: "Guardar cambios", exact: true })).toBeEnabled();
    await page.getByLabel("Nombre del comercio").fill("   ");
    await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("nombre de comercio");
    await page.getByLabel("Nombre del comercio").fill("Tienda Cambiada");
    await page.getByRole("button", { name: "Guardar cambios", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("No se pudo guardar");
    await expect(page.locator(".business-name")).toHaveText("Elaborados");
    await expect(page.getByText("Los datos de tu negocio se guardaron.", { exact: true })).toHaveCount(0);
});

test("fallo de lectura impide sobrescribir el negocio hasta reintentar", async ({ page }) => {
    await preparar(page);
    let fallar = true;
    await page.route("**/api/business", ruta => fallar
        ? ruta.fulfill({ status: 503, json: { mensaje: "Configuración temporalmente no disponible." } }) : ruta.fallback());
    await page.goto("/#/negocio");
    await expect(page.getByRole("alert")).toContainText("temporalmente");
    await expect(page.getByRole("button", { name: "Guardar cambios", exact: true })).toBeDisabled();
    fallar = false;
    await page.getByRole("button", { name: "Volver a intentar" }).click();
    await expect(page.getByRole("button", { name: "Guardar cambios", exact: true })).toBeEnabled();
});

test("gerente no tiene acceso de edicion a Tu negocio", async ({ page }) => {
    await preparar(page, "referente");
    await page.goto("/#/negocio");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await expect(page.locator(".sidebar-nav a[href='#/negocio']")).toHaveCount(0);
    await expect(page.getByLabel("Nombre del comercio")).toHaveCount(0);
});

test("admin elimina usuarios no admin y limpia la actividad paginada con confirmacion", async ({ page }) => {
    const { accionesAdmin, errores } = await preparar(page);
    await page.goto("/#/admin");
    await expect(page.locator(".admin-user")).toHaveCount(2);
    expect(await page.getByRole("combobox", { name: "Rol de Operador" }).locator("option").evaluateAll(opciones => opciones.map(o => o.value))).toEqual(["personal_linea", "referente", "postulante", "jefe"]);
    await expect(page.getByRole("button", { name: /^Eliminar usuario/ })).toHaveCount(1);
    const borrar = page.getByRole("button", { name: "Eliminar usuario operador@example.test", exact: true });
    page.once("dialog", dialogo => dialogo.dismiss());
    await borrar.click();
    expect(accionesAdmin.eliminaciones).toBe(0);
    page.once("dialog", dialogo => dialogo.accept());
    await borrar.click();
    await expect(page.locator(".admin-user")).toHaveCount(1);
    expect(accionesAdmin.eliminaciones).toBe(1);
    await expect(page.getByRole("button", { name: /^Eliminar usuario/ })).toHaveCount(0);
    const lista = page.locator(".admin-activity .activity-item");
    await expect(lista).toHaveCount(10);
    await page.locator(".admin-activity").getByRole("button", { name: "13", exact: true }).click();
    await expect(lista).toHaveCount(5);
    await expect(lista.first()).toContainText("login 120");
    const limpiar = page.getByRole("button", { name: "Limpiar registros", exact: true });
    page.once("dialog", dialogo => dialogo.dismiss());
    await limpiar.click();
    expect(accionesAdmin.limpiezas).toBe(0);
    page.once("dialog", dialogo => dialogo.accept());
    await limpiar.click();
    await expect(page.getByText("No hay registros de actividad.", { exact: true })).toBeVisible();
    await expect(limpiar).toBeDisabled();
    expect(accionesAdmin.limpiezas).toBe(1);
    expect(errores).toEqual([]);
    await page.screenshot({ path: test.info().outputPath("administracion.png"), fullPage: true, scale: "css" });
});

test("jefe no puede abrir administracion ni actividad de usuarios", async ({ page }) => {
    const { errores } = await preparar(page, "jefe");
    await page.goto("/#/admin");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await expect(page.locator(".admin-user")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Eliminar usuario/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Limpiar registros", exact: true })).toHaveCount(0);
    await expect(page.locator(".admin-activity .activity-item")).toHaveCount(0);
    expect(errores).toEqual([]);
});

test("inventario pagina, busca y corrige PLU sin duplicar ni sobrescribir", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.goto("/#/inventario");
    await expect(page.locator(".catalog-table tbody tr")).toHaveCount(10);
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(page.locator(".catalog-table tbody tr").first()).toContainText("110");
    await page.getByPlaceholder("Buscar por PLU, producto o departamento").fill("Producto 24");
    await expect(page.locator(".catalog-table tbody tr")).toHaveCount(1);
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await page.getByLabel("PLU", { exact: true }).fill("100");
    await page.getByRole("button", { name: "Guardar producto", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("ya pertenece");
    await page.getByLabel("PLU", { exact: true }).fill("999");
    await page.getByRole("button", { name: "Guardar producto", exact: true }).click();
    await expect(page.locator(".catalog-table tbody tr")).toHaveCount(1);
    await expect(page.locator(".catalog-table tbody tr")).toContainText("999");
    await expect(page.locator(".catalog-table tbody tr")).not.toContainText("124");
    expect(errores).toEqual([]);
});

test("balance recupera el historial antiguo, conserva kg y valida cantidades", async ({ page }) => {
    const { guardados, errores } = await preparar(page);
    await page.goto("/#/balance");
    await expect(page.locator(".balance-table tbody tr")).toHaveCount(10);
    const historial = page.locator(".balance-page > .table-pagination").last();
    await historial.getByRole("button", { name: "5", exact: true }).click();
    await expect(page.locator(".balance-history-item")).toHaveCount(5);
    await page.locator(".balance-history-item").first().getByRole("button", { name: "Abrir", exact: true }).click();
    await expect(page.locator(".balance-table tbody tr")).toHaveCount(1);
    await expect(page.locator(".balance-table tbody tr")).toContainText("KG");
    const cantidad = page.getByLabel("Cantidad contada de Harina historica");
    await cantidad.fill("abc");
    await expect(cantidad).toHaveAttribute("aria-invalid", "true");
    await page.getByRole("button", { name: "Guardar balance", exact: true }).click();
    await expect(page.locator(".balance-message")).toContainText("PLU 100");
    expect(guardados).toHaveLength(0);
    await cantidad.fill("1,5");
    await page.getByRole("button", { name: "Guardar balance", exact: true }).click();
    await expect(page.locator(".balance-message")).toContainText("guardado correctamente");
    expect(guardados[0].productos[0]).toMatchObject({ UnidadMedida: "kg", Categoria: "materia-prima", CantidadContada: 1.5 });
    expect(errores).toEqual([]);
});

test("selecciona reportes entre paginas y compara total, departamentos y productos", async ({ page }) => {
    const { errores } = await preparar(page, "referente");
    await page.route("**/api/reports/compare?**", ruta => {
        const url = new URL(ruta.request().url());
        expect(url.searchParams.get("base")).toBe("0");
        expect(url.searchParams.get("comparado")).toBe("104");
        return ruta.fulfill({ json: { comparacion: comparacionPrueba() } });
    });
    await page.goto("/#/reportes");
    await expect(page.getByRole("button", { name: "Comparar reportes", exact: true })).toBeDisabled();
    const primera = page.locator(".report-item").first();
    await primera.getByRole("button", { name: "Usar como base", exact: true }).click();
    await expect(primera.getByRole("button", { name: "Usar para comparar", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "11", exact: true }).click();
    await expect(page.locator(".report-item")).toHaveCount(5);
    await page.locator(".report-item").last().getByRole("button", { name: "Usar para comparar", exact: true }).click();
    await page.getByRole("button", { name: "Comparar reportes", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Comparación de semanas", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Comparación general", exact: true })).toContainText("+50 %");
    await expect(page.getByRole("region", { name: "Comparación por departamento", exact: true }).locator("tbody")).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: test.info().outputPath("comparacion-claro.png"), fullPage: true, scale: "css" });
    await page.getByRole("button", { name: "Cambiar a tema oscuro", exact: true }).click();
    await page.getByRole("button", { name: "Productos", exact: true }).click();
    const tabla = page.getByRole("region", { name: "Comparación por producto", exact: true });
    await expect(tabla.locator("tbody")).toHaveCount(15);
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(tabla.locator("tbody")).toHaveCount(2);
    await page.getByLabel("Presencia del producto", { exact: true }).selectOption("solo-comparado");
    await expect(tabla.locator("tbody")).toHaveCount(1);
    await expect(tabla).toContainText("Sin base de comparación");
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); });
    await page.screenshot({ path: test.info().outputPath("comparacion-oscuro.png"), fullPage: true, scale: "css" });
    if (await page.locator("#menuToggle").isVisible()) {
        expect(await tabla.evaluate(elemento => { elemento.scrollLeft = 100; return elemento.scrollLeft; })).toBeGreaterThan(0);
    }
    await page.getByRole("button", { name: "Volver a reportes", exact: true }).click();
    await expect(page.getByRole("region", { name: "Selección de semanas", exact: true })).toContainText("Reporte 104");
    await page.getByRole("button", { name: "Quitar semana base", exact: true }).click();
    await expect(page.getByRole("button", { name: "Comparar reportes", exact: true })).toBeDisabled();
    expect(errores).toEqual([]);
});

test("un error al comparar conserva la seleccion y permite reintentar sin mostrar resultados viejos", async ({ page }) => {
    await preparar(page);
    let fallo = true;
    await page.route("**/api/reports/compare?**", ruta => ruta.fulfill(fallo
        ? { status: 422, json: { mensaje: "El reporte base no tiene un período válido." } }
        : { json: { comparacion: { ...comparacionPrueba(), advertencias: ["El reporte base no acredita una semana completa."] } } }));
    await page.goto("/#/reportes");
    await page.locator(".report-item").nth(0).getByRole("button", { name: "Usar como base", exact: true }).click();
    await page.locator(".report-item").nth(1).getByRole("button", { name: "Usar para comparar", exact: true }).click();
    await page.getByRole("button", { name: "Comparar reportes", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("no tiene un período válido");
    await expect(page.getByRole("heading", { name: "Comparación de semanas", exact: true })).toHaveCount(0);
    fallo = false;
    await page.getByRole("button", { name: "Comparar reportes", exact: true }).click();
    await expect(page.getByRole("region", { name: "Advertencias de comparación", exact: true })).toContainText("semana completa");
});

test("operador no puede acceder a la seleccion de reportes para comparar", async ({ page }) => {
    await preparar(page, "personal_linea");
    await page.goto("/#/reportes");
    await expect(page.getByRole("heading", { name: "Acceso restringido", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Comparar reportes", exact: true })).toHaveCount(0);
});

test("historial filtra por nombre y periodo y muestra el detalle historico sin mezclar medidas", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.goto("/#/reportes");
    await page.getByLabel("Nombre del archivo", { exact: true }).fill("Reporte 104");
    await page.getByLabel("Desde", { exact: true }).fill("2026-06-15");
    await page.getByLabel("Hasta", { exact: true }).fill("2026-06-21");
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.locator(".report-item")).toHaveCount(1);
    await expect(page.locator(".report-item")).toContainText("Autor no registrado");
    await page.screenshot({ path: test.info().outputPath("historial-reportes.png"), fullPage: true, scale: "css" });
    await page.getByRole("button", { name: "Ver detalle", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Reporte 104", exact: true })).toBeVisible();
    await expect(page.locator(".report-totals")).toContainText("Kilogramos");
    await expect(page.locator(".report-detail-table tbody tr")).toContainText("KG");
    await page.getByRole("button", { name: "Volver", exact: true }).click();
    await expect(page.getByLabel("Nombre del archivo", { exact: true })).toHaveValue("Reporte 104");
    await page.getByRole("button", { name: "Limpiar", exact: true }).click();
    await expect(page.locator(".report-item")).toHaveCount(10);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errores).toEqual([]);
});

test("historial diferencia un fallo de carga de una lista vacia y permite reintentar", async ({ page }) => {
    await preparar(page);
    let fallo = true;
    await page.route("**/api/reports?**", async ruta => {
        if (!fallo) return ruta.fallback();
        return ruta.fulfill({ status: 503, json: { mensaje: "Historial no disponible" } });
    });
    await page.goto("/#/reportes");
    await expect(page.getByRole("alert")).toContainText("Historial no disponible");
    await expect(page.getByText("No hay reportes que coincidan con la búsqueda.", { exact: true })).toHaveCount(0);
    fallo = false;
    await page.getByRole("button", { name: "Volver a intentar", exact: true }).click();
    await expect(page.locator(".report-item")).toHaveCount(10);
});

test("guardado informa un duplicado y luego un conflicto sin afirmar que sobrescribio el reporte", async ({ page }) => {
    await preparar(page);
    let conflicto = false;
    await page.route("**/api/reports", ruta => ruta.fulfill(conflicto
        ? { status: 409, json: { mensaje: "Ya existe un reporte para ese período. El histórico no se modificó; cambiar el nombre no permite duplicarlo." } }
        : { json: { duplicado: true, mensaje: "Este reporte ya estaba guardado. Se conservó el original sin duplicarlo." } }));
    await page.goto("/#/carga");
    await page.locator("#archivo").setInputFiles({ name: "Ventas.ods", mimeType: "application/vnd.oasis.opendocument.spreadsheet", buffer: planillaConTotal() });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await navegar(page, "Cargar ventas");
    await page.getByRole("button", { name: "Guardar reporte", exact: true }).click();
    await expect(page.locator(".storage-message.success")).toContainText("sin duplicarlo");
    conflicto = true;
    await page.getByRole("button", { name: "Guardar reporte", exact: true }).click();
    await expect(page.locator(".storage-message.error")).toContainText("no se modificó");
    await expect(page.locator(".storage-message.success")).toHaveCount(0);
    await expect(page.locator(".storage-message.error")).toContainText("cambiar el nombre no permite duplicarlo");
});

test("reportes permite abrir registros posteriores al numero 100", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.goto("/#/reportes");
    await expect(page.locator(".report-item")).toHaveCount(10);
    await page.getByRole("button", { name: "11", exact: true }).click();
    await expect(page.locator(".report-item")).toHaveCount(5);
    await page.locator(".report-item").first().getByRole("button", { name: "Ver detalle" }).click();
    await expect(page.getByRole("heading", { name: "Reporte 100", exact: true })).toBeVisible();
    expect(errores).toEqual([]);
});

test("personal de linea no abre inventario pero si el historial por la direccion antigua", async ({ page }) => {
    await preparar(page, "personal_linea");
    await page.goto("/#/inventario");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await page.goto("/#/ranking");
    await expect(page.getByRole("heading", { name: "Historial de ventas", exact: true })).toBeVisible();
});

test("ODS con detalle y total semanal no duplica ventas y la siguiente carga reemplaza la anterior", async ({ page }) => {
    await preparar(page);
    await page.goto("/#/carga");
    await page.waitForFunction(() => Boolean(window.XLSX));
    await page.locator("#archivo").setInputFiles({ name: "semanal.ods", mimeType: "application/vnd.oasis.opendocument.spreadsheet", buffer: planillaConTotal() });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator(".summary-table tbody tr").nth(0)).toContainText("700,00");
    await expect(page.locator(".summary-table tbody tr").nth(1)).toContainText("1.400,00");
    await navegar(page, "Cargar ventas");
    await page.locator("#archivo").setInputFiles({ name: "siguiente.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: planillaPrueba() });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator(".summary-table tbody tr").nth(0)).toContainText("2.500,00");
    await expect(page.locator(".summary-table tbody tr").nth(1)).toContainText("6.000,00");
});

test("una lectura anterior lenta no reemplaza la ultima planilla generada", async ({ page }) => {
    await preparar(page);
    await page.addInitScript(() => {
        const Original = window.FileReader;
        window.FileReader = class extends Original {
            readAsArrayBuffer(archivo) {
                setTimeout(() => super.readAsArrayBuffer(archivo), archivo.name === "anterior.ods" ? 3000 : 0);
            }
        };
    });
    await page.goto("/#/carga");
    await page.waitForFunction(() => Boolean(window.XLSX));
    await page.locator("#archivo").setInputFiles({ name: "anterior.ods", mimeType: "application/vnd.oasis.opendocument.spreadsheet", buffer: planillaConTotal() });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await page.locator("#archivo").setInputFiles({ name: "ultima.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: planillaPrueba() });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator(".summary-table tbody tr").nth(0)).toContainText("2.500,00");
    await page.waitForTimeout(3200);
    await expect(page.locator(".summary-table tbody tr").nth(0)).toContainText("2.500,00");
    await expect(page.locator(".summary-table tbody tr").nth(1)).toContainText("6.000,00");
});

test("ODS real de referencia coincide con sus totales y no se mezcla con historicos abiertos", async ({ page }) => {
    test.skip(!process.env.PULSO_ODS_FIXTURE, "Requiere un ODS privado de referencia proporcionado explícitamente.");
    const contenido = await readFile(process.env.PULSO_ODS_FIXTURE);
    const libro = XLSX.read(contenido, { type: "buffer" });
    const fuente = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1, defval: "" });
    const encabezado = fuente.find(fila => fila[0] === "Departamento" && fila[1] === "Grupo");
    expect(encabezado).toBeTruthy();
    const total = encabezado.indexOf("Total");
    expect(total).toBeGreaterThan(3);
    // Control independiente: columnas Total del ODS, no sumas del parser de la app.
    const controles = fuente.filter(fila => typeof fila[2] === "number" && typeof fila[3] === "string").map(fila => ({
        PLU: String(fila[2]), Producto: fila[3], UniKg: fila[total], VentaTotal: fila[total + 1]
    }));
    expect(controles.length).toBeGreaterThan(0);
    const esperados = calcularTotalesUniKg(controles);
    const { errores } = await preparar(page);
    await page.route("**/api/reports/0", ruta => ruta.fulfill({ json: { reporte: {
        _id: "0", nombreArchivo: "Historico independiente", productos: [{ PLU: "999999", Producto: "OTRO PRODUCTO 1 UNI", UniKg: 999999, VentaTotal: 999999999 }]
    } } }));
    await page.goto("/#/reportes");
    await page.locator(".report-item").first().getByRole("button", { name: "Ver detalle", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Historico independiente", exact: true })).toBeVisible();
    await navegar(page, "Cargar ventas");
    await page.waitForFunction(() => Boolean(window.XLSX));
    await page.locator("#archivo").setInputFiles({
        name: basename(process.env.PULSO_ODS_FIXTURE), mimeType: "application/vnd.oasis.opendocument.spreadsheet",
        buffer: contenido
    });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    const totales = page.locator(".summary-table tbody tr");
    for (const [indice, medida] of ["uni", "kg"].entries()) {
        await expect(totales.nth(indice).locator("td").nth(1)).toHaveText(formatearUniKgPorTipo(medida, esperados[medida].uniKg));
        await expect(totales.nth(indice).locator("td").nth(2)).toHaveText(formatoMoneda.format(esperados[medida].ventaTotal));
    }
    const control = controles[0];
    await page.getByPlaceholder("Filtrar ranking", { exact: true }).fill(control.PLU);
    const fila = page.locator(".ranking-table table:not(.summary-table) tbody tr");
    await expect(fila).toHaveCount(1);
    await expect(fila.locator("td").first()).toHaveText(control.PLU);
    await expect(fila.locator("td").nth(3)).toHaveText(formatoMoneda.format(control.VentaTotal));
    await page.getByPlaceholder("Filtrar ranking", { exact: true }).fill("");
    await page.getByRole("button", { name: "Cambiar a tema oscuro", exact: true }).click();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.screenshot({ path: test.info().outputPath("ventas-ods-corregido.png"), fullPage: true, scale: "css" });
    expect(errores).toEqual([]);
});

test("carga Excel, muestra ranking y graficos y navega con el menu movil", async ({ page }) => {
    const { errores } = await preparar(page);
    await page.goto("/#/carga");
    await page.waitForFunction(() => Boolean(window.XLSX));
    await page.locator("#archivo").setInputFiles({ name: "prueba.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: planillaPrueba() });
    await page.getByRole("button", { name: "Cargar reporte" }).click();
    await expect(page.getByRole("heading", { name: "Ventas de productos", exact: true })).toBeVisible();
    await expect(page.locator("tbody").filter({ hasText: "PAN COTO" }).first()).toContainText("2.500");
    if (await page.locator("#menuToggle").isVisible()) await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
    await page.locator(".sidebar-dropdown summary").click();
    await page.locator(".sidebar-subnav").getByRole("link", { name: "PANADERIA", exact: true }).click();
    await expect(page.getByRole("heading", { name: "PANADERIA", exact: true })).toBeVisible();
    await navegar(page, "Gráficos por departamento");
    await page.getByRole("button", { name: "Archivo cargado", exact: true }).click();
    await expect(page.locator(".department-bar-row")).toHaveCount(2);
    await page.getByRole("button", { name: "Cambiar a tema oscuro" }).click();
    await expect(page.locator("body")).toHaveClass(/theme-dark/);
    await expect(page.locator("body")).toHaveCSS("color-scheme", "dark");
    await expect(page.locator(".footer-brand-name")).toHaveText("VillamayorLabs");
    await expect(page.getByLabel("Métrica del gráfico")).toHaveCount(0);
    await expect(page.locator(".department-bar-row")).toHaveCount(2);
    await expect(page.locator(".department-bar-row").first()).toContainText("6.000");
    expect(errores).toEqual([]);
    await page.screenshot({ path: test.info().outputPath("graficos.png"), fullPage: true, scale: "css" });
});

test("cargar ventas abre un reporte paginado y buscado sin archivo, conserva fechas y no vuelve a guardarlo", async ({ page }) => {
    const { errores } = await preparar(page, "referente");
    const fuente = { ...reportesGraficos()[0], nombreArchivo: "Reporte 100", productos: [
        { PLU: "00100", Producto: "PAN GUARDADO 1 UNI", DTO: "25", Departamento: "PANADERIA", UnidadMedida: "uni", UniKg: 7, VentaTotal: 700,
            VentasPorFecha: Object.fromEntries(["2026-11-23", "2026-11-24"].map((fecha, i) => [fecha, { fecha, etiqueta: fecha, UniKg: i ? 5 : 2, VentaTotal: i ? 500 : 200 }])) }
    ] };
    const guardados = [];
    page.on("request", r => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/reports") guardados.push(r); });
    await page.route("**/api/reports/100", ruta => ruta.fulfill({ json: { reporte: fuente } }));
    await page.goto("/#/carga");
    await page.getByRole("button", { name: "Reporte guardado", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Reporte guardado", exact: true }).locator("option")).toHaveCount(10);
    await page.getByRole("button", { name: "11", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Reporte guardado", exact: true }).locator("option")).toHaveCount(5);
    await page.getByLabel("Buscar reporte guardado").fill("Reporte 100");
    await page.locator(".saved-report-search").getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.getByRole("combobox", { name: "Reporte guardado", exact: true }).locator("option")).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath("cargar-guardado.png"), fullPage: true, scale: "css" });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Ventas de productos", exact: true })).toBeVisible();
    await expect(page.locator(".ranking-table table:not(.summary-table) tbody")).toContainText("PAN GUARDADO");
    await expect(page.locator(".ranking-table table:not(.summary-table) tbody")).toContainText("700,00");
    await page.getByLabel("Elegir fecha de ventas").selectOption("2026-11-23");
    await expect(page.locator(".ranking-table table:not(.summary-table) tbody")).toContainText("200,00");
    await navegar(page, "Cargar ventas");
    await expect(page.getByRole("status").filter({ hasText: "Reporte activo:" })).toContainText("Reporte 100");
    await expect(page.getByRole("button", { name: "Guardar reporte", exact: true })).toHaveCount(0);
    expect(guardados).toHaveLength(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errores).toEqual([]);
});

test("cargar guardado permite reintentar listado y detalle fallidos sin mostrar datos anteriores", async ({ page }) => {
    const { errores } = await preparar(page);
    let falloListado = true, falloDetalle = true;
    await page.route("**/api/reports?**", ruta => falloListado ? ruta.fulfill({ status: 503, json: { mensaje: "Historial temporalmente no disponible." } }) : ruta.fallback());
    await page.route("**/api/reports/0", ruta => ruta.fulfill(falloDetalle ? { status: 404, json: { mensaje: "El reporte ya no existe." } } : { json: { reporte: { _id: "0", nombreArchivo: "Guardado", productos: [{ PLU: "1", Producto: "PAN GUARDADO 1 UNI", UniKg: 1, VentaTotal: 300 }] } } }));
    await page.goto("/#/carga");
    await page.getByRole("button", { name: "Reporte guardado", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("Historial temporalmente");
    falloListado = false;
    await page.getByRole("button", { name: "Reintentar historial" }).click();
    await expect(page.getByRole("button", { name: "Cargar reporte", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator("#mensaje")).toContainText("El reporte ya no existe");
    await expect(page).toHaveURL(/#\/carga$/);
    falloDetalle = false;
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator(".ranking-table table:not(.summary-table) tbody")).toContainText("300,00");
    expect(errores).toEqual([]);
});

test("una apertura guardada lenta no reemplaza la nueva carga local y los roles sin lectura no ven el selector", async ({ page }) => {
    const { errores } = await preparar(page);
    let liberar, iniciada;
    const pendiente = new Promise(resolve => { liberar = resolve; });
    const solicitud = new Promise(resolve => { iniciada = resolve; });
    await page.route("**/api/reports/0", async ruta => {
        iniciada(); await pendiente;
        await ruta.fulfill({ json: { reporte: { _id: "0", nombreArchivo: "Lento", productos: [{ PLU: "999", Producto: "NO MOSTRAR 1 UNI", UniKg: 999, VentaTotal: 999999 }] } } });
    });
    await page.goto("/#/carga");
    await page.getByRole("button", { name: "Reporte guardado", exact: true }).click();
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await solicitud;
    await page.getByRole("button", { name: "Archivo local", exact: true }).click();
    await page.locator("#archivo").setInputFiles({ name: "local.xlsx", buffer: planillaPrueba(), mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator(".ranking-table table:not(.summary-table) tbody")).toContainText("PAN COTO");
    const completada = page.waitForResponse("**/api/reports/0"); liberar(); await completada;
    await navegar(page, "Cargar ventas");
    await expect(page.getByRole("button", { name: "Guardar reporte", exact: true })).toBeVisible();
    await navegar(page, "Historial de ventas");
    await expect(page.locator(".ranking-table table:not(.summary-table) tbody")).not.toContainText("NO MOSTRAR");
    expect(errores).toEqual([]);
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: { id: "personal_linea", rol: "personal_linea" } } }));
    await page.goto("/#/carga"); await page.reload();
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reporte guardado", exact: true })).toHaveCount(0);
});

test("historial de linea carga solo el periodo cercano y muestra ventas por departamento sin archivo local", async ({ page }) => {
    const { errores } = await preparar(page, "personal_linea");
    const reporte = { _id: "104", nombreArchivo: "Ultimo reporte", productos: [
        { PLU: "001", Producto: "PAN ULTIMO 1 UNI", DTO: "25", Departamento: "PANADERIA", UniKg: 2, VentaTotal: 900,
            VentasPorFecha: {
                "2026-12-01": { fecha: "2026-12-01", etiqueta: "01/12/2026", UniKg: 2, VentaTotal: 900 },
                "2026-12-02": { fecha: "2026-12-02", etiqueta: "02/12/2026", UniKg: 0, VentaTotal: 0 }
            } }
    ] };
    await page.route("**/api/reports/104", ruta => ruta.fulfill({ json: { reporte } }));
    await page.goto("/#/historial");
    await expect(page.getByRole("combobox", { name: "Reporte más cercano a hoy", exact: true }).locator("option")).toHaveCount(1);
    await expect(page.getByLabel("Buscar reporte guardado")).toHaveCount(0);
    await page.getByRole("button", { name: "Cargar reporte", exact: true }).click();
    await expect(page.locator(".history-departments tbody")).toContainText("PANADERIA");
    await expect(page.locator(".history-departments tbody")).toContainText("900,00");
    await expect(page.locator(".history-active-report")).toContainText("Ultimo reporte");
    await page.getByLabel("Elegir fecha de ventas").selectOption("2026-12-02");
    await expect(page.getByText("No hay ventas registradas para la fecha seleccionada.", { exact: true })).toBeVisible();
    await page.getByLabel("Elegir fecha de ventas").selectOption("2026-12-01");
    await expect(page.locator(".history-departments tbody")).toContainText("900,00");
    await page.locator(".history-departments").getByRole("link", { name: "Ver productos" }).click();
    await expect(page.getByRole("heading", { name: "PANADERIA", exact: true })).toBeVisible();
    await expect(page.locator(".dto-table")).toContainText("PAN ULTIMO");
    await navegar(page, "Historial de ventas");
    await page.screenshot({ path: test.info().outputPath("historial-linea.png"), fullPage: true, scale: "css" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errores).toEqual([]);
});

for (const rol of ["personal_linea", "referente", "postulante", "jefe", "admin"]) {
    test("menu y acceso directo respetan el rol " + rol, async ({ page }) => {
        const { errores } = await preparar(page, rol);
        await page.goto("/#/historial");
        const nav = page.locator(".sidebar-nav");
        if (await page.locator("#menuToggle").isVisible()) await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
        const accesos = {
            "Cargar ventas": rol !== "personal_linea", "Historial de ventas": true,
            "Gráficos por departamento": rol !== "personal_linea", "Reportes guardados": rol !== "personal_linea",
            "Balance": ["postulante", "jefe", "admin"].includes(rol), "Inventario": ["postulante", "jefe", "admin"].includes(rol),
            "Tu negocio": ["jefe", "admin"].includes(rol), "Control de vencimientos": true, "Administrar usuarios": rol === "admin"
        };
        for (const [name, permitido] of Object.entries(accesos)) await expect(nav.getByRole("link", { name, exact: true })).toHaveCount(permitido ? 1 : 0);
        if (await page.locator("#menuToggle").isVisible()) await page.keyboard.press("Escape");
        if (["postulante", "jefe"].includes(rol)) {
            await page.goto("/#/inventario"); await expect(page.locator(".catalog-table tbody tr")).toHaveCount(10);
            await page.goto("/#/balance"); await expect(page.getByRole("heading", { name: "Acceso restringido" })).toHaveCount(0);
        }
        if (rol !== "admin") {
            await page.goto("/#/admin"); await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
        }
        expect(errores).toEqual([]);
    });
}

function planillaVencimientos() {
    const libro = XLSX.utils.book_new();
    const filas = Array.from({ length: 12 }, (_, i) => [String(100 + i), "GALLETAS TERCEROS " + String(i).padStart(2, "0")]);
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["PLU", "Descripción"], ...filas]), "Lista");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["PLU", "Descripción", "Depto"], [200, "OTRO DEPARTAMENTO", 28]]), "No permitida");
    return { name: "lista.ods.xls", mimeType: "application/vnd.ms-excel", buffer: XLSX.write(libro, { type: "buffer", bookType: "xls" }) };
}

async function prepararVencimientos(page, rol = "admin", iniciales = 0) {
    const contexto = await preparar(page, rol);
    const productos = Array.from({ length: iniciales }, (_, i) => ({ _id: (i + 1).toString(16).padStart(24, "0"), PLU: String(100 + i), Producto: "GALLETAS TERCEROS " + String(i).padStart(2, "0"), DTO: "25", fechaVencimiento: "", revision: 0 }));
    const controles = { importaciones: 0, ediciones: 0, falloListado: false, conflicto: false };
    await page.route("**/api/expiries**", async ruta => {
        const req = ruta.request(), url = new URL(req.url()), hoy = hoyVencimientos();
        if (req.method() === "GET") {
            if (controles.falloListado) return ruta.fulfill({ status: 503, json: { mensaje: "Vencimientos temporalmente no disponibles." } });
            const texto = (url.searchParams.get("busqueda") || "").toLowerCase(), estado = url.searchParams.get("estado");
            const filas = productos.filter(p => (p.PLU + " " + p.Producto).toLowerCase().includes(texto) && (!estado || (estado === "sin-fecha" ? !p.fechaVencimiento : estado === "hoy" ? p.fechaVencimiento === hoy : estado === "vencido" ? p.fechaVencimiento && p.fechaVencimiento < hoy : estado === "proximo" ? p.fechaVencimiento > hoy && p.fechaVencimiento <= limiteProximo(hoy) : p.fechaVencimiento > limiteProximo(hoy))));
            const totalPaginas = Math.max(1, Math.ceil(filas.length / 10)), pagina = Math.min(Number(url.searchParams.get("pagina") || 1), totalPaginas);
            return ruta.fulfill({ json: { hoy, productos: filas.slice((pagina - 1) * 10, pagina * 10), paginacion: { pagina, totalPaginas, total: filas.length, limite: 10 } } });
        }
        if (url.pathname.endsWith("/import")) {
            const recibidos = req.postDataJSON().productos; let creados = 0;
            for (const p of recibidos) if (!productos.some(f => f.PLU === p.PLU)) { productos.push({ ...p, _id: (productos.length + 1).toString(16).padStart(24, "0"), fechaVencimiento: "", revision: 0 }); creados++; }
            controles.importaciones++;
            return ruta.fulfill({ json: { mensaje: `${creados} productos agregados; ${recibidos.length - creados} conservados.`, resultado: { creados } } });
        }
        const datos = req.postDataJSON();
        expect(Object.keys(datos).sort()).toEqual(["fechaVencimiento", "revision"]);
        controles.ediciones++;
        if (controles.conflicto) return ruta.fulfill({ status: 409, json: { mensaje: "Otro dispositivo modificó este producto. Recargá la lista." } });
        const p = productos.find(p => p._id === url.pathname.split("/").at(-1));
        p.fechaVencimiento = datos.fechaVencimiento; p.revision++;
        return ruta.fulfill({ json: { producto: p, mensaje: "Fecha de vencimiento guardada." } });
    });
    return { ...contexto, productos, controles };
}

test("vencimientos importa lista XLS, pagina, guarda y reabre fecha sin que reimportar la borre", async ({ page }) => {
    const { errores, productos, controles } = await prepararVencimientos(page);
    await page.goto("/#/carga"); await navegar(page, "Control de vencimientos");
    await page.locator(".expiry-import summary").click();
    await page.getByLabel("Archivo de productos").setInputFiles(planillaVencimientos());
    await expect(page.locator(".expiry-import-preview")).toContainText("12 productos");
    await page.getByLabel("Hoja de productos").selectOption("No permitida");
    await expect(page.getByRole("alert")).toContainText("departamento 25");
    await expect(page.getByRole("button", { name: "Importar productos", exact: true })).toHaveCount(0);
    await page.getByLabel("Hoja de productos").selectOption("Lista");
    await page.getByRole("button", { name: "Importar productos", exact: true }).click();
    await expect(page.locator(".expiry-table tbody tr")).toHaveCount(10);
    await page.getByRole("button", { name: "Siguiente", exact: true }).click();
    await expect(page.locator(".expiry-table tbody tr")).toHaveCount(2);
    await page.getByRole("button", { name: "Anterior", exact: true }).click();
    await page.getByRole("button", { name: "Editar vencimiento de 100", exact: true }).click();
    await page.getByLabel("Fecha de vencimiento", { exact: true }).fill("2027-02-12");
    await page.getByRole("button", { name: "Guardar vencimiento", exact: true }).click();
    await expect(page.locator(".expiry-table tbody tr").first()).toContainText("12/02/2027");
    await page.getByLabel("Archivo de productos").setInputFiles(planillaVencimientos());
    await page.getByRole("button", { name: "Importar productos", exact: true }).click();
    await expect(page.locator(".expiry-table tbody tr").first()).toContainText("12/02/2027");
    expect(productos).toHaveLength(12); expect(controles.importaciones).toBe(2);
    await page.getByLabel("Buscar producto", { exact: true }).fill("100");
    await page.locator(".expiry-filters").getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(page.locator(".expiry-table tbody tr")).toHaveCount(1);
    await page.getByRole("button", { name: "Cambiar a tema oscuro" }).click();
    await page.screenshot({ path: test.info().outputPath("vencimientos-oscuro.png"), fullPage: true, scale: "css" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.reload();
    await expect(page.locator(".expiry-table tbody tr").first()).toContainText("12/02/2027");
    expect(errores).toEqual([]);
});

test("personal de linea edita vencimientos y conserva borrador si hay conflicto; referente no importa lista", async ({ page }) => {
    const { errores, controles } = await prepararVencimientos(page, "personal_linea", 1);
    await page.goto("/#/vencimientos");
    await expect(page.locator(".expiry-import")).toHaveCount(0);
    await page.getByRole("button", { name: "Editar vencimiento de 100" }).click();
    await page.getByLabel("Fecha de vencimiento", { exact: true }).fill("2026-01-01");
    controles.conflicto = true;
    await page.getByRole("button", { name: "Guardar vencimiento" }).click();
    await expect(page.getByRole("status")).toContainText("Otro dispositivo");
    await expect(page.getByLabel("Fecha de vencimiento", { exact: true })).toHaveValue("2026-01-01");
    await expect(page.locator(".expiry-table tbody tr").first()).toContainText("Sin fecha");
    controles.conflicto = false;
    await page.getByRole("button", { name: "Guardar vencimiento" }).click();
    await expect(page.locator(".expiry-table tbody tr").first()).toContainText("Vencido");
    await page.getByRole("button", { name: "Editar vencimiento de 100" }).click();
    await page.getByLabel("Fecha de vencimiento", { exact: true }).fill("");
    await page.getByRole("button", { name: "Guardar vencimiento" }).click();
    await expect(page.locator(".expiry-table tbody tr").first()).toContainText("Sin fecha");
    await page.route("**/api/auth/me", ruta => ruta.fulfill({ json: { usuario: { id: "referente", rol: "referente" } } }));
    await page.reload();
    await expect(page.locator(".expiry-table tbody tr")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Editar vencimiento de 100" })).toBeVisible();
    await expect(page.locator(".expiry-import")).toHaveCount(0);
    expect(errores).toEqual([]);
});

test("vencimientos diferencia error de lista vacia, reintenta y filtra estados sin simular guardados offline", async ({ page }) => {
    const { errores, controles, productos } = await prepararVencimientos(page, "referente", 2);
    productos[0].fechaVencimiento = "2020-01-01"; controles.falloListado = true;
    await page.goto("/#/vencimientos");
    await expect(page.getByRole("alert")).toContainText("temporalmente");
    await expect(page.locator(".expiry-table")).toHaveCount(0);
    controles.falloListado = false;
    await page.getByRole("button", { name: "Reintentar lista" }).click();
    await expect(page.locator(".expiry-table tbody tr")).toHaveCount(2);
    await page.getByLabel("Estado del vencimiento").selectOption("vencido");
    await expect(page.locator(".expiry-table tbody tr")).toHaveCount(1);
    await expect(page.locator(".expiry-table tbody")).toContainText("Vencido");
    await page.getByLabel("Estado del vencimiento").selectOption("sin-fecha");
    await expect(page.locator(".expiry-table tbody")).toContainText("101");
    await page.route("**/api/health", ruta => ruta.fulfill({ json: { estado: "activo", baseDeDatos: "desconectado" } }));
    await page.reload();
    await expect(page.getByRole("status")).toContainText("necesita conexión");
    await expect(page.locator(".expiry-table")).toHaveCount(0);
    expect(errores).toEqual([]);
});

function reportesGraficos() {
    return ["2026-12-07", "2026-11-30"].map((inicio, i) => {
        const fechas = Array.from({ length: 7 }, (_, dia) => new Date(Date.parse(inicio + "T00:00:00Z") + dia * 86400000).toISOString().slice(0, 10));
        return { _id: String(i + 1).padStart(24, "0"), nombreArchivo: "Semana " + (i + 1), periodo: { inicio, fin: fechas.at(-1), fechas },
            productos: [23, 28].map((dto, indice) => {
                const importe = (i + 1) * (indice + 1) * 100;
                return { DTO: String(dto), Departamento: indice ? "Pastas" : "Panaderia", VentaTotal: importe * 7,
                    VentasPorFecha: Object.fromEntries(fechas.map(fecha => [fecha, { fecha, VentaTotal: importe }])) };
            }) };
    });
}

async function prepararGraficos(page, { duplicado = false } = {}) {
    const contexto = await preparar(page);
    const reportes = reportesGraficos();
    if (duplicado) reportes.push({ ...reportes[0], _id: "000000000000000000000003", nombreArchivo: "Revision repetida" });
    let falloSemanal = false, falloMensual = false;
    await page.route("**/api/reports**", async ruta => {
        const url = new URL(ruta.request().url());
        if (url.pathname === "/api/reports") return ruta.fulfill({ json: { reportes: reportes.map(({ productos, ...r }) => r), paginacion: { pagina: 1, totalPaginas: 1 } } });
        if (url.pathname.endsWith("weekly-sales")) {
            if (falloSemanal) return ruta.fulfill({ status: 503, json: { mensaje: "Ventas temporalmente no disponibles." } });
            return ruta.fulfill({ json: { ventas: ventasSemanales(reportes.find(r => r._id === url.searchParams.get("reporte")), reportes.find(r => r._id === url.searchParams.get("base"))) } });
        }
        if (url.pathname.endsWith("monthly-sales")) {
            if (falloMensual) return ruta.fulfill({ status: 503, json: { mensaje: "Mes temporalmente no disponible." } });
            const ids = url.searchParams.has("reportes") ? url.searchParams.get("reportes").split(",").filter(Boolean) : undefined;
            return ruta.fulfill({ json: { ventas: ventasMensuales(reportes, url.searchParams.get("mes"), ids) } });
        }
        return ruta.fallback();
    });
    return { ...contexto, reportes, fallarSemana: valor => { falloSemanal = valor; }, fallarMes: valor => { falloMensual = valor; } };
}

test("graficos guardados comparan pesos sin archivo, cambian semana y recuperan errores sin importes viejos", async ({ page }) => {
    const contexto = await prepararGraficos(page);
    await page.goto("/#/graficos");
    await expect(page.locator(".weekly-cash-totals")).toContainText("2.100,00");
    await expect(page.locator(".weekly-cash-totals")).toContainText("4.200,00");
    await expect(page.locator(".department-bar-row")).toHaveCount(2);
    await expect(page.locator(".department-bar-fill.base")).toHaveCount(2);
    await expect(page.getByLabel("Métrica del gráfico")).toHaveCount(0);
    expect(await page.locator(".department-bar-fill.actual").first().evaluate(e => e.getBoundingClientRect().width)).toBeGreaterThan(20);
    await page.screenshot({ path: test.info().outputPath("semanas-pesos-claro.png"), fullPage: true, scale: "css" });
    await page.getByRole("combobox", { name: "Comparar con", exact: true }).selectOption("");
    await expect(page.locator(".department-bar-fill.base")).toHaveCount(0);
    contexto.fallarSemana(true);
    await page.getByLabel("Semana seleccionada").selectOption(contexto.reportes[1]._id);
    await expect(page.getByRole("alert")).toContainText("Ventas temporalmente");
    await expect(page.locator(".weekly-cash-totals")).toHaveCount(0);
    contexto.fallarSemana(false);
    await page.getByRole("button", { name: "Reintentar ventas" }).click();
    await expect(page.locator(".weekly-cash-totals")).toContainText("4.200,00");
    await expect(page.locator(".weekly-cash-totals")).not.toContainText("2.100,00");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(contexto.errores).toEqual([]);
});

test("mes muestra pesos por semana o dia, filtra departamentos y no suma revisiones superpuestas", async ({ page }) => {
    const contexto = await prepararGraficos(page, { duplicado: true });
    await page.goto("/#/graficos");
    await page.getByRole("button", { name: "Mes", exact: true }).click();
    await expect(page.getByLabel("Mes de ventas")).toHaveValue("2026-12");
    await expect(page.getByRole("heading", { name: "Hay reportes superpuestos" })).toBeVisible();
    await expect(page.locator(".monthly-cash-totals")).toHaveCount(0);
    await page.getByLabel("Revision repetida").uncheck();
    await page.getByRole("button", { name: "Aplicar selección" }).click();
    await expect(page.locator(".monthly-cash-totals")).toContainText("5.700,00");
    await expect(page.locator(".monthly-cash-totals")).toContainText("13 de 31");
    await expect(page.locator(".department-bar-row")).toHaveCount(5);
    await expect(page.getByLabel("Advertencias mensuales")).toContainText("días sin información");
    await page.getByRole("button", { name: "Por día", exact: true }).click();
    await expect(page.locator(".department-bar-row")).toHaveCount(31);
    await expect(page.locator(".department-bar-row").last()).toContainText("Sin datos");
    await page.getByLabel("Departamento del mes").selectOption("codigo:28");
    await expect(page.locator(".monthly-cash-totals")).toContainText("3.800,00");
    await page.getByRole("button", { name: "Por semana", exact: true }).click();
    await page.getByRole("button", { name: "Cambiar a tema oscuro" }).click();
    await page.screenshot({ path: test.info().outputPath("mes-pesos-oscuro.png"), fullPage: true, scale: "css" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator(".monthly-sources summary").click();
    await page.getByLabel("Semana 1").uncheck();
    await page.getByLabel("Semana 2").uncheck();
    await expect(page.locator(".monthly-cash-totals")).toHaveCount(0);
    await page.getByRole("button", { name: "Aplicar selección" }).click();
    await expect(page.locator(".monthly-cash-totals")).toContainText("Sin datos");
    await expect(page.locator(".department-bar-row")).toHaveCount(0);
    contexto.fallarMes(true);
    await page.getByLabel("Mes de ventas").fill("2026-11");
    await expect(page.getByRole("alert")).toContainText("Mes temporalmente");
    await expect(page.locator(".monthly-cash-totals")).toHaveCount(0);
    contexto.fallarMes(false);
    await page.getByRole("button", { name: "Reintentar mes" }).click();
    await expect(page.locator(".monthly-cash-totals")).toContainText("600,00");
    expect(contexto.errores).toEqual([]);
});

test("personal de linea no accede a graficos ni consulta sus datos", async ({ page }) => {
    const { errores } = await preparar(page, "personal_linea");
    const lecturas = [];
    page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/api/reports")) lecturas.push(r.url()); });
    await page.goto("/#/graficos");
    await expect(page.getByRole("button", { name: "Semanas guardadas" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    expect(lecturas).toEqual([]);
    expect(errores).toEqual([]);
});

test("GitHub Pages carga desde subcarpeta sin publicar codigo interno", async ({ page, request }) => {
    const errores = [];
    page.on("pageerror", error => errores.push(error.message));
    await page.route("**/api/**", ruta => ruta.fulfill({ status: 404, json: { mensaje: "Sin backend" } }));
    await page.goto("/coto270/#/cuenta");
    await expect(page.getByRole("heading", { name: "Iniciar sesión", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Analizar archivo local", exact: true }).click();
    await expect(page.getByRole("button", { name: "Cargar reporte" })).toBeVisible();
    await page.waitForFunction(() => Boolean(window.XLSX));
    await page.locator("#archivo").setInputFiles({ name: "prueba.ods", mimeType: "application/vnd.oasis.opendocument.spreadsheet", buffer: planillaPrueba("ods") });
    await page.getByRole("button", { name: "Cargar reporte" }).click();
    await expect(page.getByRole("heading", { name: "Ventas de productos", exact: true })).toBeVisible();
    const privado = await request.get("/coto270/server/app.js");
    expect(privado.status()).toBe(404);
    expect(errores).toEqual([]);
    await page.screenshot({ path: test.info().outputPath("inicio.png"), fullPage: true, scale: "css" });
});
