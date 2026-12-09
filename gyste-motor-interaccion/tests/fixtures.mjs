// Fixtures compartidos de las pruebas del motor: se construyen desde
// la semilla REAL entregada (datos/semilla.json, commit 1701124),
// nunca desde un censo inventado para las pruebas.
import { readFileSync } from "node:fs";
import {
  construirTodasLasPersonalidades,
  indicePersonalidades,
} from "../modulos/gyste-motor-personalidad-v01.mjs";

export const semilla = JSON.parse(readFileSync(
  new URL("../../gyste-semilla-social/datos/semilla.json", import.meta.url),
  "utf8"));

export const personalidades = construirTodasLasPersonalidades(semilla);
export const indice = indicePersonalidades(personalidades);

export function personalidadDeTema(tema, tipo = "personal") {
  return personalidades.find((p) => p.tema === tema && p.tipo === tipo)
    || personalidades.find((p) => p.tema === tema);
}

export const USUARIO_REAL = "11111111-2222-3333-4444-555555555555";
export const T0 = 1_767_000_000_000; // instante fijo: pruebas deterministas
