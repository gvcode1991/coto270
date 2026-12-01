import { listarReportesGuardados } from "../lib/reportApi.js";
import { Pagination } from "./Pagination.js";

const { useEffect, useState } = React;
const h = React.createElement;

export function SavedReportPicker({ onLoad, abriendo, soloUltimo = false }) {
    const [busqueda, setBusqueda] = useState("");
    const [consulta, setConsulta] = useState({ pagina: 1, busqueda: "", revision: 0 });
    const [datos, setDatos] = useState(null), [seleccion, setSeleccion] = useState("");
    const [cargando, setCargando] = useState(true), [error, setError] = useState("");
    useEffect(() => {
        let vigente = true;
        setCargando(true); setError(""); setDatos(null); setSeleccion("");
        listarReportesGuardados(consulta.pagina, { busqueda: consulta.busqueda }).then(resultado => {
            if (!vigente) return;
            setDatos(resultado); setSeleccion(resultado.reportes[0]?._id || "");
        }).catch(fallo => { if (vigente) setError(fallo.message); }).finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [consulta]);
    return h("div", { className: "saved-report-picker" },
        !soloUltimo && h("form", { className: "saved-report-search", onSubmit: e => {
            e.preventDefault(); setConsulta({ pagina: 1, busqueda: busqueda.trim(), revision: consulta.revision + 1 });
        } },
            h("label", null, "Buscar reporte guardado", h("input", { type: "search", maxLength: 120, value: busqueda, disabled: abriendo, onChange: e => setBusqueda(e.target.value) })),
            h("button", { type: "submit", className: "secondary-button", disabled: abriendo || cargando }, "Buscar")
        ),
        h("button", { type: "button", className: "secondary-button", disabled: abriendo || cargando, onClick: () => setConsulta(actual => ({ ...actual, revision: actual.revision + 1 })) }, "Actualizar reportes"),
        cargando && h("p", { role: "status" }, "Cargando reportes guardados…"),
        error && h("div", { className: "auth-message error", role: "alert" }, error,
            h("button", { type: "button", className: "secondary-button", onClick: () => setConsulta(actual => ({ ...actual, revision: actual.revision + 1 })) }, "Reintentar historial")),
        datos && (datos.reportes.length ? h(React.Fragment, null,
            h("label", null, soloUltimo ? "Reporte más cercano a hoy" : "Reporte guardado", h("select", { value: seleccion, disabled: abriendo, onChange: e => setSeleccion(e.target.value) },
                datos.reportes.map(r => h("option", { key: r._id, value: r._id }, r.nombreArchivo + " · " + (r.periodo?.inicio ? r.periodo.inicio + " al " + r.periodo.fin : "Sin fecha"))))),
            !soloUltimo && h(Pagination, { totalPaginas: datos.paginacion.totalPaginas, paginaActual: datos.paginacion.pagina, disabled: abriendo || cargando, cambiarPagina: pagina => setConsulta(actual => ({ ...actual, pagina })) }),
            h("button", { type: "button", disabled: !seleccion || abriendo || cargando, onClick: () => onLoad(seleccion) }, abriendo ? "Cargando reporte…" : "Cargar reporte")
        ) : h("p", { className: "empty-period" }, "No hay reportes guardados que coincidan con la búsqueda."))
    );
}
