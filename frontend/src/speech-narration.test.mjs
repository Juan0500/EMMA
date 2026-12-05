import test from "node:test";
import assert from "node:assert/strict";
import { textoParaVoz } from "./speech-narration.js";

test("saldo se convierte en resumen hablado", () => {
 const texto = textoParaVoz({ content:"Tu saldo", view:{kind:"balance", saldo:3455000,inicial:2000000,ingresos:1500000,gastos:45000}});
 assert.match(texto, /34.550 pesos/);
 assert.match(texto, /Ingresos/);
});
test("tareas y movimientos incluyen contenido y no solo título", () => {
 assert.match(textoParaVoz({content:"Tareas",view:{kind:"tasks",status:"pendientes",items:[{descripcion:"Estudiar",fecha:"mañana"}]}}), /Estudiar/);
 assert.match(textoParaVoz({content:"Movimientos",view:{kind:"movements",items:[{id:4,tipo:"gasto",monto:20000,categoria:"Transporte",fecha:"ayer"}]}}), /Transporte/);
});
