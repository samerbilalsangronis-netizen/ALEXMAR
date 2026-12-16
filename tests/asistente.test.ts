import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import {
  correccionOrden,
  limpiarHistorial,
  peticionGeminiNegocio,
  resumenSinIA,
  textoARecordar,
  textoDeRespuesta,
  busquedasRespaldo,
  frasePrecio,
  fraseSaldo,
  interpretarSinIA,
  limpiarOrden,
  ordenDeGemini,
  ordenDeRespuesta,
  peticionClaude,
  peticionGemini,
  esRepetir,
  respuestaVoz,
  sacarMetodo,
  sacarMonto,
  textoTrasPalabra,
} from "../src/lib/asistente";
import { filasALineas, totalRapido } from "../src/lib/venta-rapida";
import { textoClima, textoHora } from "../src/lib/clima";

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
      monto: "",
      metodo: "",
      concepto: "",
      respuesta: "",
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
      monto: "",
      metodo: "",
      concepto: "",
      respuesta: "",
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
          monto: "",
          metodo: "",
          concepto: "",
          respuesta: "",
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
    monto: "",
    metodo: "",
    concepto: "",
    respuesta: "",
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
    "abono",
    "venta",
    "gasto",
    "hora",
    "clima",
    "general",
    "negocio",
    "recordar",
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
                monto: "",
                metodo: "",
                concepto: "",
                respuesta: "",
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
    monto: "",
    metodo: "",
    concepto: "",
    respuesta: "",
  });
  assert.equal(
    ordenDeGemini({
      candidates: [{ content: { parts: [{ text: "no es json" }] } }],
    }).accion,
    "desconocido",
  );
  assert.equal(ordenDeGemini({}).accion, "desconocido");
});

test("asistente: abonos, ventas de contado, gastos, hora y clima", () => {
  const ver = (f: string) => {
    const o = interpretarSinIA(f);
    return [
      o.accion,
      o.cliente,
      o.producto,
      o.cantidad,
      o.monto,
      o.metodo,
      o.concepto,
    ];
  };
  assert.deepEqual(ver("Alex, qué hora es")[0], "hora");
  assert.deepEqual(ver("Alex cuál es la temperatura de hoy")[0], "clima");
  assert.deepEqual(ver("va a llover hoy")[0], "clima");
  assert.deepEqual(
    ver("Alex agrégale un abono de 20 dólares a Armando Rujano"),
    ["abono", "armando rujano", "", "1", "20", "", ""],
  );
  assert.deepEqual(ver("Armando Rujano abonó 35,50 por pago móvil"), [
    "abono",
    "armando rujano",
    "",
    "1",
    "35.50",
    "Pago móvil",
    "",
  ]);
  assert.deepEqual(
    ver("abono de 1.500 a la cuenta de José Pérez en efectivo"),
    ["abono", "jose perez", "", "1", "1500", "Efectivo", ""],
  );
  assert.deepEqual(ver("registra un gasto de 5 dólares en pan"), [
    "gasto",
    "",
    "",
    "1",
    "5",
    "",
    "pan",
  ]);
  assert.deepEqual(ver("gasté 3 dólares de merienda por pago móvil"), [
    "gasto",
    "",
    "",
    "1",
    "3",
    "Pago móvil",
    "merienda",
  ]);
  assert.deepEqual(ver("Alex vendí 2 bombillos H4 por zelle"), [
    "venta",
    "",
    "bombillos h4",
    "2",
    "",
    "Zelle",
    "",
  ]);
  assert.deepEqual(ver("registra una venta de una tapa de gasolina Tritón"), [
    "venta",
    "",
    "tapa gasolina triton",
    "1",
    "",
    "",
    "",
  ]);
  // "agrega …" sin la palabra abono sigue siendo una carga a crédito.
  assert.equal(
    interpretarSinIA(
      "agrega a la hija del cliente Armando Rujano dos bombillos H4",
    ).accion,
    "cargar",
  );
  assert.deepEqual(sacarMonto("abono de 20 dolares a ana"), {
    monto: "20",
    resto: "abono de a ana",
  });
  assert.deepEqual(sacarMetodo("vendi un filtro por pago movil"), {
    metodo: "Pago móvil",
    resto: "vendi un filtro",
  });
  // La IA no puede inventar métodos ni montos raros.
  const o = limpiarOrden({
    accion: "abono",
    cliente: "Ana",
    monto: "$20,5",
    metodo: "pago movil",
    concepto: "x",
    respuesta: "",
  });
  assert.deepEqual([o.monto, o.metodo, o.concepto], ["20.5", "Pago móvil", ""]);
  assert.equal(
    limpiarOrden({ accion: "gasto", monto: "-4", metodo: "Bitcoin" }).monto,
    "",
  );
  assert.equal(limpiarOrden({ accion: "gasto", metodo: "Bitcoin" }).metodo, "");
  assert.equal(limpiarOrden({ accion: "precio", monto: "20" }).monto, "");
  // Hora de Venezuela y clima con datos de ejemplo.
  assert.equal(
    textoHora(new Date("2026-12-14T19:25:00Z")),
    "Son las 3:25 de la tarde del lunes 14 de diciembre.",
  );
  assert.equal(
    textoHora(new Date("2026-12-15T05:05:00Z")),
    "Es la 1:05 de la mañana del martes 15 de diciembre.",
  );
  const serie = (t: number, codigo: string, lluvia = 0) => ({
    time: "",
    data: {
      instant: { details: { air_temperature: t } },
      next_1_hours: {
        summary: { symbol_code: codigo },
        details: { precipitation_amount: lluvia },
      },
    },
  });
  assert.equal(
    textoClima(
      {
        properties: {
          timeseries: [
            serie(22.4, "partlycloudy_day"),
            serie(18, "fair_night"),
            serie(25, "cloudy"),
          ],
        },
      },
      "Tovar",
    ),
    "En Tovar hay 22 grados, parcialmente nublado. En las próximas horas entre 18 y 25 grados, sin lluvia prevista.",
  );
  assert.match(
    textoClima(
      { properties: { timeseries: [serie(15, "rain", 2)] } },
      "Pueblo Llano",
    ),
    /con lluvia.*puede llover/,
  );
  assert.throws(() => textoClima({}, "Tovar"));
});

test("asistente: «me repites» vuelve a decir la última respuesta", () => {
  for (const f of [
    "me repites",
    "Alex, repítelo",
    "¿qué dijiste?",
    "otra vez por favor",
    "Alex me repites el precio",
  ])
    assert.equal(esRepetir(f), true, f);
  for (const f of [
    "precio del filtro",
    "vende otra tapa",
    "la cuenta de Armando",
  ])
    assert.equal(esRepetir(f), false, f);
});

test("asistente: preguntas generales solo con respuesta corta de la IA", () => {
  const o = limpiarOrden({
    accion: "general",
    respuesta: "Amarillo, azul y rojo, con ocho estrellas blancas.",
    cliente: "X",
    monto: "20",
  });
  assert.deepEqual(
    [o.accion, o.respuesta, o.cliente, o.monto],
    ["general", "Amarillo, azul y rojo, con ocho estrellas blancas.", "", ""],
  );
  assert.equal(
    limpiarOrden({ accion: "general", respuesta: "x".repeat(3000) }).respuesta
      .length,
    1500,
  );
  // Solo "general" lleva respuesta: la IA no puede colar texto en otras órdenes.
  assert.equal(
    limpiarOrden({ accion: "precio", respuesta: "cuesta 1 dólar" }).respuesta,
    "",
  );
  // Sin IA no hay respuestas generales.
  assert.equal(
    interpretarSinIA("de qué color es la bandera de Venezuela").accion,
    "desconocido",
  );
  assert.match(
    peticionGemini("x").systemInstruction.parts[0].text,
    /"general"/,
  );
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
  producto = "44444444-4444-4444-8444-444444444444",
  lector = "77777777-7777-4777-8777-777777777777";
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
    // Abono dicho por voz: mismo envío que la pantalla (saldo esperado = saldo leído).
    const ab = interpretarSinIA(
      "Alex, abono de 5 dólares a Armando Rujano por pago móvil",
    );
    const antes = (await rpc(db, "estado_cliente", [cliente])).final;
    const pAbono = {
      id: randomUUID(),
      cliente_id: cliente,
      monto: ab.monto,
      metodo: ab.metodo,
      moneda: "USD",
      saldo_esperado: String(antes),
      confirmado: true,
    };
    await json(db, "abonar_cuenta_cliente", pAbono);
    await json(db, "abonar_cuenta_cliente", pAbono); // confirmar dos veces no duplica
    assert.equal(
      String(Number((await rpc(db, "estado_cliente", [cliente])).final)),
      "7.5",
    );
    // Venta de contado sin nombre de cliente, cobrada completa.
    const vt = interpretarSinIA("vendí 2 tapas de gasolina Tritón en efectivo");
    const pv = await buscar(vt.producto);
    const lv = filasALineas([
      {
        clave: "1",
        cantidad: vt.cantidad,
        descripcion: pv[0].nombre,
        precio: "12.5",
        variante_id: producto,
        tipo: "producto",
      },
    ]);
    const idVenta = randomUUID();
    const venta = {
      id: idVenta,
      version: 0,
      cliente_id: null,
      cliente_contado: {
        nombre: "",
        documento: "",
        telefono: "",
        direccion: "",
      },
      condicion: "contado",
      moneda: "USD",
      descuento: "0",
      abono: totalRapido(lv),
      metodo_pago: vt.metodo,
      lineas: lv,
      observaciones: "",
      permite_gratis: false,
    };
    await json(db, "emitir_factura_rapida", venta);
    await json(db, "emitir_factura_rapida", venta);
    const fv = await rpc(db, "ficha_venta", [idVenta]);
    assert.equal(String(Number(fv.total)), "25");
    assert.equal(String(Number(fv.pagado)), "25");
    // Gasto dicho por voz.
    const gs = interpretarSinIA("registra un gasto de 3 dólares en pan");
    const pg = {
      id: randomUUID(),
      monto: gs.monto,
      concepto: gs.concepto,
      metodo: gs.metodo || "Efectivo",
    };
    await json(db, "registrar_gasto", pg);
    await json(db, "registrar_gasto", pg);
    const control = await json(db, "control_ventas", {});
    assert.equal(String(Number(control.resumen.gastos)), "3");
    assert.equal(control.gastos[0].concepto, "pan");
    // "qué bombillos tengo en el inventario" encuentra el producto en singular.
    const inv = interpretarSinIA("que bombillos tengo en el inventario");
    assert.equal(
      (await buscar(inv.producto))[0].nombre,
      "Bombillo H4 halógeno",
    );
    // Memoria de Alex: recordar (sin duplicar), listar y olvidar.
    const rec = {
      id: randomUUID(),
      texto: textoARecordar("Alex, recuerda que a Armando le doy 30 días"),
    };
    await json(db, "asistente_recordar", rec);
    await json(db, "asistente_recordar", rec);
    const mem = await rpc(db, "asistente_memoria");
    assert.deepEqual(
      mem.map((x: { texto: string }) => x.texto),
      ["A Armando le doy 30 días"],
    );
    await rpc(db, "asistente_olvidar", [rec.id]);
    assert.equal((await rpc(db, "asistente_memoria")).length, 0);
    // Aprender cómo llama al producto: luego la búsqueda lo encuentra así.
    assert.equal((await buscar("cocuyo cruce")).length, 0);
    assert.equal(
      await rpc(db, "asistente_aprender_nombre", [
        "55555555-5555-4555-8555-555555555555",
        "cocuyo cruce",
      ]),
      true,
    );
    assert.equal(
      await rpc(db, "asistente_aprender_nombre", [
        "55555555-5555-4555-8555-555555555555",
        "Cocuyo cruce",
      ]),
      false,
    );
    assert.equal(
      (await buscar("cocuyo cruce"))[0].nombre,
      "Faros laterales vivo LED",
    );
    // Resumen del negocio (solo lectura).
    const res = await rpc(db, "asistente_resumen");
    assert.equal(res.mas_deben[0].cliente, "Armando Rujano");
    assert.ok(Number(res.por_cobrar) > 0);
    assert.ok(
      res.mas_vendidos_30_dias.some(
        (x: { producto: string }) => x.producto === "Bombillo H4 halógeno",
      ) || res.mas_vendidos_30_dias.length > 0,
    );
    assert.ok(res.ventas_por_mes.length > 0);
    // Un usuario de solo lectura no puede cambiar la memoria.
    await db.exec(`reset role;
      insert into auth.users values('${lector}','lector@example.com');
      insert into alexmar.perfiles values('${lector}','Lector','lectura',true);
      set app.usuario='${lector}';set role authenticated;`);
    await assert.rejects(
      json(db, "asistente_recordar", { id: randomUUID(), texto: "algo" }),
      /permiso/,
    );
    await assert.rejects(rpc(db, "asistente_resumen"), /permiso/);
  } finally {
    await db.close();
  }
});

test("asistente: corrige la tarjeta abierta (método, monto, cantidad)", () => {
  assert.deepEqual(correccionOrden("ok pero cárgalo por Binance", "abono"), {
    metodo: "Binance",
  });
  assert.deepEqual(correccionOrden("Alex, por Binance", "abono"), {
    metodo: "Binance",
  });
  assert.deepEqual(correccionOrden("no, mejor 150 por pago móvil", "abono"), {
    metodo: "Pago móvil",
    monto: "150",
  });
  assert.deepEqual(correccionOrden("que sean 3", "venta"), { cantidad: "3" });
  assert.deepEqual(correccionOrden("ponlo en zelle", "gasto"), {
    metodo: "Zelle",
  });
  // Una orden nueva no es corrección.
  assert.equal(
    correccionOrden("abona 20 a Pedro Pérez por Binance", "abono"),
    null,
  );
  assert.equal(correccionOrden("precio del bombillo H4", "venta"), null);
  assert.equal(correccionOrden("por Binance", "cargar"), null);
  assert.equal(correccionOrden("por Binance", "precio"), null);
  assert.equal(correccionOrden("qué hora es", "abono"), null);
});

test("asistente: «registra una bono» (dictado de «un abono») es un abono", () => {
  const o = interpretarSinIA("Alex registra una bono Armando rojano");
  assert.equal(o.accion, "abono");
  assert.equal(o.cliente, "armando rojano");
});

test("asistente: recordar, preguntas del negocio y conversación", () => {
  assert.equal(
    textoARecordar("Alex, recuerda que los faros del Tritón los traigo de Valencia"),
    "Los faros del Tritón los traigo de Valencia",
  );
  assert.equal(textoARecordar("precio del filtro"), "");
  const r = interpretarSinIA("Alex, acuérdate de que el lunes viene el proveedor");
  assert.deepEqual([r.accion, r.nota], ["recordar", "El lunes viene el proveedor"]);
  assert.equal(interpretarSinIA("cuánto vendí esta semana").accion, "negocio");
  assert.equal(interpretarSinIA("quién me debe más").accion, "negocio");
  assert.equal(interpretarSinIA("cuáles son los más vendidos").accion, "negocio");
  // La IA puede pedir recordar, pero solo con texto en "nota".
  const o = limpiarOrden({ accion: "recordar", nota: "x".repeat(500), monto: "5" });
  assert.deepEqual([o.accion, o.nota.length, o.monto], ["recordar", 300, ""]);
  assert.equal(limpiarOrden({ accion: "negocio", respuesta: "inventado" }).respuesta, "");
  // Historial: solo turnos válidos, los últimos 12.
  const h = limpiarHistorial([
    { rol: "persona", texto: "hola" },
    { rol: "sistema", texto: "x" },
    { rol: "alex", texto: 5 },
    ...Array.from({ length: 20 }, (_, i) => ({
      rol: i % 2 ? "alex" : "persona",
      texto: "t" + i,
    })),
  ]);
  assert.equal(h.length, 12);
  assert.equal(h[11].texto, "t19");
  // Con conversación y memoria, Gemini recibe turnos alternados y lo recordado.
  const ctx = {
    historial: [
      { rol: "alex" as const, texto: "suelto" },
      { rol: "persona" as const, texto: "¿conviene dar crédito a 30 días?" },
      { rol: "alex" as const, texto: "Depende de tu flujo de caja." },
    ],
    memoria: ["A Armando se le da crédito a 30 días"],
  };
  const pg = peticionGemini("¿y a 60?", ctx);
  assert.deepEqual(
    pg.contents.map((c) => c.role),
    ["user", "model", "user"],
  );
  assert.equal(pg.contents[2].parts[0].text, "¿y a 60?");
  assert.match(pg.systemInstruction.parts[0].text, /Armando se le da crédito/);
  const pn = peticionGeminiNegocio("cuánto vendí hoy", ctx, { hoy: { resumen: { entro: "10" } } });
  assert.match(pn.systemInstruction.parts[0].text, /"entro":"10"/);
  assert.equal(
    textoDeRespuesta({
      candidates: [{ content: { parts: [{ text: "Hoy **entraron** 10 dólares." }] } }],
    }),
    "Hoy entraron 10 dólares.",
  );
  assert.equal(
    textoDeRespuesta({ content: [{ type: "text", text: "Hola" }] }),
    "Hola",
  );
  assert.match(
    resumenSinIA({
      hoy: {
        resumen: { entro: "1250.4", credito: "30", gastos: "5", proveedores: "0", por_cobrar: "900" },
      },
    }),
    /Hoy entraron 1\.250 dólares.*Te deben en total 900 dólares/,
  );
});
