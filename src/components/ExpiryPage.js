import { puedeVerVencimientos, puedeGestionarVencimientos, puedeImportarVencimientos } from "../lib/permissions.js";
import { listarVencimientos, guardarVencimiento } from "../lib/expiryApi.js";
import { estadoVencimiento } from "../lib/expiry.js";
import { Pagination } from "./Pagination.js";
import { ExpiryImport } from "./ExpiryImport.js";

const { useEffect, useState } = React;
const h = React.createElement;
const ESTADOS = [["", "Todos"], ["sin-fecha", "Sin fecha"], ["vencido", "Vencidos"], ["hoy", "Vencen hoy"], ["proximo", "Próximos 7 días"], ["vigente", "Vigentes"]];

export function ExpiryPage({ usuario, backendDisponible }) {
    const [consulta, setConsulta] = useState({ pagina: 1, busqueda: "", estado: "", revision: 0 });
    const [busqueda, setBusqueda] = useState("");
    const [datos, setDatos] = useState(null), [cargando, setCargando] = useState(false), [error, setError] = useState("");
    const [edicion, setEdicion] = useState(null), [fecha, setFecha] = useState("");
    const [guardando, setGuardando] = useState(false), [mensaje, setMensaje] = useState(null);
    const permitido = puedeVerVencimientos(usuario), editable = puedeGestionarVencimientos(usuario);
    const recargar = () => setConsulta(actual => ({ ...actual, revision: actual.revision + 1 }));
    useEffect(() => {
        if (!permitido || !backendDisponible) return;
        let vigente = true;
        setCargando(true); setDatos(null); setError("");
        listarVencimientos(consulta).then(resultado => { if (vigente) setDatos(resultado); })
            .catch(fallo => { if (vigente) setError(fallo.message); }).finally(() => { if (vigente) setCargando(false); });
        return () => { vigente = false; };
    }, [consulta, permitido, backendDisponible]);

    const guardar = async e => {
        e.preventDefault();
        if (guardando) return;
        setGuardando(true); setMensaje(null);
        try {
            const respuesta = await guardarVencimiento(edicion._id, fecha, edicion.revision);
            setMensaje({ tipo: "success", texto: respuesta.mensaje }); setEdicion(null); recargar();
        } catch (fallo) { setMensaje({ tipo: "error", texto: fallo.message }); }
        finally { setGuardando(false); }
    };

    if (!permitido) return h("section", { className: "empty-view" }, h("h1", null, "Acceso restringido"));
    return h("section", { className: "expiry-page" },
        h("div", { className: "page-heading" }, h("div", null,
            h("p", { className: "page-eyebrow" }, "Departamento 25 · Panadería terceros"),
            h("h1", null, "Control de vencimientos")),
            h("button", { type: "button", className: "secondary-button", disabled: !backendDisponible || cargando || guardando || Boolean(edicion), onClick: recargar }, "Actualizar lista")),
        !backendDisponible ? h("p", { className: "auth-message error", role: "status" }, "El control de vencimientos necesita conexión con el historial. No se guardan fechas en este dispositivo.")
            : h(React.Fragment, null,
                puedeImportarVencimientos(usuario) && h(ExpiryImport, { bloqueado: guardando || Boolean(edicion), onImported: texto => { setMensaje({ tipo: "success", texto }); recargar(); } }),
                mensaje && h("p", { className: "auth-message " + mensaje.tipo, role: "status" }, mensaje.texto),
                edicion && h("form", { className: "expiry-edit", onSubmit: guardar },
                    h("h2", null, "Vencimiento · " + edicion.PLU), h("p", null, edicion.Producto),
                    h("label", null, "Fecha de vencimiento", h("input", { type: "date", value: fecha, disabled: guardando, onChange: e => setFecha(e.target.value) })),
                    h("div", { className: "expiry-edit-actions" },
                        h("button", { type: "submit", disabled: guardando || fecha === edicion.fechaVencimiento }, guardando ? "Guardando…" : "Guardar vencimiento"),
                        h("button", { type: "button", className: "secondary-button", disabled: guardando, onClick: () => { setEdicion(null); setMensaje(null); } }, "Cancelar"))
                ),
                h("form", { className: "expiry-filters", onSubmit: e => { e.preventDefault(); setConsulta(actual => ({ ...actual, pagina: 1, busqueda: busqueda.trim() })); } },
                    h("label", null, "Buscar producto", h("input", { type: "search", value: busqueda, maxLength: 120, disabled: Boolean(edicion), onChange: e => setBusqueda(e.target.value) })),
                    h("label", null, "Estado del vencimiento", h("select", { value: consulta.estado, disabled: Boolean(edicion), onChange: e => setConsulta(actual => ({ ...actual, pagina: 1, estado: e.target.value })) }, ESTADOS.map(([value, label]) => h("option", { key: value, value }, label)))),
                    h("button", { type: "submit", className: "secondary-button", disabled: cargando || Boolean(edicion) }, "Buscar")
                ),
                error && h("div", { className: "auth-message error", role: "alert" }, error, h("button", { type: "button", className: "secondary-button", onClick: recargar }, "Reintentar lista")),
                cargando && h("p", { role: "status" }, "Cargando vencimientos…"),
                datos && h(React.Fragment, null,
                    h("p", { className: "result-count" }, datos.paginacion.total + (datos.paginacion.total === 1 ? " producto" : " productos")),
                    datos.productos.length ? h("div", { className: "balance-table-wrap", role: "region", "aria-label": "Productos del departamento 25", tabIndex: 0 }, h("table", { className: "expiry-table" },
                        h("thead", null, h("tr", null, ["PLU", "Producto", "Vencimiento", "Estado", ...(editable ? ["Acciones"] : [])].map(t => h("th", { key: t, scope: "col" }, t)))),
                        h("tbody", null, datos.productos.map(p => h("tr", { key: p._id },
                            h("td", null, p.PLU), h("td", null, p.Producto),
                            h("td", null, p.fechaVencimiento ? p.fechaVencimiento.split("-").reverse().join("/") : "Sin fecha"),
                            h("td", { className: p.fechaVencimiento && p.fechaVencimiento <= datos.hoy ? "expiry-overdue" : "" }, estadoVencimiento(p.fechaVencimiento, datos.hoy)),
                            editable && h("td", null, h("button", { type: "button", className: "secondary-button", disabled: Boolean(edicion), "aria-label": "Editar vencimiento de " + p.PLU, onClick: () => {
                                setEdicion(p); setFecha(p.fechaVencimiento); setMensaje(null); window.scrollTo({ top: 0, behavior: "smooth" });
                            } }, "Editar fecha"))
                        )))
                    )) : h("p", { className: "empty-period" }, "No hay productos que coincidan. La lista del departamento 25 puede importarla un administrador o jefe."),
                    h(Pagination, { totalPaginas: datos.paginacion.totalPaginas, paginaActual: datos.paginacion.pagina, disabled: cargando || Boolean(edicion), cambiarPagina: pagina => setConsulta(actual => ({ ...actual, pagina })) })
                )
            )
    );
}
