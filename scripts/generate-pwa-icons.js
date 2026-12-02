import { chromium } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const destino = new URL("../assets/pwa/", import.meta.url);
const svg = await readFile(new URL("../assets/images/pulso-de-ventas-mark.svg", import.meta.url), "utf8");
await mkdir(destino, { recursive: true });
const browser = await chromium.launch();
try {
    for (const [nombre, lado, maskable] of [["icon-192.png", 192], ["icon-512.png", 512], ["icon-maskable-512.png", 512, true], ["apple-touch-icon.png", 180]]) {
        const page = await browser.newPage({ viewport: { width: lado, height: lado }, deviceScaleFactor: 1 });
        await page.setContent(`<html><body style="margin:0;background:${maskable ? "#a7efbc" : "#101613"};width:100vw;height:100vh;display:grid;place-items:center"><div style="width:${maskable ? 100 : 75}%;line-height:0">${svg}</div></body></html>`);
        await page.screenshot({ path: fileURLToPath(new URL(nombre, destino)), omitBackground: false });
        await page.close();
    }
} finally { await browser.close(); }
console.log("Iconos PWA generados desde el nuevo logo vectorial local.");
