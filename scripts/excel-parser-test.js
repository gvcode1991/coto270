import assert from "node:assert/strict";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { obtenerProductos } from "../src/lib/excelParser.js";

function conTotal(conFechas = true) {
    const dias = Array.from({ length: 7 }, (_, i) => `2026-11-${23 + i}`);
    return [
        ["Departamento", "Grupo", "Producto", "", ...dias.flatMap(dia => [conFechas ? dia : "", ""]), "Total", ""],
        ["", "", "", "", ...Array.from({ length: 8 }, () => ["Unidades Venta", "$ Venta PVP"]).flat()],
        ["023 PANADERIA", "PAN", 101, "PAN 1 UNI", ...[1, 2, 3, 4, 5, 6, 7].flatMap(n => [n, n * 1000]), 28, 28000]
    ];
}

test("suma cada dia una vez y no vuelve a sumar la columna Total del reporte", () => {
    const [producto] = obtenerProductos(conTotal());
    assert.equal(producto.PLU, "101");
    assert.equal(producto.UniKg, 28);
    assert.equal(producto.VentaTotal, 28000);
    assert.deepEqual(Object.keys(producto.VentasPorFecha), Array.from({ length: 7 }, (_, i) => `2026-11-${23 + i}`));
    assert.equal(Object.values(producto.VentasPorFecha).reduce((total, dia) => total + dia.VentaTotal, 0), producto.VentaTotal);
});

test("tambien excluye el total duplicado cuando no hay fechas en el encabezado", () => {
    const [producto] = obtenerProductos(conTotal(false));
    assert.equal(producto.UniKg, 28);
    assert.equal(producto.VentaTotal, 28000);
    assert.deepEqual(producto.VentasPorFecha, {});
});

test("un reporte que solo tiene totales conserva esos valores sin inventar dias", () => {
    const [producto] = obtenerProductos([
        ["Departamento", "PLU", "Producto", "Total Unidades Venta", "Total Venta PVP"],
        ["25 PANADERIA", 101, "PAN 1 UNI", 3, 1200]
    ]);
    assert.equal(producto.UniKg, 3);
    assert.equal(producto.VentaTotal, 1200);
    assert.deepEqual(producto.VentasPorFecha, {});
});

test("respeta los encabezados PVP y no agrega gramajes, costos ni existencias", () => {
    const [producto] = obtenerProductos([
        ["Departamento", "PLU", "Producto", "Contenido", "Unidades Venta", "$ Venta PVP", "Costo", "Existencias"],
        ["25 PANADERIA", 101, "BARRITA 200 GRM", 200, 1, 5300, 9000000, 8000000]
    ]);
    assert.equal(producto.PLU, "101");
    assert.equal(producto.UniKg, 1);
    assert.equal(producto.VentaTotal, 5300);
});

test("las celdas ODS vacias repetidas no desplazan PLU, producto ni dinero", () => {
    const texto = valor => `<table:table-cell office:value-type="string"><text:p>${valor}</text:p></table:table-cell>`;
    const numero = valor => `<table:table-cell office:value-type="float" office:value="${valor}"><text:p>${valor}</text:p></table:table-cell>`;
    const vacias = cantidad => `<table:table-cell table:number-columns-repeated="${cantidad}"/>`;
    const fila = contenido => `<table:table-row>${contenido}</table:table-row>`;
    const xml = `<?xml version="1.0"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:spreadsheet><table:table table:name="Ventas">${
        fila(texto("Departamento") + texto("Grupo") + texto("Producto")) +
        fila(vacias(4) + texto("Unidades Venta") + texto("$ Venta PVP")) +
        fila(texto("25 PANADERIA") + texto("PAN") + numero(101) + texto("PAN 1 UNI") + numero(3) + numero(1200)) +
        fila(vacias(2) + numero(102) + texto("PASTAS 1 KGM") + numero(1.25) + numero(2500))
    }</table:table></office:spreadsheet></office:body></office:document>`;
    const libro = XLSX.read(xml, { type: "string" });
    const filas = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1, defval: "" });
    assert.equal(filas[1][4], "Unidades Venta");
    assert.equal(filas[3][2], 102);
    assert.deepEqual(obtenerProductos(filas).map(p => [p.PLU, p.Producto, p.UniKg, p.VentaTotal]), [
        ["101", "PAN 1 UNI", 3, 1200], ["102", "PASTAS 1 KGM", 1.25, 2500]
    ]);
});

test("no transforma nombres en PLU y conserva cantidades con venta cero o negativa", () => {
    const productos = obtenerProductos([
        ["Departamento", "PLU", "Producto", "Unidades Venta", "$ Venta PVP"],
        ["25 PANADERIA", "NOMBRE SIN CODIGO", "PAN 1 UNI", 1000, 9000000],
        ["25 PANADERIA", 101, "PAN 1 UNI", 2, -50],
        ["25 PANADERIA", 102, "PAN 1 UNI", 1, 0]
    ]);
    assert.deepEqual(productos.map(p => [p.PLU, p.UniKg, p.VentaTotal]), [["101", 2, -50], ["102", 1, 0]]);
});

test("procesar dos archivos usa solo las filas del segundo, sin mutar ni acumular resultados", () => {
    const filas = conTotal();
    const copia = structuredClone(filas);
    const primero = obtenerProductos(filas);
    const segundo = obtenerProductos([
        ["Departamento", "PLU", "Producto", "Unidades Venta", "$ Venta PVP"],
        ["28 PASTAS", 999, "PASTAS 1 KGM", 1.5, 3000]
    ]);
    assert.deepEqual(filas, copia);
    assert.equal(primero[0].VentaTotal, 28000);
    assert.equal(segundo.length, 1);
    assert.equal(segundo[0].PLU, "999");
    assert.equal(segundo[0].VentaTotal, 3000);
});
