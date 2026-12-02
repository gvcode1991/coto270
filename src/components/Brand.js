const h = React.createElement;

export function Brand({ className = "" }) {
    return h("a", { href: "#/novedades", className: `brand-lockup ${className}`, "aria-label": "Ir a novedades" },
        h("img", { src: "assets/images/pulso-de-ventas-mark.svg", alt: "Pulso de Ventas", width: 40, height: 40 }),
        h("span", { "aria-hidden": "true" }, "Pulso de Ventas")
    );
}
