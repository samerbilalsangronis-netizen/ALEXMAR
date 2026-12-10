import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { agruparRepetidos } from "../src/lib/repetidos";

const admin = "11111111-1111-4111-8111-111111111111",
  general = "33333333-3333-4333-8333-333333333333";
const productos: [string, string][] = [
  ["FARO ECOSPORT 2014", ""],
  ["Faro Eco Sport 2014", ""],
  ["FARO ECOSPORT 2014 IZQ", ""],
  ["Bombillo H4", "BH-400"],
  ["Bombillo halógeno 12V", "bh 400"],
  ["Filtro de aire Toyota", ""],
  ["Tapa Econoline", ""],
  ["Calcomanía decorativa", ""],
];

async function instalar(extra: [string, string][] = []) {
  const db = new PGlite({ extensions: { pg_trgm, unaccent } });
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create schema extensions;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.usuario',true),'')::uuid$$;`,
  );
  for (const f of (await readdir("supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
  await db.exec(
    `insert into auth.users values('${admin}','admin@example.com'),('${general}','general@example.com');
     insert into alexmar.perfiles values('${admin}','Admin','administrador',true),('${general}','General','lectura',true);`,
  );
  for (const [n, r] of [...productos, ...extra])
    await db.query(
      `with p as(insert into alexmar.productos(nombre,referencia) values($1,$2) returning id) insert into alexmar.variantes(producto_id,nombre,precio) select id,'Principal',5 from p`,
      [n, r],
    );
  await db.exec(`set app.usuario='${admin}';set role authenticated;`);
  return db;
}
type Resultado = {
  pares: { a: string; b: string; motivo: string; parecido: number }[];
  productos: { id: string; nombre: string; fisico: number }[];
};
async function repetidos(db: PGlite, umbral?: number) {
  return (
    await db.query<{ r: Resultado }>(
      "select public.productos_repetidos($1) r",
      [JSON.stringify(umbral ? { umbral } : {})],
    )
  ).rows[0].r;
}
async function grupos(db: PGlite) {
  const r = await repetidos(db);
  return agruparRepetidos(r.pares, r.productos).map((g) =>
    g.productos.map((p) => p.nombre).sort(),
  );
}
async function id(db: PGlite, nombre: string) {
  await db.exec("reset role;");
  const r = (
    await db.query<{ id: string }>(
      "select id from alexmar.productos where nombre=$1",
      [nombre],
    )
  ).rows[0].id;
  await db.exec("set role authenticated;");
  return r;
}

test("encuentra nombres parecidos y referencias iguales, sin mezclar lo distinto", async () => {
  const db = await instalar();
  const g = await grupos(db);
  assert.deepEqual(g, [
    ["Bombillo H4", "Bombillo halógeno 12V"],
    ["FARO ECOSPORT 2014", "FARO ECOSPORT 2014 IZQ", "Faro Eco Sport 2014"],
  ]);
  const r = await repetidos(db);
  const mismo = r.pares.find((p) => p.motivo === "Mismo nombre");
  assert.ok(mismo, "Faro Ecosport y Faro Eco Sport tienen el mismo nombre");
  assert.equal(Number(mismo.parecido), 1);
  assert.ok(r.pares.some((p) => p.motivo === "Misma referencia"));
  // Más exigente: el IZQ ya no entra, el mismo nombre y la referencia sí.
  const estricto = await repetidos(db, 0.95);
  assert.equal(estricto.pares.length, 2);
});

test("no son repetidos: el par descartado deja de aparecer y se puede deshacer", async () => {
  const db = await instalar();
  const a = await id(db, "Bombillo H4"),
    b = await id(db, "Bombillo halógeno 12V");
  await db.query("select public.descartar_repetidos($1)", [
    JSON.stringify({ a: b, b: a }),
  ]);
  assert.equal((await grupos(db)).length, 1);
  await db.query("select public.descartar_repetidos($1)", [
    JSON.stringify({ a, b, deshacer: true }),
  ]);
  assert.equal((await grupos(db)).length, 2);
});

test("papelera: oculta el producto, conserva existencias y facturas, y se restaura", async () => {
  const db = await instalar();
  const p = await id(db, "Faro Eco Sport 2014");
  await db.exec(`reset role;
    insert into alexmar.movimientos_stock(variante_id,cantidad,motivo,idempotencia)
     select id,3,'Inicial','ini' from alexmar.variantes where producto_id='${p}';
    set role authenticated;`);
  await db.query("select public.papelera_producto($1)", [
    JSON.stringify({ id: p, enviar: true, motivo: "Repetido" }),
  ]);
  // Repetir no duplica el registro.
  await db.query("select public.papelera_producto($1)", [
    JSON.stringify({ id: p, enviar: true }),
  ]);
  assert.deepEqual(await grupos(db), [
    ["Bombillo H4", "Bombillo halógeno 12V"],
    ["FARO ECOSPORT 2014", "FARO ECOSPORT 2014 IZQ"],
  ]);
  const pap = (
    await db.query<{
      r: {
        total: number;
        hay_mas: boolean;
        filas: { id: string; fisico: number; motivo: string }[];
      };
    }>("select public.papelera_productos('{}') r")
  ).rows[0].r;
  assert.equal(pap.total, 1);
  assert.equal(pap.hay_mas, false);
  assert.equal(pap.filas[0].id, p);
  assert.equal(Number(pap.filas[0].fisico), 3);
  assert.equal(pap.filas[0].motivo, "Repetido");
  // Ya no sale en el buscador de productos activos.
  const busca = (
    await db.query<{ r: { filas: { id: string }[] } }>(
      "select public.buscar_productos($1) r",
      [JSON.stringify({ q: "faro" })],
    )
  ).rows[0].r;
  assert.ok(!busca.filas.some((f) => f.id === p));

  await db.query("select public.papelera_producto($1)", [
    JSON.stringify({ id: p, enviar: false }),
  ]);
  assert.equal((await grupos(db))[1].length, 3);
  await db.exec("reset role;");
  const hist = await db.query<{ accion: string }>(
    "select accion from alexmar.papelera_productos where producto_id=$1 order by id",
    [p],
  );
  assert.deepEqual(
    hist.rows.map((r) => r.accion),
    ["enviar", "restaurar"],
  );
  const stock = await db.query<{ s: string }>(
    "select sum(m.cantidad) s from alexmar.movimientos_stock m join alexmar.variantes v on v.id=m.variante_id where v.producto_id=$1",
    [p],
  );
  assert.equal(Number(stock.rows[0].s), 3);
});

test("papelera rechaza un producto apartado en una factura sin terminar", async () => {
  const db = await instalar();
  const p = await id(db, "Tapa Econoline");
  await db.exec(`reset role;
    insert into alexmar.reservas(variante_id,cantidad,estado,referencia)
     select id,1,'activa','prueba' from alexmar.variantes where producto_id='${p}';
    set role authenticated;`);
  await assert.rejects(
    db.query("select public.papelera_producto($1)", [
      JSON.stringify({ id: p, enviar: true }),
    ]),
    /apartado/,
  );
});

test("solo el administrador revisa repetidos y usa la papelera", async () => {
  const db = await instalar();
  const p = await id(db, "Tapa Econoline");
  await db.exec(`set app.usuario='${general}';`);
  for (const sql of [
    "select public.productos_repetidos('{}')",
    "select public.papelera_productos('{}')",
    `select public.papelera_producto('{"id":"${p}"}')`,
    `select public.descartar_repetidos('{"a":"${p}","b":"${admin}"}')`,
  ])
    await assert.rejects(db.query(sql), /permiso/);
  // Las tablas internas no se leen directamente.
  await assert.rejects(
    db.query("select count(*) from alexmar.papelera_productos"),
    /permission denied/,
  );
});

test("con 1.000 productos responde en tiempo razonable", async () => {
  const marcas = ["Ford", "Toyota", "Chevrolet", "Jeep", "Fiat", "Kia"];
  const piezas = ["Faro", "Stop", "Parrilla", "Bombillo", "Filtro", "Rin"];
  const extra: [string, string][] = [];
  for (let i = 0; i < 1000; i++)
    extra.push([
      `${piezas[i % 6]} ${marcas[(i * 7) % 6]} modelo ${i} ${String.fromCharCode(65 + (i % 26))}${i * 13}`,
      "",
    ]);
  const db = await instalar(extra);
  const t = performance.now();
  const r = await repetidos(db);
  const ms = performance.now() - t;
  assert.ok(r.pares.length <= 3000);
  assert.ok(ms < 20000, `tardó ${ms} ms`);
  console.log(`productos_repetidos con 1.008 productos: ${Math.round(ms)} ms`);
});
