import { APP_VERSION } from "../constants.js";
import { NOVEDADES } from "../data/releases.js";
import { listarProximosVencimientos } from "../lib/expiryApi.js";
import { diasParaVencer } from "../lib/expiry.js";
import { puedeVerVencimientos } from "../lib/permissions.js";
import { Pagination } from "./Pagination.js";

const h = React.createElement;
const { useEffect, useState } = React;
const fechaVisible = fecha => fecha.split("-").reverse().join("/");

export function NewsPage({ usuario, backendDisponible }) {
    return h("section", { className: "news-page" },
        h("h1", null, "Novedades"),
        h("p", { className: "page-eyebrow" }, `Versión ${APP_VERSION}`),
        puedeVerVencimientos(usuario)
            ? h(ExpiryNotices, { key: usuario.id || usuario._id, backendDisponible })
            : h("p", null, "Iniciá sesión para consultar los próximos vencimientos. ", h("a", { href: "#/cuenta" }, "Iniciar sesión")),
        h("section", { className: "news-releases", "aria-labelledby": "news-versions" },
            h("h2", { id: "news-versions" }, "Actualizaciones de la aplicación"),
            NOVEDADES.map((release, indice) => h("details", { key: release.version, className: "news-release", open: indice === 0 || undefined },
                h("summary", null, `Versión ${release.version}${indice === 0 ? " · Actual" : ""}`),
                h("ul", null, release.cambios.map(cambio => h("li", { key: cambio }, cambio)))
            ))
        )
    );
}

function ExpiryNotices({ backendDisponible }) {
    const [pagina, setPagina] = useState(1);
    const [revision, setRevision] = useState(0);
    const [estado, setEstado] = useState({ cargando: true, datos: null, error: "" });
    useEffect(() => {
        let vigente = true;
        if (!backendDisponible) {
            setEstado({ cargando: false, datos: null, error: "" });
            return () => { vigente = false; };
        }
        setEstado({ cargando: true, datos: null, error: "" });
        listarProximosVencimientos(pagina).then(datos => {
            if (vigente) setEstado({ cargando: false, datos, error: "" });
        }).catch(error => {
            if (vigente) setEstado({ cargando: false, datos: null, error: error.message });
        });
        return () => { vigente = false; };
    }, [backendDisponible, pagina, revision]);
    const { datos, cargando, error } = estado;
    return h("section", { className: "news-expiries", "aria-labelledby": "news-expiries-title", "aria-busy": cargando },
        h("div", { className: "news-section-heading" },
            h("h2", { id: "news-expiries-title" }, "Próximos vencimientos"),
            h("button", { type: "button", disabled: cargando || !backendDisponible, onClick: () => setRevision(valor => valor + 1) }, "Actualizar")
        ),
        h("p", null, "Departamento 25 · Panadería terceros"),
        !backendDisponible ? h("p", { role: "status" }, "La conexión no está disponible. No se pudieron consultar los vencimientos.")
            : cargando ? h("p", { role: "status" }, "Consultando vencimientos…")
            : error ? h("p", { role: "alert" }, error)
            : datos && h(React.Fragment, null,
                h("p", { role: "status" }, `${datos.paginacion.total} productos · Del ${fechaVisible(datos.hoy)} al ${fechaVisible(datos.hasta)} (14 días).`),
                datos.productos.length ? h(React.Fragment, null,
                    h("div", { className: "balance-table-wrap news-table-wrap", role: "region", "aria-label": "Productos próximos a vencer", tabIndex: 0 },
                        h("table", null,
                            h("thead", null, h("tr", null, ["PLU", "Producto", "Vencimiento", "Faltan", "Sugerencia"].map(titulo => h("th", { key: titulo, scope: "col" }, titulo)))),
                            h("tbody", null, datos.productos.map(producto => {
                                const dias = diasParaVencer(producto.fechaVencimiento, datos.hoy);
                                return h("tr", { key: producto._id || producto.PLU },
                                    h("td", null, producto.PLU), h("td", null, producto.Producto),
                                    h("td", null, fechaVisible(producto.fechaVencimiento)),
                                    h("td", null, dias === 0 ? h("strong", null, "Vence hoy") : `${dias} ${dias === 1 ? "día" : "días"}`),
                                    h("td", null, "Pedir oferta")
                                );
                            }))
                        )
                    ),
                    h(Pagination, { totalPaginas: datos.paginacion.totalPaginas, paginaActual: datos.paginacion.pagina, cambiarPagina: setPagina, disabled: cargando })
                ) : h("p", null, "No hay productos con vencimiento entre hoy y los próximos 14 días."),
                h("p", { className: "field-hint" }, "La sugerencia no envía una solicitud ni modifica precios. ", h("a", { href: "#/vencimientos" }, "Ver control de vencimientos"))
            )
    );
}
