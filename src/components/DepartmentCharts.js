import { formatoMoneda } from "../lib/formatters.js";

const h = React.createElement;

export function DepartmentCharts({ grupos = [], datos, comparar = false, etiqueta = "Venta en pesos" }) {
    const filas = datos || grupos.map(grupo => ({ id: grupo.dto, nombre: grupo.departamento, venta: grupo.ventaTotal }))
        .sort((a, b) => b.venta - a.venta);
    const valores = filas.flatMap(fila => [fila.venta, ...(comparar ? [fila.ventaBase] : [])]).filter(valor => typeof valor === "number" && Number.isFinite(valor));
    const maximo = Math.max(0, ...valores.map(Math.abs));
    const negativos = valores.some(valor => valor < 0);
    return h("div", { className: "department-bar-chart cash-bar-chart", role: "list", "aria-label": etiqueta },
        filas.map(fila => h("div", { key: fila.id, className: "department-bar-row", role: "listitem" },
            h("div", { className: "department-bar-label" },
                h("strong", null, fila.nombre),
                h("span", null, (comparar ? "Seleccionada: " : "") + importe(fila.venta)),
                comparar && h("small", null, "Base: " + importe(fila.ventaBase))
            ),
            h("div", { className: "cash-bars" },
                h(Barra, { valor: fila.venta, maximo, negativos, clase: "actual", etiqueta: fila.nombre + ": " + importe(fila.venta) }),
                comparar && h(Barra, { valor: fila.ventaBase, maximo, negativos, clase: "base", etiqueta: fila.nombre + " (base): " + importe(fila.ventaBase) })
            )
        )),
        !filas.length && h("p", { className: "chart-empty" }, "No hay ventas para mostrar.")
    );
}

function Barra({ valor, maximo, negativos, clase, etiqueta }) {
    const falta = valor === null || valor === undefined;
    const ancho = falta || !maximo ? 0 : Math.abs(valor) / maximo * (negativos ? 50 : 100);
    const izquierda = negativos ? valor < 0 ? 50 - ancho : 50 : 0;
    return h("div", { className: "department-bar-track cash-track" + (falta ? " missing" : ""), role: "img", "aria-label": etiqueta },
        negativos && h("i", { className: "cash-zero", "aria-hidden": true }),
        !falta && h("span", { className: "department-bar-fill " + clase + (valor < 0 ? " negative" : ""), style: { width: ancho + "%", left: izquierda + "%" } })
    );
}

function importe(valor) { return valor === null || valor === undefined ? "Sin datos" : formatoMoneda.format(valor); }
