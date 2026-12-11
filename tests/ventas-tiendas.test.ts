import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const admin = "11111111-1111-4111-8111-111111111111",
  cliente = "22222222-2222-4222-8222-222222222222";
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
const tienda = (db: PGlite, t: string) =>
  db.exec(`set request.headers='{"x-tienda":"${t}"}'`);
const igual = (a: string, b: string) =>
  assert.equal(new Decimal(a).toFixed(), new Decimal(b).toFixed());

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
    `insert into auth.users values('${admin}','admin@example.com');insert into alexmar.perfiles values('${admin}','Admin','administrador',true);insert into alexmar.clientes(id,nombre)values('${cliente}','Taller sintético');update alexmar.configuracion_comercial set descontar_stock=true where id=1;set app.usuario='${admin}';set role authenticated;`,
  );
  return db;
}
const venta = (
  variante: string,
  extra: Record<string, unknown> = {},
  precio = "10",
) => ({
  id: randomUUID(),
  version: 0,
  cliente_id: null,
  condicion: "contado",
  abono: precio,
  metodo_pago: "Efectivo",
  lineas: [
    {
      variante_id: variante,
      cantidad: "1",
      precio,
      descripcion: "Faro Corsa sintético",
      clase_linea: "producto",
      precio_personalizado: true,
    },
  ],
  ...extra,
});

test("tiendas: catálogo único, existencias separadas, pasar mercancía y venta descuenta de su tienda", async () => {
  const db = await instalar();
  try {
    await tienda(db, "tovar");
    const p = await json(db, "crear_producto_venta", {
      id: randomUUID(),
      nombre: "Faro Corsa sintético",
      precio: "10",
      categoria: "Demo",
    });
    await json(db, "mover_existencia", {
      id: p.id,
      clave: randomUUID(),
      tipo: "entrada",
      cantidad: "5",
      motivo: "Conteo inicial Tovar",
    });
    let f = await rpc(db, "ficha_producto", [p.id]);
    assert.equal(f.tienda, "tovar");
    igual(f.fisico, "5");
    await tienda(db, "pueblo_llano");
    f = await rpc(db, "ficha_producto", [p.id]);
    igual(f.fisico, "0");
    igual(f.existencias.tovar, "5");
    igual(f.existencias.pueblo_llano, "0");
    const lista = await json(db, "buscar_productos", { q: "faro corsa" });
    igual(lista.filas.find((x: any) => x.id === p.id).disponible, "0");
    // Sin existencia en Pueblo Llano no se vende allí.
    await assert.rejects(
      () => json(db, "emitir_factura_rapida", venta(p.variante_id)),
      /insuficiente/,
    );
    // Pasar 2 desde Tovar a Pueblo Llano.
    await tienda(db, "tovar");
    const traslado = {
      clave: randomUUID(),
      id: p.id,
      cantidad: "2",
      destino: "pueblo_llano",
    };
    await json(db, "pasar_mercancia", traslado);
    await json(db, "pasar_mercancia", traslado);
    await assert.rejects(
      () =>
        json(db, "pasar_mercancia", {
          ...traslado,
          clave: randomUUID(),
          cantidad: "9",
        }),
      /solo hay/,
    );
    f = await rpc(db, "ficha_producto", [p.id]);
    igual(f.existencias.tovar, "3");
    igual(f.existencias.pueblo_llano, "2");
    // Conteo en Pueblo Llano solo cambia Pueblo Llano.
    await tienda(db, "pueblo_llano");
    await db.query("select public.ajustar_stock($1,$2,$3,$4)", [
      p.id,
      4,
      "Conteo de Pueblo Llano",
      randomUUID(),
    ]);
    f = await rpc(db, "ficha_producto", [p.id]);
    igual(f.existencias.tovar, "3");
    igual(f.existencias.pueblo_llano, "4");
    const v = venta(p.variante_id);
    await json(db, "emitir_factura_rapida", v);
    f = await rpc(db, "ficha_producto", [p.id]);
    igual(f.existencias.pueblo_llano, "3");
    igual(f.existencias.tovar, "3");
    assert.equal((await rpc(db, "kardex", [p.id])).filas[0].saldo, "3");
    // Anular desde Tovar devuelve la pieza a Pueblo Llano, donde se vendió.
    await tienda(db, "tovar");
    const doc = await rpc(db, "ficha_venta", [v.id]);
    await rpc(db, "anular_factura_revisada", [
      v.id,
      doc.version,
      "Prueba sin venta real",
      true,
    ]);
    f = await rpc(db, "ficha_producto", [p.id]);
    igual(f.existencias.pueblo_llano, "4");
    igual(f.existencias.tovar, "3");
  } finally {
    await db.close();
  }
});

test("control de ventas: contado y abonos son ingreso, crédito no; por tienda, métodos y búsqueda", async () => {
  const db = await instalar();
  try {
    await tienda(db, "tovar");
    const p = await json(db, "crear_producto_venta", {
      id: randomUUID(),
      nombre: "Faro Corsa sintético",
      precio: "10",
      categoria: "Demo",
    });
    await json(db, "mover_existencia", {
      id: p.id,
      clave: randomUUID(),
      tipo: "entrada",
      cantidad: "10",
      motivo: "Conteo inicial Tovar",
    });
    // Tovar: contado 10 (Zelle) y crédito 40 al taller, sin pago.
    await json(
      db,
      "emitir_factura_rapida",
      venta(p.variante_id, { metodo_pago: "Zelle" }),
    );
    await json(
      db,
      "emitir_factura_rapida",
      venta(
        p.variante_id,
        {
          cliente_id: cliente,
          condicion: "credito",
          abono: "0",
          metodo_pago: null,
        },
        "40",
      ),
    );
    // Pueblo Llano: el taller abona 15 en pago móvil.
    await tienda(db, "pueblo_llano");
    await json(db, "abonar_cuenta_cliente", {
      id: randomUUID(),
      cliente_id: cliente,
      saldo_esperado: "40",
      monto: "15",
      metodo: "Pago móvil",
      confirmado: true,
    });
    const c = await json(db, "control_ventas", {});
    igual(c.resumen.contado, "10");
    igual(c.resumen.abonos, "15");
    igual(c.resumen.entro, "25");
    igual(c.resumen.credito, "40");
    igual(c.resumen.por_cobrar, "25");
    assert.equal(c.resumen.ventas_contado, 1);
    assert.equal(c.resumen.clientes_credito, 1);
    assert.equal(c.credito[0].cliente, "Taller sintético");
    igual(c.credito[0].debe, "25");
    assert.equal(c.abonos.length, 1);
    igual(c.abonos[0].monto, "15");
    assert.equal(c.abonos[0].tienda, "pueblo_llano");
    const tov = c.por_tienda.find((x: any) => x.tienda === "tovar");
    const pue = c.por_tienda.find((x: any) => x.tienda === "pueblo_llano");
    igual(tov.entro, "10");
    igual(tov.credito, "40");
    igual(pue.entro, "15");
    const metodos = Object.fromEntries(
      c.metodos.map((m: any) => [m.metodo, m.entro]),
    );
    igual(metodos["Zelle"], "10");
    igual(metodos["Pago móvil"], "15");
    // Filtrar una tienda.
    const soloPueblo = await json(db, "control_ventas", {
      tienda: "pueblo_llano",
    });
    igual(soloPueblo.resumen.entro, "15");
    igual(soloPueblo.resumen.credito, "0");
    assert.equal(soloPueblo.contado.length, 0);
    // Buscar por producto o cliente sin salir de ventas.
    const b = await json(db, "control_ventas", { q: "faro corsa" });
    assert.equal(b.busqueda.length, 2);
    const t = await json(db, "control_ventas", { q: "taller" });
    assert.equal(t.busqueda.length, 1);
    igual(t.busqueda[0].importe, "40");
    // Gastos del negocio: salida de dinero en su tienda; quitar uno lo saca.
    const gasto = {
      id: randomUUID(),
      monto: "2.5",
      concepto: "Pan para la merienda",
      metodo: "Efectivo",
    };
    await json(db, "registrar_gasto", gasto);
    await json(db, "registrar_gasto", gasto);
    await assert.rejects(
      () => json(db, "registrar_gasto", { ...gasto, monto: "3" }),
      /otros datos/,
    );
    let g = await json(db, "control_ventas", {});
    igual(g.resumen.gastos, "2.5");
    igual(g.resumen.entro, "25");
    igual(g.resumen.queda, "22.5");
    assert.equal(g.gastos.length, 1);
    assert.equal(g.gastos[0].concepto, "Pan para la merienda");
    assert.equal(g.gastos[0].tienda, "pueblo_llano");
    igual(
      g.por_tienda.find((x: any) => x.tienda === "pueblo_llano").gastos,
      "2.5",
    );
    igual(g.metodos.find((m: any) => m.metodo === "Efectivo").salio, "2.5");
    await rpc(db, "quitar_gasto", [gasto.id]);
    g = await json(db, "control_ventas", {});
    igual(g.resumen.gastos, "0");
    assert.equal(g.gastos.length, 0);
    // Otro día no muestra nada.
    const ayer = await json(db, "control_ventas", {
      desde: "2020-01-01",
      hasta: "2020-01-01",
    });
    igual(ayer.resumen.entro, "0");
  } finally {
    await db.close();
  }
});
