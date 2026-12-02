const { useEffect, useState } = React;
const h = React.createElement;

export function ConnectionNotice() {
    const [sinConexion, setSinConexion] = useState(() => navigator.onLine === false);
    useEffect(() => {
        const actualizar = () => setSinConexion(navigator.onLine === false);
        window.addEventListener("online", actualizar);
        window.addEventListener("offline", actualizar);
        return () => {
            window.removeEventListener("online", actualizar);
            window.removeEventListener("offline", actualizar);
        };
    }, []);
    return sinConexion ? h("p", { className: "connection-notice", role: "status" }, "Sin conexión. El inicio de sesión, las ventas y el inventario necesitan conexión; no se guardan operaciones pendientes.") : null;
}
