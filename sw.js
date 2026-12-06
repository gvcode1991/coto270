const VERSION = "5.35.1";
const BASE = new URL(self.registration.scope);
const PREFIX = "pulso-public-" + encodeURIComponent(BASE.pathname) + "-";
const CACHE = PREFIX + VERSION;
const OFFLINE = new URL("offline.html", BASE).href;
const PUBLICOS = [
    "offline.html", "assets/pwa/offline.css", "assets/pwa/offline.js",
    "assets/images/pulso-de-ventas-mark.svg", "manifest.webmanifest",
    "assets/pwa/icon-192.png", "assets/pwa/icon-512.png",
    "assets/pwa/icon-maskable-512.png", "assets/pwa/apple-touch-icon.png"
].map(ruta => new URL(ruta, BASE).href);

self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        // Only fixed public files, requested without cookies or authorization.
        for (const url of PUBLICOS) {
            const respuesta = await fetch(url, { credentials: "omit", cache: "no-store", redirect: "error" });
            if (!esPublica(respuesta)) throw new Error("No se pudo preparar el aviso sin conexion.");
            await cache.put(url, respuesta);
        }
        await self.skipWaiting();
    })());
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        for (const nombre of await caches.keys()) {
            if (nombre.startsWith(PREFIX) && nombre !== CACHE) await caches.delete(nombre);
        }
        await self.clients.claim();
    })());
});

self.addEventListener("fetch", event => {
    const solicitud = event.request;
    const url = new URL(solicitud.url);
    // API, writes, authenticated headers, cross-origin and unknown paths bypass the worker.
    if (solicitud.method !== "GET" || url.origin !== BASE.origin || solicitud.headers.has("authorization") || /\/(api)(\/|$)/i.test(url.pathname)) return;
    const esInicio = url.pathname === BASE.pathname || url.pathname === new URL("index.html", BASE).pathname;
    if (solicitud.mode === "navigate" && esInicio) {
        event.respondWith(fetch(solicitud).catch(async () => {
            const cache = await caches.open(CACHE);
            return (await cache.match(OFFLINE)) || Response.error();
        }));
        return;
    }
    if (!PUBLICOS.includes(url.href)) return;
    event.respondWith((async () => {
        try {
            // Do not persist runtime responses, even if a server returns personalized content.
            return await fetch(url.href, { credentials: "omit", cache: "no-store", redirect: "error" });
        } catch {
            return (await (await caches.open(CACHE)).match(url.href)) || Response.error();
        }
    })());
});

function esPublica(respuesta) {
    return respuesta.ok && !respuesta.redirected && ["basic", "default"].includes(respuesta.type)
        && !respuesta.headers.has("set-cookie")
        && !/private|no-store/i.test(respuesta.headers.get("cache-control") || "")
        && !/cookie|authorization|\*/i.test(respuesta.headers.get("vary") || "");
}
