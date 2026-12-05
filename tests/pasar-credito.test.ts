import { test } from "node:test";
import assert from "node:assert/strict";
import Decimal from "decimal.js";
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
    `insert into auth.users values('${admin}','admin@example.com'),('${general}','general@example.com');insert into alexmar.perfiles values('${admin}','Admin','administrador',true),('${general}','General','lectura',true);insert into alexmar.clientes(id,nombre)values('${cliente}','Cliente sintético');insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,monto,origen,datos_originales)values('${cliente}','CARGO','2026-11-01','Cargo histórico de prueba',120,'supabase_anterior','{}'),('${cliente}','ABONO','2026-11-02','Abono histórico',20,'supabase_anterior',null);set app.usuario='${admin}';set role authenticated;`,
  );
  return db;
}
const cuenta = (db: PGlite) => rpc(db, "estado_cliente", [cliente]);
const abono = (saldo: string, monto: string) => ({
  id: randomUUID(),
  cliente_id: cliente,
  saldo_esperado: saldo,
  monto,
  metodo: "Efectivo",
  confirmado: true,
});
async function cargo(db: PGlite, precio = "50.123456789") {
  const id = randomUUID();
  await json(db, "emitir_factura", {
    id,
    version: 0,
    cliente_id: cliente,
    condicion: "credito",
    moneda: "USD",
    descuento: "0",
    abono: "0",
    lineas: [
      {
        variante_id: null,
        descripcion: "Servicio de prueba",
        cantidad: "1",
        precio,
      },
    ],
  });
  return id;
}
async function contado(
  db: PGlite,
  clienteId: string | null = null,
  extra: Record<string, unknown> = {},
) {
  const p = {
    id: randomUUID(),
    version: 0,
    cliente_id: clienteId,
    condicion: "contado",
    abono: "100.123456789",
    metodo_pago: "Efectivo",
    lineas: [
      {
        variante_id: null,
        descripcion: "Servicio sintético de prueba",
        clase_linea: "servicio",
        cantidad: "1",
        precio: "100.123456789",
      },
    ],
    ...extra,
  };
  await json(db, "emitir_factura_rapida", p);
  return rpc(db, "ficha_venta", [p.id]);
}
function cambio(v: any, extra: Record<string, unknown> = {}) {
  return {
    clave: randomUUID(),
    id: v.id,
    version: v.version,
    cliente_id: null,
    cliente: { nombre: "Cliente sintético a crédito", documento: "DEMO" },
    abono_real: "0",
    metodo_real: "",
    motivo: "Se marcó de contado por error; no recibió el pago.",
    confirmado: true,
    ...extra,
  };
}
test("pasar contado sin cuenta a crédito crea cliente, conserva factura/fecha/líneas, revierte cobro y no repite venta", async () => {
  const db = await instalar();
  try {
    const v = await contado(db),
      p = cambio(v),
      id = await json(db, "pasar_factura_a_credito", p);
    assert.equal(await json(db, "pasar_factura_a_credito", p), id);
    const d = await rpc(db, "ficha_venta", [v.id]);
    assert.equal(d.condicion, "credito");
    assert.equal(d.cliente_id, id);
    assert.equal(d.pagado, "0.000000000");
    assert.equal(d.saldo, v.total);
    assert.equal(d.numero, v.numero);
    assert.equal(d.emitido, v.emitido);
    assert.deepEqual(d.lineas, v.lineas);
    assert.equal(d.total, v.total);
    assert.equal(d.cliente.nombre, "Cliente sintético a crédito");
    assert.equal((await rpc(db, "estado_cliente", [id])).final, v.total);
    assert.equal((await rpc(db, "estado_cliente", [id])).cargos, v.total);
    const ventas = await json(db, "buscar_ventas", {});
    assert.equal(ventas.total, 1);
    assert.equal(ventas.resumen.facturado, v.total);
    assert.equal(new Decimal(ventas.resumen.cobrado).toFixed(), "0");
    const lista = await rpc(db, "listar_abonos_cliente", [id]);
    assert.equal(lista.total, 1);
    assert.equal(new Decimal(lista.filas[0].actual).toFixed(), "0");
    assert.equal(lista.filas[0].editable, false);
    await assert.rejects(
      () =>
        json(db, "corregir_abono_cliente", {
          ...lista.filas[0],
          cliente_id: id,
          clave: randomUUID(),
          monto: "0",
          motivo: "No debe revertirse de nuevo",
          confirmado: true,
        }),
      /se revirtió/,
    );
    await db.exec("reset role");
    const c = (
      await db.query<{ factura_original: any; pagos_revertidos: string[] }>(
        "select factura_original,pagos_revertidos from alexmar.conversiones_credito where venta_id=$1",
        [v.id],
      )
    ).rows[0];
    assert.equal(c.factura_original.condicion, "contado");
    assert.equal(c.pagos_revertidos.length, 1);
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from alexmar.ventas",
        )
      ).rows[0].n,
      1,
    );
  } finally {
    await db.close();
  }
});
test("conversión con stock y abono real conserva existencias, permite cobrar y anular sin doble reversión", async () => {
  const db = await instalar();
  try {
    const a = await json(db, "crear_producto_venta", {
      id: randomUUID(),
      nombre: "Repuesto sintético",
      precio: "10",
    });
    await rpc(db, "ajustar_stock", [
      a.id,
      "10",
      "Conteo inicial de prueba",
      randomUUID(),
    ]);
    await db.exec(
      "reset role;update alexmar.configuracion_comercial set descontar_stock=true where id=1;set role authenticated;",
    );
    const v = await contado(db, null, {
        abono: "20",
        lineas: [
          {
            variante_id: a.variante_id,
            descripcion: a.nombre,
            clase_linea: "producto",
            cantidad: "2",
            precio: "10",
            precio_personalizado: true,
          },
        ],
      }),
      k = await rpc(db, "kardex", [a.id]);
    assert.equal(k.filas[0].saldo, "8");
    const id = await json(
      db,
      "pasar_factura_a_credito",
      cambio(v, { abono_real: "5", metodo_real: "Binance" }),
    );
    const d = await rpc(db, "ficha_venta", [v.id]);
    assert.equal(d.pagado, "5");
    assert.equal(d.saldo, "15");
    assert.equal((await rpc(db, "kardex", [a.id])).total, k.total);
    assert.equal((await rpc(db, "ficha_producto", [a.id])).fisico, "8");
    const abonos = await rpc(db, "listar_abonos_cliente", [id]);
    assert.equal(abonos.filas.filter((x: any) => x.editable).length, 1);
    assert.equal(abonos.filas.find((x: any) => x.editable).actual, "5");
    await json(db, "cobrar_factura", {
      id: v.id,
      idempotencia: randomUUID(),
      monto: "3",
      metodo: "Zelle",
    });
    const actualizado = await rpc(db, "ficha_venta", [v.id]);
    await rpc(db, "anular_factura_revisada", [
      v.id,
      actualizado.version,
      "Prueba de anulación después del cambio",
      true,
    ]);
    assert.equal((await rpc(db, "ficha_producto", [a.id])).fisico, "10");
    assert.equal(
      new Decimal((await rpc(db, "estado_cliente", [id])).final).toFixed(),
      "0",
    );
  } finally {
    await db.close();
  }
});
test("contado con cuenta previa: destino igual/diferente, compensación neta y correcciones previas por método", async () => {
  for (const mismo of [true, false]) {
    const db = await instalar();
    try {
      let v = await contado(db, cliente),
        abonos = await rpc(db, "listar_abonos_cliente", [cliente]);
      const original = abonos.filas.find((x: any) => x.tipo === "factura");
      await json(db, "corregir_abono_cliente", {
        clave: randomUUID(),
        id: original.id,
        tipo: "factura",
        cliente_id: cliente,
        revision: original.revision,
        monto: v.total,
        metodo: "Zelle",
        referencia: "DEMO",
        motivo: "Método de prueba corregido",
        confirmado: true,
      });
      v = await rpc(db, "ficha_venta", [v.id]);
      const id = await json(
        db,
        "pasar_factura_a_credito",
        cambio(v, mismo ? { cliente_id: cliente } : {}),
      );
      const d = await rpc(db, "estado_cliente", [id]);
      assert.equal(
        new Decimal(d.final).toFixed(),
        mismo ? "200.123456789" : "100.123456789",
      );
      const viejo = await rpc(db, "estado_cliente", [cliente]);
      assert.equal(
        new Decimal(viejo.cargos).toFixed(),
        mismo ? "220.123456789" : "120",
      );
      assert.equal(new Decimal(viejo.abonos).toFixed(), "20");
      assert.equal(
        new Decimal(viejo.final).toFixed(),
        mismo ? "200.123456789" : "100",
      );
      const raices = await rpc(db, "listar_abonos_cliente", [id]);
      assert.ok(
        raices.filas
          .filter((x: any) => x.tipo === "factura")
          .every((x: any) => !x.editable && new Decimal(x.actual).eq(0)),
      );
      await db.exec("reset role");
      const netos = await db.query<{ monto: string }>(
        "select sum(monto)::text monto from alexmar.pagos_venta where venta_id=$1 group by metodo",
        [v.id],
      );
      assert.ok(netos.rows.every((x) => new Decimal(x.monto).eq(0)));
    } finally {
      await db.close();
    }
  }
});
test("conversión rechaza desactualizado/sin confirmación/importes inválidos y permisos; rollback sin clientes huérfanos", async () => {
  const db = await instalar();
  try {
    const v = await contado(db),
      p = cambio(v),
      clientesAntes = (await json(db, "buscar_clientes", {})).total;
    for (const extra of [
      { version: 0 },
      { confirmado: false },
      { abono_real: v.total },
      { abono_real: "-1" },
      { abono_real: "1", metodo_real: "" },
      { motivo: "x" },
      { cliente: { nombre: "" } },
      { cliente_id: randomUUID() },
    ])
      await assert.rejects(() =>
        json(db, "pasar_factura_a_credito", { ...p, ...extra }),
      );
    assert.equal((await rpc(db, "ficha_venta", [v.id])).condicion, "contado");
    assert.equal((await json(db, "buscar_clientes", {})).total, clientesAntes);
    const id = await json(db, "pasar_factura_a_credito", p);
    await assert.rejects(
      () =>
        json(db, "pasar_factura_a_credito", {
          ...p,
          cliente: { nombre: "Otro nombre" },
        }),
      /otros datos/,
    );
    await assert.rejects(
      () => json(db, "pasar_factura_a_credito", cambio(v)),
      /una vez/,
    );
    assert.equal(
      (await json(db, "buscar_clientes", {})).total,
      clientesAntes + 1,
    );
    assert.equal((await rpc(db, "ficha_venta", [v.id])).cliente_id, id);
    await db.exec(`set app.usuario='${general}';`);
    await assert.rejects(
      () => json(db, "pasar_factura_a_credito", p),
      /permiso/,
    );
    await assert.rejects(
      () => db.query("select * from alexmar.conversiones_credito"),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});
