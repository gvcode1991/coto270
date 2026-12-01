import { SavedReportPicker } from "./SavedReportPicker.js";
import { RankingSection } from "./RankingSection.js";
import { soloUltimoReporte } from "../lib/permissions.js";
import { formatoMoneda } from "../lib/formatters.js";

const h = React.createElement;

export function SalesHistoryPage({ usuario, backendDisponible, productos, hayReporte, grupos, herramientas, nombreReporte, cargando, cargar, mensaje }) {
    const ultimo = soloUltimoReporte(usuario);
    return h("section", { className: "sales-history-page" },
        h("h1", null, "Historial de ventas"),
        usuario && backendDisponible && h("div", { className: "history-selector" },
            h(SavedReportPicker, { onLoad: cargar, abriendo: cargando, soloUltimo: ultimo })),
        usuario && !backendDisponible && h("p", { role: "status", className: "auth-message error" }, "El historial guardado no está disponible sin conexión a la base de datos."),
        !usuario && !backendDisponible && h("a", { className: "primary-link", href: "#/carga" }, "Cargar reporte local"),
        mensaje.texto && h("p", { role: "status", className: "auth-message " + mensaje.tipo }, mensaje.texto),
        hayReporte ? h(React.Fragment, null,
            h("p", { className: "history-active-report" }, nombreReporte),
            herramientas,
            h("h2", null, "Ventas por departamento"),
            h("div", { className: "balance-table-wrap" }, h("table", { className: "history-departments" },
                h("thead", null, h("tr", null, h("th", { scope: "col" }, "Departamento"), h("th", { scope: "col" }, "Venta total"), h("th", { scope: "col" }, "Productos"))),
                h("tbody", null, grupos.map(g => h("tr", { key: g.dto },
                    h("td", null, g.departamento), h("td", null, formatoMoneda.format(g.ventaTotal)),
                    h("td", null, h("a", { href: "#/dto/" + encodeURIComponent(g.dto) }, "Ver productos"))))))),
            productos.length ? h(RankingSection, { productos }) : h("p", { className: "empty-period" }, "No hay ventas registradas para la fecha seleccionada.")
        ) : !cargando && h("p", { className: "empty-period" }, "Seleccioná un reporte guardado para consultar las ventas.")
    );
}
