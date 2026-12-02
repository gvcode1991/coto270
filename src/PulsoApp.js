import { Footer } from "./components/Footer.js";
import { AuthPage } from "./components/AuthPage.js";
import { NewsPage } from "./components/NewsPage.js";
import { Brand } from "./components/Brand.js";
import { ConnectionNotice } from "./components/ConnectionNotice.js";
import { AdminPage } from "./components/AdminPage.js";
import { BalancePage } from "./components/BalancePage.js";
import { BusinessPage } from "./components/BusinessPage.js";
import { CatalogPage } from "./components/CatalogPage.js";
import { DateFilter } from "./components/DateFilter.js";
import { SalesChartsPage } from "./components/SalesChartsPage.js";
import { DtoPage, RankingSection } from "./components/RankingSection.js";
import { ReportStorage } from "./components/ReportStorage.js";
import { ReportsPage } from "./components/ReportsPage.js";
import { Sidebar } from "./components/Sidebar.js";
import { ThemeToggle } from "./components/ThemeToggle.js";
import { UploadSection } from "./components/UploadSection.js";
import { ExpiryPage } from "./components/ExpiryPage.js";
import { SalesHistoryPage } from "./components/SalesHistoryPage.js";
import { obtenerProductos } from "./lib/excelParser.js";
import { prepararReporteGuardado } from "./lib/savedReport.js";
import { obtenerSesion } from "./lib/authApi.js";
import { obtenerNegocio } from "./lib/businessApi.js";
import { NEGOCIO_PREDETERMINADO, RUBROS } from "./lib/business.js";
import { identidadDeCuenta } from "./lib/account.js";
import { agruparProductosPorDto, compararProductosRanking, esGrupoTotal } from "./lib/products.js";
import { consultarEstadoBackend, guardarReporteEnBackend, obtenerReporteGuardado } from "./lib/reportApi.js";
import {
    puedeAnalizar,
    puedeGestionarBalances,
    puedeVerReportes,
    puedeVerHistorial,
    puedeVerGraficos,
    puedeGestionarInventario,
    puedeGuardarReportes
} from "./lib/permissions.js";

const { useEffect, useMemo, useRef, useState } = React;
const h = React.createElement;

export function PulsoApp() {
    const lecturaActual = useRef(0);
    const [productos, setProductos] = useState([]);
    const [mensaje, setMensaje] = useState({ texto: "", tipo: "" });
    const [tema, setTema] = useState(obtenerTemaInicial);
    const [menuAbierto, setMenuAbierto] = useState(false);
    const [fechaSeleccionada, setFechaSeleccionada] = useState("semana");
    const [nombreArchivo, setNombreArchivo] = useState("");
    const [reporteGuardado, setReporteGuardado] = useState(null);
    const [abriendoReporte, setAbriendoReporte] = useState(false);
    const [estadoBackend, setEstadoBackend] = useState({
        conectado: false,
        baseDeDatos: false,
        texto: "Comprobando historial..."
    });
    const [guardandoReporte, setGuardandoReporte] = useState(false);
    const [mensajeGuardado, setMensajeGuardado] = useState(null);
    const [ruta, setRuta] = useState(obtenerRutaActual);
    const [usuario, setUsuario] = useState(null);
    const [identidadPendiente, setIdentidadPendiente] = useState(null);
    const [negocio, setNegocio] = useState({ ...NEGOCIO_PREDETERMINADO });
    const [cargandoNegocio, setCargandoNegocio] = useState(true);
    const [errorNegocio, setErrorNegocio] = useState("");

    const cargarNegocio = async () => {
        setCargandoNegocio(true);
        setErrorNegocio("");
        try {
            const datos = await obtenerNegocio();
            if (!datos.negocio || typeof datos.negocio.nombre !== "string") throw new Error("No se pudieron cargar los datos del negocio.");
            setNegocio(datos.negocio);
        } catch (error) { setErrorNegocio(error.message); }
        finally { setCargandoNegocio(false); }
    };

    const fechas = useMemo(() => obtenerFechasDisponibles(productos), [productos]);
    const productosVisibles = useMemo(
        () => filtrarProductosPorFecha(productos, fechaSeleccionada),
        [fechaSeleccionada, productos]
    );

    const grupos = useMemo(
        () => agruparProductosPorDto(productosVisibles).filter(grupo => !esGrupoTotal(grupo)),
        [productosVisibles]
    );

    useEffect(() => {
        const oscuro = tema === "dark";
        document.body.classList.toggle("theme-dark", oscuro);
        document.body.classList.toggle("theme-light", !oscuro);
        guardarTema(tema);
    }, [tema]);

    useEffect(() => {
        document.body.classList.toggle("menu-open", menuAbierto);
    }, [menuAbierto]);

    useEffect(() => {
        consultarEstadoBackend().then(setEstadoBackend);
        obtenerSesion().then(setUsuario);
        cargarNegocio();
    }, []);

    const identidad = identidadDeCuenta(usuario || identidadPendiente, negocio);
    useEffect(() => { document.title = `${identidad.descripcion} · Pulso de Ventas`; }, [identidad.descripcion]);

    useEffect(() => {
        if (!menuAbierto) return;
        const cerrarConEscape = event => {
            if (event.key !== "Escape") return;
            setMenuAbierto(false);
            document.getElementById("menuToggle")?.focus();
        };
        window.addEventListener("keydown", cerrarConEscape);
        return () => window.removeEventListener("keydown", cerrarConEscape);
    }, [menuAbierto]);

    useEffect(() => {
        const actualizarRuta = () => setRuta(obtenerRutaActual());
        window.addEventListener("hashchange", actualizarRuta);
        return () => window.removeEventListener("hashchange", actualizarRuta);
    }, []);

    useEffect(() => {
        setAbriendoReporte(false);
        return () => { lecturaActual.current++; };
    }, [ruta.vista, usuario?.id, usuario?.rol]);

    const limpiarResultados = () => {
        setProductos([]);
        setFechaSeleccionada("semana");
        setNombreArchivo("");
        setReporteGuardado(null);
        setMensajeGuardado(null);
        setMensaje({ texto: "", tipo: "" });
    };

    const cancelarCarga = () => {
        lecturaActual.current++;
        setAbriendoReporte(false);
        setMensaje({ texto: "", tipo: "" });
    };

    const cargarReporteGuardado = async (id, destino = "#/historial") => {
        if (!puedeVerHistorial(usuario) || !estadoBackend.baseDeDatos) return;
        const lectura = ++lecturaActual.current;
        limpiarResultados(); setAbriendoReporte(true);
        try {
            const guardado = await obtenerReporteGuardado(id);
            if (lectura !== lecturaActual.current) return;
            const reporte = prepararReporteGuardado(guardado);
            setProductos(reporte.productos.sort(compararProductosRanking));
            setNombreArchivo(reporte.nombreArchivo);
            setReporteGuardado({ id: reporte.id, nombreArchivo: reporte.nombreArchivo });
            window.location.hash = destino;
        } catch (error) {
            if (lectura === lecturaActual.current) setMensaje({ texto: error.message, tipo: "error" });
        } finally { if (lectura === lecturaActual.current) setAbriendoReporte(false); }
    };

    const procesarArchivo = archivo => {
        const lectura = ++lecturaActual.current;
        setAbriendoReporte(false);
        limpiarResultados();

        if (typeof XLSX === "undefined") {
            setMensaje({
                texto: "No se pudo cargar la libreria para leer planillas. Revise la conexion a internet y vuelva a abrir la pagina.",
                tipo: "error"
            });
            return;
        }

        if (!archivo) {
            setMensaje({ texto: "Seleccione un archivo antes de cargar el reporte.", tipo: "error" });
            return;
        }

        const reader = new FileReader();

        reader.onload = event => {
            if (lectura !== lecturaActual.current) return;
            try {
                const data = new Uint8Array(event.target.result);
                const workbook = XLSX.read(data, { type: "array" });
                const hoja = workbook.SheetNames[0];

                if (!hoja) {
                    setMensaje({ texto: "El archivo no tiene hojas para procesar.", tipo: "error" });
                    return;
                }

                const worksheet = workbook.Sheets[hoja];
                const filas = XLSX.utils.sheet_to_json(worksheet, {
                    header: 1,
                    defval: ""
                });
                const lista = obtenerProductos(filas).sort(compararProductosRanking);

                if (!lista.length) {
                    setMensaje({
                        texto: "No se encontraron productos con unidades o ventas para mostrar.",
                        tipo: "info"
                    });
                    return;
                }

                setProductos(lista);
                setNombreArchivo(archivo.name);
                window.location.hash = puedeAnalizar(usuario) || (!usuario && !estadoBackend.baseDeDatos) ? "#/historial" : "#/carga";
            } catch (error) {
                console.error(error);
                setMensaje({
                    texto: "No se pudo procesar el archivo. Revise que sea una planilla valida.",
                    tipo: "error"
                });
            }
        };

        reader.onerror = () => {
            if (lectura !== lecturaActual.current) return;
            setMensaje({ texto: "No se pudo leer el archivo seleccionado.", tipo: "error" });
        };

        reader.readAsArrayBuffer(archivo);
    };

    const guardarReporte = async () => {
        setGuardandoReporte(true);
        setMensajeGuardado(null);

        try {
            const resultado = await guardarReporteEnBackend(nombreArchivo, productos);
            setMensajeGuardado({ texto: resultado.mensaje, tipo: "success" });
        } catch (error) {
            setMensajeGuardado({ texto: error.message, tipo: "error" });
            setEstadoBackend(await consultarEstadoBackend());
        } finally {
            setGuardandoReporte(false);
        }
    };

    return h(
        "div",
        { className: "app-shell" },
        h("a", { className: "skip-link", href: "#contenido", onClick: event => {
            event.preventDefault(); document.getElementById("contenido")?.focus();
        } }, "Ir al contenido"),
        h(Sidebar, {
            grupos,
            ruta,
            usuario,
            negocio: { ...negocio, nombre: identidad.nombre, detalle: identidad.detalle },
            modoLocal: !estadoBackend.baseDeDatos && !usuario,
            menuAbierto,
            cerrarMenu: () => setMenuAbierto(false),
            alternarMenu: () => setMenuAbierto(abierto => !abierto)
        }),
        h(
            "main",
            { className: "container", id: "contenido", tabIndex: -1 },
            h(ConnectionNotice),
            h("header", { className: "workspace-topbar" },
                !usuario && !identidadPendiente && ruta.vista === "cuenta" ? h(Brand, { className: "workspace-brand" })
                    : h("div", { className: "workspace-identity" }, h("strong", null, identidad.nombre), h("span", null, identidad.detalle || RUBROS[negocio.rubro] || "Otro")),
                h(ThemeToggle, { tema, alternarTema: () => setTema(actual => (actual === "dark" ? "light" : "dark")) })
            ),
            h(VistaActual, {
                ruta,
                productos,
                productosVisibles,
                grupos,
                fechas,
                fechaSeleccionada,
                setFechaSeleccionada,
                procesarArchivo,
                cargarReporteGuardado,
                cancelarCarga,
                abriendoReporte,
                reporteGuardado,
                nombreArchivo,
                mensaje,
                estadoBackend,
                guardandoReporte,
                mensajeGuardado,
                guardarReporte,
                usuario,
                setUsuario: siguiente => { cancelarCarga(); limpiarResultados(); setIdentidadPendiente(null); setUsuario(siguiente); },
                identidad,
                registroPendiente: datos => setIdentidadPendiente(datos ? { empresa: datos.empresa, sucursal: datos.sucursal, sector: datos.sector } : null),
                negocio,
                setNegocio,
                cargandoNegocio,
                errorNegocio,
                cargarNegocio
            }),
            h(Footer)
        ),
        h("div", {
            className: "menu-overlay",
            hidden: !menuAbierto,
            onClick: () => setMenuAbierto(false)
        })
    );
}

function VistaActual({
    ruta,
    productos,
    productosVisibles,
    grupos,
    fechas,
    fechaSeleccionada,
    setFechaSeleccionada,
    procesarArchivo,
    cargarReporteGuardado,
    cancelarCarga,
    abriendoReporte,
    reporteGuardado,
    nombreArchivo,
    mensaje,
    estadoBackend,
    guardandoReporte,
    mensajeGuardado,
    guardarReporte,
    usuario,
    setUsuario,
    identidad,
    registroPendiente,
    negocio,
    setNegocio,
    cargandoNegocio,
    errorNegocio,
    cargarNegocio
}) {
    if (ruta.vista === "cuenta") {
        return h(AuthPage, {
            usuario,
            negocio,
            onAuthChange: setUsuario,
            onPendingRegistration: registroPendiente,
            backendDisponible: estadoBackend.baseDeDatos,
            modoLocal: !estadoBackend.baseDeDatos
        });
    }

    if (ruta.vista === "novedades") {
        return h(NewsPage, { usuario, backendDisponible: estadoBackend.baseDeDatos });
    }
    const modoLocal = !estadoBackend.baseDeDatos && !usuario;
    const esVistaLocal = ["carga", "ranking", "historial", "graficos", "dto"].includes(ruta.vista);
    if (!usuario && !(modoLocal && esVistaLocal)) {
        return h("section", { className: "empty-view" },
            h("img", {
                src: "assets/images/pulso-de-ventas-mark.svg",
                alt: "",
                "aria-hidden": "true"
            }),
            h("h1", null, "Inicie sesion para continuar"),
            h("p", null, "El acceso a reportes, rankings y balances depende del rol asignado."),
            h("a", { className: "primary-link", href: "#/cuenta" }, "Ir al inicio de sesion")
        );
    }

    if (ruta.vista === "admin") {
        return h(AdminPage, { usuario });
    }

    if (ruta.vista === "negocio") {
        return h(BusinessPage, {
            usuario, negocio, backendDisponible: estadoBackend.baseDeDatos,
            cargando: cargandoNegocio, errorCarga: errorNegocio, recargar: cargarNegocio, onSave: setNegocio
        });
    }

    if (ruta.vista === "reportes") {
        return h(ReportsPage, { usuario });
    }

    if (ruta.vista === "balance") {
        if (!puedeGestionarBalances(usuario)) {
            return h("section", { className: "empty-view" },
                h("h1", null, "Acceso restringido"),
                h("p", null, "Balance esta disponible para administradores y referentes.")
            );
        }
        return h(BalancePage, {
            backendDisponible: estadoBackend.baseDeDatos,
            usuario
        });
    }

    if (ruta.vista === "vencimientos") return h(ExpiryPage, { usuario, backendDisponible: estadoBackend.baseDeDatos });

    if (ruta.vista === "inventario" || ruta.vista === "catalogo") {
        if (!puedeGestionarInventario(usuario)) {
            return h("section", { className: "empty-view" },
                h("h1", null, "Acceso restringido"),
                h("p", null, "Su rol no tiene acceso al inventario.")
            );
        }
        return h(CatalogPage, {
            productosReporte: productos,
            backendDisponible: estadoBackend.baseDeDatos
        });
    }

    if (ruta.vista === "carga") {
        if (!modoLocal && !puedeGuardarReportes(usuario)) return h("section", { className: "empty-view" },
            h("h1", null, "Acceso restringido"), h("a", { href: "#/historial" }, "Ir al historial de ventas"));
        return h(
            React.Fragment,
            null,
            h(UploadSection, { onGenerate: procesarArchivo, negocio: { ...negocio, nombre: identidad.descripcion },
                puedeAbrirGuardados: estadoBackend.baseDeDatos && puedeVerReportes(usuario),
                onLoadSaved: cargarReporteGuardado, abriendo: abriendoReporte, onSourceChange: cancelarCarga }),
            h(Mensaje, { mensaje }),
            reporteGuardado && h("p", { className: "loaded-report-status", role: "status" }, "Reporte activo: " + reporteGuardado.nombreArchivo + " · Guardado en el historial"),
            productos.length > 0 && !reporteGuardado &&
                h(ReportStorage, {
                    estado: estadoBackend,
                    usuario,
                    puedeGuardar: puedeGuardarReportes(usuario),
                    guardando: guardandoReporte,
                    mensaje: mensajeGuardado,
                    onSave: guardarReporte
                })
        );
    }

    if (!modoLocal && !puedeAnalizar(usuario)) {
        return h("section", { className: "empty-view" }, h("h1", null, "Acceso restringido"));
    }

    const herramientas = h(DateFilter, {
        fechas,
        fechaSeleccionada,
        onChange: setFechaSeleccionada
    });

    if (ruta.vista === "graficos") {
        if (!modoLocal && !puedeVerGraficos(usuario)) return h("section", { className: "empty-view" }, h("h1", null, "Acceso restringido"));
        return h(SalesChartsPage, { usuario, backendDisponible: estadoBackend.baseDeDatos, grupos, hayArchivo: productos.length > 0, herramientas });
    }

    if (["ranking", "historial"].includes(ruta.vista)) return h(SalesHistoryPage, {
        usuario, backendDisponible: estadoBackend.baseDeDatos, productos: productosVisibles, hayReporte: productos.length > 0, grupos, herramientas,
        nombreReporte: (reporteGuardado ? "Reporte guardado: " : "Archivo local: ") + nombreArchivo,
        cargando: abriendoReporte, cargar: cargarReporteGuardado, mensaje
    });

    if (!productos.length) {
        return h(SinReporte);
    }

    if (!productosVisibles.length) {
        return h(React.Fragment, null, herramientas, h("p", { className: "empty-period" }, "No hay ventas registradas para la fecha seleccionada."));
    }

    if (ruta.vista === "dto") {
        const grupo = grupos.find(item => String(item.dto) === ruta.dto);
        return h(
            React.Fragment,
            null,
            herramientas,
            grupo
                ? h(DtoPage, { grupo })
                : h("p", { className: "empty-period" }, "Seleccione un departamento desde el menu.")
        );
    }

    return h(React.Fragment, null, herramientas, h(RankingSection, { productos: productosVisibles }));
}

function SinReporte() {
    return h(
        "section",
        { className: "empty-view" },
        h("img", {
            src: "assets/images/pulso-de-ventas-mark.svg",
            alt: "",
            "aria-hidden": "true"
        }),
        h("h1", null, "Ningún reporte seleccionado"),
        h("a", { className: "primary-link", href: "#/historial" }, "Ir al historial de ventas")
    );
}

function Mensaje({ mensaje }) {
    return h("div", { id: "mensaje", className: mensaje.tipo, role: "status", "aria-live": "polite" }, mensaje.texto);
}

function obtenerTemaInicial() {
    const preferenciaGuardada = obtenerTemaGuardado();
    if (preferenciaGuardada) return preferenciaGuardada;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function obtenerTemaGuardado() {
    try {
        return window.localStorage ? window.localStorage.getItem("pulsoTema") : "";
    } catch (error) {
        return "";
    }
}

function guardarTema(tema) {
    try {
        if (window.localStorage) window.localStorage.setItem("pulsoTema", tema);
    } catch (error) {
        // Safari puede bloquear almacenamiento en algunos contextos.
    }
}

function obtenerFechasDisponibles(productos) {
    const fechas = new Map();

    productos.forEach(producto => {
        const ventasPorFecha = producto.VentasPorFecha || {};
        Object.keys(ventasPorFecha).forEach(clave => {
            const venta = ventasPorFecha[clave];
            fechas.set(venta.fecha, {
                clave: venta.fecha,
                etiqueta: venta.etiqueta
            });
        });
    });

    return Array.from(fechas.values()).sort((a, b) => a.clave.localeCompare(b.clave));
}

function filtrarProductosPorFecha(productos, fechaSeleccionada) {
    if (fechaSeleccionada === "semana") return productos;

    return productos
        .map(producto => {
            const ventaDiaria = producto.VentasPorFecha ? producto.VentasPorFecha[fechaSeleccionada] : null;
            if (!ventaDiaria) return null;

            return {
                ...producto,
                UniKg: ventaDiaria.UniKg,
                VentaTotal: ventaDiaria.VentaTotal,
                VentaOriginal: ventaDiaria.VentaTotal
            };
        })
        .filter(producto => producto && (producto.UniKg !== 0 || producto.VentaTotal !== 0))
        .sort(compararProductosRanking);
}

function obtenerRutaActual() {
    const partes = window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const vista = partes[0] || "cuenta";
    const vistasValidas = [
        "novedades",
        "carga",
        "ranking",
        "historial",
        "graficos",
        "dto",
        "balance",
        "vencimientos",
        "inventario",
        "negocio",
        "catalogo",
        "cuenta",
        "admin",
        "reportes"
    ];

    return {
        vista: vistasValidas.includes(vista) ? vista : "cuenta",
        dto: partes[1] ? decodeURIComponent(partes[1]) : ""
    };
}
