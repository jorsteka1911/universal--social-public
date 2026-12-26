import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const i = html.indexOf("function scamSignals(raw){"), src = html.slice(i, html.indexOf("const assistLangs=", i));
const scan = new Function(src + ";return scamSignals;")();
test("detecta los timos más corrientes, de tú y de usted", () => {
  for (const [t, re] of [
    ["Su paquete está retenido. Pague 2 € ya en este enlace: bit.ly/xyz y envíe su código", /paquete/],
    ["CORREOS: su envío está pendiente. Abone las tasas en https://correos-pago.example", /paquete/],
    ["Entre en bit.ly/abc123", /Enlace/],
    ["Envíenos el código que le ha llegado", /claves/],
    ["Su cuenta ha sido suspendida, verifique sus datos", /Presión/],
    ["Hola mamá, cambié de número, hazme un bizum", /familiar/],
    ["Has ganado un premio, paga la comisión", /Premio/]
  ]) assert.ok(scan(t).some(x => re.test(x)), t + " → " + scan(t));
});
test("no alarma con mensajes normales", () => {
  for (const t of ["El paquete llega mañana, qué ilusión", "Tengo un pedido pendiente en la panadería", "Mamá, te envío una foto", "¿Comiste ya? ❤️", "Mira https://www.agenciasinc.es/Noticias", "Me tienes que enviar la receta del arroz", "Escríbeme a ana@bit.ly/x", "Hoy pagué el alquiler"]) assert.deepEqual(scan(t), [], t);
});
