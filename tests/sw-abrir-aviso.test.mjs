// r180: el service worker solo pasa a la app un identificador de aviso VALIDADO; nunca una URL del payload.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const src = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const pick = (start, end) => { const a = src.indexOf(start), b = src.indexOf(end, a); assert.ok(a >= 0 && b > a, start); return src.slice(a, b); };
const code = pick("const GYSTE_UUID=", "\n") + "\n" + pick("function resolveDestination(p){", "const PUSH_DB=");
const ctx = {}; vm.createContext(ctx); vm.runInContext(code + ";globalThis.r=resolveDestination;", ctx);
const ID = "f0000000-0000-4000-8000-000000000001";
test("mención/publicación: lleva el id del aviso", () => {
  assert.deepEqual({ ...ctx.r({ kind: "mention", noticeId: ID }) }, { type: "notices", noticeId: ID });
});
test("romper: url o id falso en el aviso se ignoran", () => {
  assert.deepEqual({ ...ctx.r({ kind: "post", noticeId: "https://malo.example/x", url: "https://malo.example" }) }, { type: "notices", noticeId: "" });
  assert.deepEqual({ ...ctx.r(null) }, { type: "notices", noticeId: "" });
});
test("open window: ?abrir= con id, ?avisos=1 sin id", () => {
  assert.match(src, /if\(noticeId\)url\.searchParams\.set\("abrir",noticeId\);else url\.searchParams\.set\("avisos","1"\);/);
});
