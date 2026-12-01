import { obtenerVentasSemanales } from "../lib/reportApi.js";
import { formatoMoneda } from "../lib/formatters.js";
import { DepartmentCharts } from "./DepartmentCharts.js";

const { useEffect, useState } = React;
const h = React.createElement;

export function WeeklySalesCharts({ reportes }) {
    const opciones = reportes.filter(r => r.periodo?.inicio && r.periodo?.fin);
    const [reporte, setReporte] = useState(opciones[0]?._id || "");
    const anteriores = opciones.filter(r => r.periodo.fin < opciones.find(actual => actual._id === reporte)?.periodo.inicio);
    const [base, setBase] = useState(anteriores[0]?._id || "");
    const [datos, setDatos] = useState(null), [error, setError] = useState(""), [cargando, setCargando] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!reporte) return;
        let vigente = true;
        setCargando(true); setDatos(null); setError("");
        obtenerVentasSemanales(reporte, base).then(resultado => { if (vigente) setDatos(resultado); })
            .catch(fallo => { if (vigente) setError(fallo.message); })
            .finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [reporte, base, revision]);

    if (!opciones.length) return h("p", { className: "empty-period" }, "No hay reportes guardados con período para mostrar.");
    const visible = datos?.reporte.id === reporte && (datos.base?.id || "") === base;
    return h("section", { className: "weekly-sales" },
        h("div", { className: "sales-controls" },
            h("label", null, "Semana seleccionada", h("select", { value: reporte, onChange: e => {
                const elegida = opciones.find(r => r._id === e.target.value);
                setReporte(e.target.value); setBase(opciones.find(r => r.periodo.fin < elegida.periodo.inicio)?._id || "");
            } }, opciones.map(r => h("option", { key: r._id, value: r._id }, etiqueta(r))))),
            h("label", null, "Comparar con", h("select", { value: base, onChange: e => setBase(e.target.value) },
                h("option", { value: "" }, "Sin comparación"), anteriores.map(r => h("option", { key: r._id, value: r._id }, etiqueta(r)))))
        ),
        cargando && h("p", { role: "status" }, "Cargando ventas semanales…"),
        error && h("div", { className: "auth-message error", role: "alert" }, error,
            h("button", { type: "button", className: "secondary-button", onClick: () => setRevision(r => r + 1) }, "Reintentar ventas")),
        visible && h(React.Fragment, null,
            h("dl", { className: "report-totals weekly-cash-totals" },
                h("div", null, h("dt", null, "Venta seleccionada"), h("dd", null, formatoMoneda.format(datos.total))),
                datos.base && h("div", null, h("dt", null, "Venta base"), h("dd", null, formatoMoneda.format(datos.totalBase))),
                datos.base && h("div", null, h("dt", null, "Diferencia"), h("dd", null, formatoMoneda.format(datos.total - datos.totalBase)))
            ),
            datos.advertencias.length > 0 && h("ul", { className: "sales-warnings", "aria-label": "Advertencias semanales" }, datos.advertencias.map(texto => h("li", { key: texto }, texto))),
            h(DepartmentCharts, { datos: datos.departamentos.map(d => ({ ...d, id: d.clave })), comparar: Boolean(datos.base), etiqueta: "Ventas semanales por departamento" })
        )
    );
}

function etiqueta(r) { return r.nombreArchivo + " · " + r.periodo.inicio + " al " + r.periodo.fin; }
