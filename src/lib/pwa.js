export function registrarPwa() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    const base = new URL("../../", import.meta.url);
    const registrar = async () => {
        try {
            const registro = await navigator.serviceWorker.register(new URL("sw.js", base), { scope: base.pathname, updateViaCache: "none" });
            const actualizar = () => {
                if (document.visibilityState === "visible" && navigator.onLine) registro.update().catch(() => {});
            };
            document.addEventListener("visibilitychange", actualizar);
            actualizar();
        } catch (error) {
            // Installation must never prevent normal web access.
            console.warn("PWA no disponible:", error.message);
        }
    };
    if (document.readyState === "complete") registrar();
    else window.addEventListener("load", registrar, { once: true });
}
