import { SavedReportPicker } from "./SavedReportPicker.js";

const { useState } = React;
const h = React.createElement;

export function UploadSection({ onGenerate, negocio, puedeAbrirGuardados, onLoadSaved, abriendo, onSourceChange }) {
    const [archivo, setArchivo] = useState(null);
    const [origen, setOrigen] = useState("archivo");

    return h(
        "section",
        { id: "carga", className: "tool-section" },
        h(
            "div",
            { className: "app-hero" },
            h("img", {
                className: "app-hero-logo",
                src: "assets/images/pulso-de-ventas-mark.svg",
                alt: "Pulso de Ventas"
            }),
            h("div", null,
                h("p", { className: "page-eyebrow" }, "Pulso de Ventas"),
                h("h1", null, "Analizá tus ventas"),
                h("p", { className: "app-hero-description" }, `Consultá las ventas de ${negocio.nombre} por producto y departamento.`)
            )
        ),
        h(
            "div",
            { className: "upload-panel" },
            puedeAbrirGuardados && h("div", { className: "comparison-tabs", role: "group", "aria-label": "Origen del reporte" },
                [["archivo", "Archivo local"], ["guardado", "Reporte guardado"]].map(([valor, texto]) => h("button", {
                    key: valor, type: "button", className: origen === valor ? "active" : "", "aria-pressed": origen === valor,
                    onClick: () => { onSourceChange(); setOrigen(valor); }
                }, texto))),
            origen === "guardado" && puedeAbrirGuardados
                ? h(SavedReportPicker, { onLoad: onLoadSaved, abriendo })
                : h(React.Fragment, null,
            h("label", { htmlFor: "archivo" }, "Archivo de ventas"),
            h("p", { id: "archivo-ayuda", className: "field-hint" }, "Excel u ODS"),
            h("input", {
                type: "file",
                id: "archivo",
                accept: ".xlsx,.xls,.ods",
                "aria-describedby": "archivo-ayuda",
                onChange: event => { onSourceChange(); setArchivo(event.target.files[0] || null); }
            }),
            h(
                "button",
                { id: "generarRanking", type: "button", onClick: () => onGenerate(archivo) },
                h("span", null, "Cargar reporte")
            )
            )
        )
    );
}
