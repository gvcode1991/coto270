import { listarReportesParaGraficos } from "../lib/reportApi.js";
import { puedeVerReportes } from "../lib/permissions.js";
import { DepartmentCharts } from "./DepartmentCharts.js";
import { WeeklySalesCharts } from "./WeeklySalesCharts.js";
import { MonthlySalesCharts } from "./MonthlySalesCharts.js";

const { useEffect, useState } = React;
const h = React.createElement;

export function SalesChartsPage({ usuario, backendDisponible, grupos, hayArchivo, herramientas }) {
    const guardados = puedeVerReportes(usuario) && backendDisponible;
    const [vista, setVista] = useState(guardados ? "semanas" : "archivo");
    const [reportes, setReportes] = useState([]), [cargando, setCargando] = useState(false), [error, setError] = useState("");
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!guardados) return;
        let vigente = true;
        setCargando(true); setError(""); setReportes([]);
        listarReportesParaGraficos().then(datos => {
            if (vigente) setReportes(datos.sort((a, b) => (b.periodo?.fin || "").localeCompare(a.periodo?.fin || "")));
        })
            .catch(fallo => { if (vigente) setError(fallo.message); }).finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [guardados, revision]);
    useEffect(() => { if (guardados && !hayArchivo && vista === "archivo") setVista("semanas"); }, [guardados, hayArchivo, vista]);
    const ahora = new Date();
    const mes = reportes.find(r => r.periodo?.fin)?.periodo.fin.slice(0, 7) || ahora.getFullYear() + "-" + String(ahora.getMonth() + 1).padStart(2, "0");
    return h("section", { id: "graficosDepartamentos", className: "sales-charts-page" },
        h("div", { className: "page-heading" }, h("h1", null, "Gráficos por departamento"),
            guardados && h("button", { type: "button", className: "secondary-button", disabled: cargando, onClick: () => setRevision(valor => valor + 1) }, "Actualizar reportes")),
        h("div", { className: "comparison-tabs", role: "group", "aria-label": "Origen de ventas" },
            guardados && h("button", { type: "button", className: vista === "semanas" ? "active" : "", "aria-pressed": vista === "semanas", onClick: () => setVista("semanas") }, "Semanas guardadas"),
            guardados && h("button", { type: "button", className: vista === "mes" ? "active" : "", "aria-pressed": vista === "mes", onClick: () => setVista("mes") }, "Mes"),
            h("button", { type: "button", className: vista === "archivo" ? "active" : "", "aria-pressed": vista === "archivo", disabled: !hayArchivo, onClick: () => setVista("archivo") }, "Archivo cargado")
        ),
        vista === "archivo" || !guardados
            ? hayArchivo ? h(React.Fragment, null, herramientas, h(DepartmentCharts, { grupos })) : h("p", { className: "empty-period" }, "Cargá un archivo de ventas para ver sus importes por departamento.")
            : cargando ? h("p", { role: "status" }, "Cargando reportes guardados…")
                : error ? h("div", { className: "auth-message error", role: "alert" }, error)
                    : vista === "mes" ? h(MonthlySalesCharts, { key: revision, mesInicial: mes }) : h(WeeklySalesCharts, { key: revision, reportes })
    );
}
