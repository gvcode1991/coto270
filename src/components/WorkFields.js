import { CAMPOS_LABORALES } from "../lib/account.js";

const h = React.createElement;
export function WorkFields({ datos, cambiar }) {
    return h(React.Fragment, null, CAMPOS_LABORALES.map(campo => h("label", { key: campo.nombre },
        h("span", null, campo.label),
        h("input", { type: "text", required: true, maxLength: campo.maxLength, autoComplete: campo.autoComplete,
            value: datos[campo.nombre] || "", onChange: e => cambiar(campo.nombre, e.target.value) })
    )));
}
