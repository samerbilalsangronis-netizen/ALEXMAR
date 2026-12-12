import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acomodarNota,
  nombreImagenNota,
  paginarLineas,
} from "../src/lib/nota-imagen";
// Medidor simple: cada letra mide 10 (negrita 12).
const medir = (t: string, e: { negrita?: boolean }) =>
  Array.from(t).length * (e.negrita ? 12 : 10);
const texto = (l: { texto: string }[]) => l.map((t) => t.texto).join("");
test("nota en imagen: corta por palabras, respeta saltos y conserva estilos", () => {
  const lineas = acomodarNota(
    [
      { texto: "Comprar filtros ", color: "#b42318", negrita: true },
      { texto: "y luces\n\nLlamar a Pedro ⭐", fondo: "#fff1a8" },
    ],
    200,
    medir,
  );
  assert.deepEqual(lineas.map(texto), [
    "Comprar filtros",
    "y luces",
    "",
    "Llamar a Pedro ⭐",
  ]);
  assert.equal(lineas[0][0].color, "#b42318");
  assert.equal(lineas[0][0].negrita, true);
  assert.equal(lineas[1][2].fondo, "#fff1a8");
  assert.ok(lineas.flat().every((t) => t.x + t.ancho <= 200));
});
test("nota en imagen: palabras enormes se cortan y las notas largas se paginan", () => {
  const lineas = acomodarNota([{ texto: "x".repeat(45) }], 200, medir);
  assert.deepEqual(lineas.map(texto), [
    "x".repeat(20),
    "x".repeat(20),
    "x".repeat(5),
  ]);
  const muchas = acomodarNota(
    [{ texto: Array.from({ length: 70 }, (_, i) => "L" + i).join("\n") }],
    200,
    medir,
  );
  assert.deepEqual(
    paginarLineas(muchas, 32).map((p) => p.length),
    [32, 32, 6],
  );
  assert.equal(
    nombreImagenNota("Pedido de luces ¡Tritón!"),
    "nota-pedido-de-luces-triton.png",
  );
  assert.equal(nombreImagenNota("", 2, 3), "nota-alexmar-2.png");
});
