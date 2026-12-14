import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import {
  busquedasRespaldo,
  frasePrecio,
  fraseSaldo,
  interpretarSinIA,
  limpiarOrden,
  ordenDeGemini,
  ordenDeRespuesta,
  peticionClaude,
  peticionGemini,
  respuestaVoz,
  textoTrasPalabra,
} from "../src/lib/asistente";
import { filasALineas } from "../src/lib/venta-rapida";

test("asistente: la palabra «Alex» separa la orden", () => {
  assert.equal(
    textoTrasPalabra("Alex, busca el precio del filtro"),
    "busca el precio del filtro",
  );
  assert.equal(textoTrasPalabra("Ok Álex cuánto cuesta"), "cuanto cuesta");
  assert.equal(textoTrasPalabra("Alexmar"), "");
  assert.equal(textoTrasPalabra("Alejandro vino ayer"), null);
  assert.equal(textoTrasPalabra("buenos días"), null);
});

test("asistente: sin IA entiende precios y cargas sencillas", () => {
  assert.deepEqual(
    interpretarSinIA("Alex, busca el precio de la tapa de gasolina de Tritón"),
    {
      accion: "precio",
      producto: "tapa gasolina triton",
      cantidad: "1",
      cliente: "",
      nota: "",
    },
  );
  assert.equal(
    interpretarSinIA("¿Cuánto cuesta el retrovisor del Corolla?").producto,
    "retrovisor corolla",
  );
  assert.deepEqual(
    interpretarSinIA(
      "Alex quiero que agregues a la hija del cliente Armando Rujano dos bombillos H4",
    ),
    {
      accion: "cargar",
      producto: "bombillos h4",
      cantidad: "2",
      cliente: "armando rujano",
      nota: "Lo llevó su hija",
    },
  );
  const o = interpretarSinIA(
    "Alex, carga un filtro de aceite a Armando Rujano",
  );
  assert.equal(o.accion, "cargar");
  assert.equal(o.cliente, "armando rujano");
  assert.equal(o.producto, "filtro aceite");
  assert.equal(o.cantidad, "1");
  assert.equal(interpretarSinIA("hola qué tal").accion, "desconocido");
});

test("asistente: cuenta de un cliente y precios dichos de otras formas", () => {
  for (const f of [
    "Alex, la cuenta de Armando Rujano",
    "Alex dame la cuenta de Armando Rujano",
    "cuánto debe Armando Rujano",
    "Alex, muéstrame el saldo del cliente Armando Rujano",
  ])
    assert.deepEqual(
      [interpretarSinIA(f).accion, interpretarSinIA(f).cliente],
      ["cuenta", "armando rujano"],
      f,
    );
  for (const f of [
    "Alex, el precio de los faros gelaterios vivos",
    "Alex dame el precio de los faros gelaterios vivos",
    "los faros gelaterios vivos cuánto cuestan",
  ])
    assert.deepEqual(
      [interpretarSinIA(f).accion, interpretarSinIA(f).producto],
      ["precio", "faros gelaterios vivos"],
      f,
    );
  assert.equal(
    interpretarSinIA("Alex busca la tapa de gasolina").producto,
    "tapa gasolina",
  );
  // "carga … a la cuenta de …" sigue siendo una carga, no una consulta.
  assert.equal(
    interpretarSinIA("carga un filtro a la cuenta de Armando Rujano").accion,
    "cargar",
  );
  assert.deepEqual(busquedasRespaldo("faros gelaterios vivos").slice(0, 4), [
    "faro gelaterio vivo",
    "gelaterios vivos",
    "faros vivos",
    "faros gelaterios",
  ]);
  assert.deepEqual(busquedasRespaldo("faros"), ["faro"]);
  assert.deepEqual(busquedasRespaldo("faro"), []);
  assert.equal(
    fraseSaldo("Armando", "40.5"),
    "Armando debe 40 dólares con 50.",
  );
  assert.equal(fraseSaldo("Armando", "0"), "Armando no debe nada.");
  assert.equal(
    limpiarOrden({ accion: "cuenta", cliente: "Ana" }).cliente,
    "Ana",
  );
});

test("asistente: la respuesta de la IA se valida antes de usarla", () => {
  const r = {
    content: [
      { type: "text", text: "..." },
      {
        type: "tool_use",
        name: "orden",
        input: {
          accion: "cargar",
          producto: "tapa gasolina triton",
          cantidad: "2,5",
          cliente: "Armando Rujano",
          nota: "Lo llevó su hija",
        },
      },
    ],
  };
  assert.deepEqual(ordenDeRespuesta(r), {
    accion: "cargar",
    producto: "tapa gasolina triton",
    cantidad: "2.5",
    cliente: "Armando Rujano",
    nota: "Lo llevó su hija",
  });
  assert.equal(limpiarOrden({ accion: "borrar_todo" }).accion, "desconocido");
  assert.equal(
    limpiarOrden({ accion: "precio", cantidad: "-3" }).cantidad,
    "1",
  );
  assert.equal(limpiarOrden({ accion: "precio", cliente: "X" }).cliente, "");
  assert.equal(ordenDeRespuesta({}).accion, "desconocido");
  const p = peticionClaude("x".repeat(900));
  assert.equal(p.messages[0].content.length, 500);
  assert.deepEqual(p.tool_choice, { type: "tool", name: "orden" });
});

test("asistente: con Google Gemini pide JSON y valida la respuesta", () => {
  const p = peticionGemini("x".repeat(900));
  assert.equal(p.contents[0].parts[0].text.length, 500);
  assert.equal(p.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(p.generationConfig.responseSchema.properties.accion.enum, [
    "precio",
    "cargar",
    "cuenta",
    "inventario",
    "desconocido",
  ]);
  assert.match(p.systemInstruction.parts[0].text, /en JSON/);
  const r = {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                accion: "cuenta",
                producto: "",
                cantidad: "1",
                cliente: "Armando Rujano",
                nota: "",
              }),
            },
          ],
        },
      },
    ],
  };
  assert.deepEqual(ordenDeGemini(r), {
    accion: "cuenta",
    producto: "",
    cantidad: "1",
    cliente: "Armando Rujano",
    nota: "",
  });
  assert.equal(
    ordenDeGemini({
      candidates: [{ content: { parts: [{ text: "no es json" }] } }],
    }).accion,
    "desconocido",
  );
  assert.equal(ordenDeGemini({}).accion, "desconocido");
});

test("asistente: confirmar o cancelar con la voz y precio hablado", () => {
  assert.equal(respuestaVoz("sí, confirma"), "confirmar");
  assert.equal(respuestaVoz("Confirmar"), "confirmar");
  assert.equal(respuestaVoz("cancela"), "cancelar");
  assert.equal(respuestaVoz("carga otro"), null);
  assert.equal(
    frasePrecio("Tapa", "12.5000"),
    "Tapa cuesta 12 dólares con 50.",
  );
  assert.equal(frasePrecio("Tapa", "8"), "Tapa cuesta 8 dólares.");
  assert.equal(frasePrecio("Tapa", null), "Tapa no tiene precio cargado.");
});

const admin = "11111111-1111-4111-8111-111111111111",
  cliente = "22222222-2222-4222-8222-222222222222",
  producto = "44444444-4444-4444-8444-444444444444";
async function rpc(db: PGlite, n: string, p: unknown[] = []) {
  return (
    await db.query<{ r: any }>(
      `select public.${n}(${p.map((_, i) => "$" + (i + 1)).join(",")}) r`,
      p,
    )
  ).rows[0].r;
}
const json = (db: PGlite, n: string, p: unknown) =>
  rpc(db, n, [JSON.stringify(p)]);

test("asistente: lo dictado encuentra cliente y producto, y la carga queda con su nota", async () => {
  const db = new PGlite({ extensions: { pg_trgm, unaccent } });
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create schema extensions;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.usuario',true),'')::uuid$$;`,
    );
    for (const f of (await readdir("supabase/migrations"))
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
    await db.exec(
      `insert into auth.users values('${admin}','admin@example.com');
       insert into alexmar.perfiles values('${admin}','Admin','administrador',true);
       insert into alexmar.clientes(id,nombre) values('${cliente}','Armando Rujano'),(gen_random_uuid(),'Ana Ruiz');
       insert into alexmar.productos(id,nombre) values('${producto}','Tapa de gasolina Mitsubishi Tritón'),(gen_random_uuid(),'Filtro de aceite Corolla'),('55555555-5555-4555-8555-555555555555','Faros laterales vivo LED'),('66666666-6666-4666-8666-666666666666','Bombillo H4 halógeno');
       insert into alexmar.variantes(id,producto_id,nombre,precio) values('${producto}','${producto}','Principal',12.5),('55555555-5555-4555-8555-555555555555','55555555-5555-4555-8555-555555555555','Principal',30),('66666666-6666-4666-8666-666666666666','66666666-6666-4666-8666-666666666666','Principal',4);
       set app.usuario='${admin}';set role authenticated;`,
    );
    const o = interpretarSinIA(
      "Alex, agrega a la hija del cliente Armando Rujano una tapa de gasolina de Tritón",
    );
    const cs = await json(db, "buscar_clientes", {
      q: o.cliente,
      pagina: 1,
      estado: "activos",
    });
    assert.equal(cs.filas[0].id, cliente);
    const ps = await json(db, "buscar_productos", {
      q: o.producto,
      pagina: 1,
      estado: "activos",
    });
    assert.equal(ps.filas[0].variante_id, producto);
    const lineas = filasALineas([
      {
        clave: "1",
        cantidad: o.cantidad,
        descripcion: ps.filas[0].nombre,
        precio: String(ps.filas[0].precio),
        variante_id: producto,
        tipo: "producto",
      },
    ]).map((l) => ({ ...l, seccion: o.nota }));
    await json(db, "emitir_factura_rapida", {
      id: randomUUID(),
      version: 0,
      cliente_id: cliente,
      condicion: "credito",
      moneda: "USD",
      descuento: "0",
      abono: "0",
      metodo_pago: "",
      lineas,
      observaciones: "",
      permite_gratis: false,
    });
    const e = await rpc(db, "estado_cliente", [cliente]);
    assert.equal(String(Number(e.final)), "12.5");
    const ls = await rpc(db, "lineas_cuenta_cliente", [
      cliente,
      `{${e.filas.map((f: { id: string }) => f.id).join(",")}}`,
    ]);
    assert.equal(ls[0].lineas[0].seccion, "Lo llevó su hija");
    // "la cuenta de Armando Rujano": solo lectura del saldo.
    const cuenta = interpretarSinIA("Alex, la cuenta de Armando Rujano");
    const c2 = await json(db, "buscar_clientes", {
      q: cuenta.cliente,
      pagina: 1,
      estado: "activos",
    });
    assert.equal(
      String(Number((await rpc(db, "estado_cliente", [c2.filas[0].id])).final)),
      "12.5",
    );
    // Una palabra mal dictada deja la búsqueda vacía; el respaldo la encuentra.
    const faros = interpretarSinIA("precio de los faros gelaterios vivos");
    const buscar = async (q: string) =>
      (await json(db, "buscar_productos", { q, pagina: 1, estado: "activos" }))
        .filas as { nombre: string }[];
    assert.equal((await buscar(faros.producto)).length, 0);
    const respaldo = (
      await Promise.all(busquedasRespaldo(faros.producto).map(buscar))
    ).flat();
    assert.equal(respaldo[0].nombre, "Faros laterales vivo LED");
    // "qué bombillos tengo en el inventario" encuentra el producto en singular.
    const inv = interpretarSinIA("que bombillos tengo en el inventario");
    assert.equal(
      (await buscar(inv.producto))[0].nombre,
      "Bombillo H4 halógeno",
    );
  } finally {
    await db.close();
  }
});
