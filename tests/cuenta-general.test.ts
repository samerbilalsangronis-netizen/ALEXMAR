import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
const admin = "11111111-1111-4111-8111-111111111111",
  cliente = "22222222-2222-4222-8222-222222222222",
  general = "33333333-3333-4333-8333-333333333333";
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
async function instalar() {
  const db = new PGlite({ extensions: { pg_trgm, unaccent } });
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create schema extensions;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.usuario',true),'')::uuid$$;`,
  );
  for (const f of (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
  await db.exec(
    `insert into auth.users values('${admin}','admin@example.com'),('${general}','general@example.com');insert into alexmar.perfiles values('${admin}','Admin','administrador',true),('${general}','General','lectura',true);insert into alexmar.clientes(id,nombre)values('${cliente}','Cliente sintético');insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,monto,origen,datos_originales)values('${cliente}','CARGO','2026-11-01','Faro histórico de prueba',120,'supabase_anterior','{"cantidad":"2","precio_unitario":"60"}'),('${cliente}','ABONO','2026-11-02','Abono histórico',20,'supabase_anterior',null);set app.usuario='${admin}';set role authenticated;`,
  );
  return db;
}
const cuenta = (db: PGlite) => rpc(db, "estado_cliente", [cliente]);
async function cargo(db: PGlite, precio: string) {
  await json(db, "emitir_factura", {
    id: randomUUID(),
    version: 0,
    cliente_id: cliente,
    condicion: "credito",
    moneda: "USD",
    descuento: "0",
    abono: "0",
    lineas: [
      { variante_id: null, descripcion: "Servicio", cantidad: "1", precio },
    ],
  });
}
const abonar = (db: PGlite, saldo: string, monto: string) =>
  json(db, "abonar_cuenta_cliente", {
    id: randomUUID(),
    cliente_id: cliente,
    saldo_esperado: saldo,
    monto,
    metodo: "Zelle",
    confirmado: true,
  });

test("cuenta general: un abono repartido se muestra en una sola fila", async () => {
  const db = await instalar();
  try {
    await cargo(db, "50");
    await cargo(db, "30");
    let d = await cuenta(db);
    assert.equal(d.final, "180");
    await abonar(db, d.final, "170");
    d = await cuenta(db);
    const abonos = d.filas.filter((f: any) => f.tipo === "ABONO");
    // Abono histórico + un solo abono de 170 (repartido por dentro en 3 asientos).
    assert.equal(abonos.length, 2);
    assert.equal(abonos[1].importe, "170");
    assert.equal(abonos[1].descripcion, "Abono · Zelle");
    assert.equal(abonos[1].saldo, "10");
    assert.equal(d.final, "10");
    assert.equal(d.cargos, "200");
    assert.equal(d.abonos, "190");
    // Las facturas siguen recibiendo su cobro.
    await db.exec("reset role;");
    const r = await db.query<{ n: string }>(
      "select count(*)::text n from alexmar.pagos_venta",
    );
    assert.equal(r.rows[0].n, "2");
  } finally {
    await db.close();
  }
});

test("limpiar cuenta: solo con saldo 0, deja la hoja en blanco y guarda el historial", async () => {
  const db = await instalar();
  try {
    await cargo(db, "50");
    let d = await cuenta(db);
    await assert.rejects(
      () =>
        json(db, "limpiar_cuenta_cliente", {
          id: randomUUID(),
          cliente_id: cliente,
          confirmado: true,
        }),
      /saldo está en 0/,
    );
    await abonar(db, d.final, d.final);
    d = await cuenta(db);
    assert.equal(d.final, "0");
    const id = randomUUID();
    const p = { id, cliente_id: cliente, confirmado: true };
    assert.equal(await json(db, "limpiar_cuenta_cliente", p), id);
    assert.equal(await json(db, "limpiar_cuenta_cliente", p), id);
    d = await cuenta(db);
    assert.equal(d.filas.length, 0);
    assert.equal(d.final, "0");
    assert.equal(d.cargos, "0");
    await assert.rejects(
      () =>
        json(db, "limpiar_cuenta_cliente", {
          id: randomUUID(),
          cliente_id: cliente,
          confirmado: true,
        }),
      /ya está limpia/,
    );
    let cortes = await rpc(db, "cortes_cliente", [cliente]);
    assert.equal(cortes.length, 1);
    assert.equal(cortes[0].cargos, "170");
    assert.equal(cortes[0].abonos, "170");
    const viejo = await rpc(db, "estado_corte_cliente", [cliente, id]);
    assert.equal(viejo.total, 4);
    assert.equal(viejo.final, "0");
    // Cargas nuevas aparecen en la hoja limpia, con el saldo real.
    await cargo(db, "25");
    d = await cuenta(db);
    assert.equal(d.filas.length, 1);
    assert.equal(d.anterior, "0");
    assert.equal(d.final, "25");
    assert.equal(d.filas[0].saldo, "25");
    // Papelera: oculta y restaura, sin borrar.
    await rpc(db, "papelera_corte_cliente", [id, true]);
    cortes = await rpc(db, "cortes_cliente", [cliente]);
    assert.ok(cortes[0].papelera);
    await rpc(db, "papelera_corte_cliente", [id, false]);
    cortes = await rpc(db, "cortes_cliente", [cliente]);
    assert.equal(cortes[0].papelera, null);
    await db.exec(`set app.usuario='${general}'`);
    await assert.rejects(
      () => rpc(db, "papelera_corte_cliente", [id, true]),
      /permiso/,
    );
  } finally {
    await db.close();
  }
});

test("PDF: cada producto de una carga va en su propia fila con saldo acumulado", async () => {
  const { aplanarCuenta } = await import("../src/lib/lineas-cuenta");
  const L = (id: string, c: string, p: string, i: string) => ({
    id,
    variante_id: null,
    descripcion: "P" + id,
    cantidad: c,
    precio: p,
    importe: i,
    seccion: null,
    clase_linea: "producto" as const,
    fija: false,
  });
  const filas = aplanarCuenta(
    [
      {
        id: "a",
        fecha: "2026-11-01",
        descripcion: "Faro",
        tipo: "CARGO",
        importe: "20",
        saldo: "20",
      },
      {
        id: "b",
        fecha: "2026-11-02",
        descripcion: "Factura V-000001",
        tipo: "CARGO",
        importe: "45",
        saldo: "65",
      },
      {
        id: "c",
        fecha: "2026-11-03",
        descripcion: "Abono · Zelle",
        tipo: "ABONO",
        importe: "65",
        saldo: "0",
      },
    ],
    [
      {
        movimiento_id: "b",
        venta_id: "v",
        numero: 1,
        version: 1,
        estado: "confirmada",
        total: "45",
        editable: true,
        lineas: [L("1", "2.0000", "10", "20"), L("2", "1", "30", "30")],
      },
    ],
  );
  assert.deepEqual(
    filas.map((f) => [f.descripcion, f.importe, f.saldo]),
    [
      ["Faro", "20", "20"],
      ["P1", "20", "40"],
      ["P2", "30", "70"],
      ["Descuento / ajuste de la carga", "-5", "65"],
      ["Abono · Zelle", "65", "0"],
    ],
  );
  assert.equal(filas[1].cantidad, "2");
});

test("lápiz de abono: cada fila verde abre su abono original (SQL 028)", async () => {
  const db = await instalar();
  try {
    await cargo(db, "50");
    await cargo(db, "30");
    let d = await cuenta(db);
    await abonar(db, d.final, "170");
    d = await cuenta(db);
    const filas = d.filas.filter((f: any) => f.tipo === "ABONO");
    const historico = await rpc(db, "abono_de_fila", [cliente, filas[0].id]);
    assert.equal(historico.tipo, "historico");
    assert.equal(historico.actual, "20");
    const repartido = await rpc(db, "abono_de_fila", [cliente, filas[1].id]);
    assert.equal(repartido.tipo, "cuenta");
    assert.equal(repartido.actual, "170");
    assert.equal(repartido.editable, true);
    // Corregido: la fila "Abono corregido" apunta al mismo abono original.
    await json(db, "corregir_abono_cliente", {
      clave: randomUUID(),
      id: repartido.id,
      tipo: repartido.tipo,
      cliente_id: cliente,
      revision: repartido.revision,
      monto: "100",
      metodo: "Zelle",
      referencia: "",
      motivo: "Monto mal escrito",
      confirmado: true,
    });
    d = await cuenta(db);
    const corregida = d.filas.find((f: any) =>
      f.descripcion.startsWith("Abono corregido"),
    );
    const mismo = await rpc(db, "abono_de_fila", [cliente, corregida.id]);
    assert.equal(mismo.id, repartido.id);
    assert.equal(mismo.actual, "100");
    // Un cargo no es abono.
    const cargoFila = d.filas.find((f: any) => f.tipo === "CARGO");
    assert.equal(await rpc(db, "abono_de_fila", [cliente, cargoFila.id]), null);
    await db.exec(`set app.usuario='${general}'`);
    await assert.rejects(
      () => rpc(db, "abono_de_fila", [cliente, filas[0].id]),
      /permiso/,
    );
  } finally {
    await db.close();
  }
});

test("factura general: la hoja no muestra números internos de factura", async () => {
  const { descripcionHoja } = await import("../src/lib/lineas-cuenta");
  assert.equal(
    descripcionHoja("Factura V-000012 · Faro (1 × 10 USD)"),
    "Faro (1 × 10 USD)",
  );
  assert.equal(descripcionHoja("Factura V-000012"), "Productos cargados");
  assert.equal(
    descripcionHoja("Cobro factura V-000012 · Zelle"),
    "Abono · Zelle",
  );
  assert.equal(descripcionHoja("Abono · Zelle"), "Abono · Zelle");
});
