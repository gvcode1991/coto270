import { obtenerVentasMensuales } from "../lib/reportApi.js";
import { formatoMoneda } from "../lib/formatters.js";
import { DepartmentCharts } from "./DepartmentCharts.js";

const { useEffect, useMemo, useState } = React;
const h = React.createElement;

export function MonthlySalesCharts({ mesInicial }) {
    const [consulta, setConsulta] = useState({ mes: mesInicial, reportes: undefined, revision: 0 });
    const [datos, setDatos] = useState(null), [seleccion, setSeleccion] = useState([]), [pendiente, setPendiente] = useState(false);
    const [cargando, setCargando] = useState(true), [error, setError] = useState("");
    const [vista, setVista] = useState("semanas"), [departamento, setDepartamento] = useState("");
    useEffect(() => {
        let vigente = true;
        setCargando(true); setDatos(null); setError("");
        obtenerVentasMensuales(consulta.mes, consulta.reportes).then(resultado => {
            if (!vigente) return;
            setDatos(resultado); setSeleccion(resultado.seleccionados); setPendiente(false); setDepartamento("");
        }).catch(fallo => { if (vigente) setError(fallo.message); }).finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [consulta]);
    const filas = useMemo(() => {
        if (!datos) return [];
        return datos[vista].map(fila => ({
            id: vista === "dias" ? fila.fecha : fila.inicio,
            nombre: vista === "dias" ? fila.fecha : fila.desde + " al " + fila.hasta,
            venta: departamento ? fila.departamentos.find(d => d.clave === departamento)?.venta ?? null : fila.venta
        }));
    }, [datos, vista, departamento]);
    const visible = datos?.mes === consulta.mes && !pendiente;
    const total = departamento ? datos?.departamentos.find(d => d.clave === departamento)?.venta ?? null : datos?.total;
    const diasCubiertos = departamento ? datos?.dias.filter(d => d.departamentos.some(item => item.clave === departamento)).length : datos?.diasConDatos;
    const nombres = new Map(datos?.reportes.map(r => [r.id, r.nombreArchivo]) || []);

    return h("section", { className: "monthly-sales" },
        h("div", { className: "sales-controls" }, h("label", null, "Mes de ventas", h("input", {
            type: "month", value: consulta.mes, onChange: e => {
                if (!e.target.value) return;
                setPendiente(false); setConsulta({ mes: e.target.value, reportes: undefined, revision: 0 });
            }
        }))),
        cargando && h("p", { role: "status" }, "Cargando ventas del mes…"),
        error && h("div", { className: "auth-message error", role: "alert" }, error,
            h("button", { type: "button", className: "secondary-button", onClick: () => setConsulta(actual => ({ ...actual, revision: actual.revision + 1 })) }, "Reintentar mes")),
        datos?.mes === consulta.mes && h(React.Fragment, null,
            h("details", { className: "monthly-sources", open: datos.estado === "conflicto" || undefined },
                h("summary", null, "Reportes del mes (" + datos.reportes.length + ")"),
                h("fieldset", { disabled: cargando },
                    h("legend", { className: "sr-only" }, "Reportes incluidos en el mes"),
                    datos.reportes.map(r => h("label", { key: r.id, className: "monthly-source" },
                        h("input", { type: "checkbox", disabled: !r.valido, checked: seleccion.includes(r.id), onChange: e => {
                            setSeleccion(actual => e.target.checked ? [...actual, r.id] : actual.filter(id => id !== r.id)); setPendiente(true);
                        } }),
                        h("span", null, h("strong", null, r.nombreArchivo),
                            h("small", null, (r.periodo?.inicio || "Sin período") + " al " + (r.periodo?.fin || "")),
                            !r.valido && h("small", { className: "auth-message error" }, r.motivo))
                    )),
                    !datos.reportes.length && h("p", null, "No hay reportes guardados para este mes."),
                    datos.reportes.length > 0 && h("button", { type: "button", className: "secondary-button", onClick: () => setConsulta(actual => ({ ...actual, reportes: seleccion, revision: actual.revision + 1 })) }, "Aplicar selección")
                )
            ),
            pendiente && h("p", { role: "status" }, "La selección cambió. Aplicá la selección para actualizar los importes."),
            visible && datos.estado === "conflicto" && h("section", { className: "sales-conflicts", role: "alert" },
                h("h2", null, "Hay reportes superpuestos"),
                h("p", null, "Elegí una sola fuente por día y departamento. El total está bloqueado para no duplicar ventas."),
                h("ul", null, datos.conflictos.slice(0, 8).map(c => h("li", { key: c.fecha + c.clave },
                    c.fecha + " · " + c.departamento + ": " + c.reportes.map(id => nombres.get(id)).join(" / ")))),
                datos.conflictos.length > 8 && h("p", null, "Hay " + datos.conflictos.length + " coincidencias en total.")
            ),
            visible && datos.advertencias.length > 0 && h("ul", { className: "sales-warnings", "aria-label": "Advertencias mensuales" }, datos.advertencias.map(texto => h("li", { key: texto }, texto))),
            visible && datos.estado !== "conflicto" && h(React.Fragment, null,
                h("div", { className: "sales-controls" }, h("label", null, "Departamento del mes", h("select", {
                    value: departamento, onChange: e => setDepartamento(e.target.value)
                }, h("option", { value: "" }, "Todos los departamentos"), datos.departamentos.map(d => h("option", { key: d.clave, value: d.clave }, d.nombre))))),
                h("dl", { className: "report-totals monthly-cash-totals" },
                    h("div", null, h("dt", null, "Venta registrada del mes"), h("dd", null, total === null ? "Sin datos" : formatoMoneda.format(total))),
                    h("div", null, h("dt", null, "Días con datos"), h("dd", null, diasCubiertos + " de " + datos.diasDelMes)),
                    h("div", null, h("dt", null, "Reportes incluidos"), h("dd", null, datos.seleccionados.length))
                ),
                datos.estado === "sin-datos" ? h("p", { className: "empty-period" }, "No hay ventas diarias registradas en la selección.") : h(React.Fragment, null,
                    h("div", { className: "comparison-tabs", role: "group", "aria-label": "Distribución del mes" },
                        [["semanas", "Por semana"], ["dias", "Por día"]].map(([valor, texto]) => h("button", {
                            key: valor, type: "button", className: vista === valor ? "active" : "", "aria-pressed": vista === valor, onClick: () => setVista(valor)
                        }, texto))),
                    h(DepartmentCharts, { datos: filas, etiqueta: vista === "dias" ? "Ventas del mes por día" : "Ventas del mes por semana" })
                )
            )
        )
    );
}
