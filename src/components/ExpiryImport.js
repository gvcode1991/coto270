import { leerListaVencimientos } from "../lib/expiry.js";
import { importarVencimientos } from "../lib/expiryApi.js";

const { useEffect, useRef, useState } = React;
const h = React.createElement;

export function ExpiryImport({ onImported, bloqueado }) {
    const [libro, setLibro] = useState(null), [hoja, setHoja] = useState("");
    const [lista, setLista] = useState([]), [error, setError] = useState("");
    const [ocupado, setOcupado] = useState(false);
    const lectura = useRef(0);
    useEffect(() => () => { lectura.current++; }, []);
    const seleccionarHoja = (workbook, nombre) => {
        setHoja(nombre); setLista([]); setError("");
        try {
            const worksheet = workbook.Sheets[nombre];
            if (worksheet["!fullref"] && worksheet["!fullref"] !== worksheet["!ref"]) throw new Error("La hoja supera el límite de filas. Usá una lista de hasta 5000 productos.");
            setLista(leerListaVencimientos(XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" })));
        }
        catch (fallo) { setError(fallo.message); }
    };
    const abrir = async archivo => {
        const turno = ++lectura.current;
        setLibro(null); setLista([]); setError("");
        if (!archivo) return;
        if (archivo.size > 10 * 1024 * 1024) { setError("La planilla no puede superar 10 MB."); return; }
        setOcupado(true);
        try {
            const contenido = await archivo.arrayBuffer();
            if (turno !== lectura.current) return;
            const workbook = XLSX.read(contenido, { type: "array", sheetRows: 6000 });
            if (!workbook.SheetNames.length) throw new Error("La planilla no tiene hojas.");
            setLibro(workbook); seleccionarHoja(workbook, workbook.SheetNames[0]);
        } catch { if (turno === lectura.current) setError("No se pudo leer la planilla. Revisá que sea Excel u ODS válido."); }
        finally { if (turno === lectura.current) setOcupado(false); }
    };
    const importar = async () => {
        if (!lista.length || ocupado || bloqueado) return;
        const turno = ++lectura.current;
        setOcupado(true); setError("");
        try { const datos = await importarVencimientos(lista); if (turno === lectura.current) { setLibro(null); setLista([]); onImported(datos.mensaje); } }
        catch (fallo) { if (turno === lectura.current) setError(fallo.message); }
        finally { if (turno === lectura.current) setOcupado(false); }
    };
    return h("details", { className: "expiry-import" },
        h("summary", null, "Importar lista de productos · Departamento 25"),
        h("div", { className: "sales-controls" },
            h("label", null, "Archivo de productos", h("input", { type: "file", accept: ".xlsx,.xls,.ods", disabled: ocupado || bloqueado, onChange: e => abrir(e.target.files[0]) })),
            libro && h("label", null, "Hoja de productos", h("select", { value: hoja, disabled: ocupado || bloqueado, onChange: e => seleccionarHoja(libro, e.target.value) }, libro.SheetNames.map(nombre => h("option", { key: nombre, value: nombre }, nombre))))
        ),
        ocupado && h("p", { role: "status" }, "Procesando lista…"),
        error && h("p", { className: "auth-message error", role: "alert" }, error),
        lista.length > 0 && h("div", { className: "expiry-import-preview" },
            h("p", { className: "result-count" }, lista.length + " productos · Panadería terceros"),
            h("ul", null, lista.slice(0, 3).map(p => h("li", { key: p.PLU }, p.PLU + " · " + p.Producto))),
            h("button", { type: "button", disabled: ocupado || bloqueado, onClick: importar }, "Importar productos")
        )
    );
}
