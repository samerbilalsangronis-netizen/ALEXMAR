import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

const admin = "11111111-1111-4111-8111-111111111111",
  general = "33333333-3333-4333-8333-333333333333",
  cliente = "22222222-2222-4222-8222-222222222222";
const productos = [
  "FARO ECOSPORT 2014",
  "STOP ECO SPORT",
  "PARRILLA FORD ECO-SPORT",
  "CALCOMANIA DECORATIVA",
  "BOMBILLO H4",
  "BOMBILLO LED SILVERADO",
  "FILTRO DE AIRE TOYOTA",
  "TAPA ECONOLINE",
  "LUZ LED TECHO",
];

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
    `insert into auth.users values('${admin}','admin@example.com'),('${general}','general@example.com');
     insert into alexmar.perfiles values('${admin}','Admin','administrador',true),('${general}','General','lectura',true);
     ${productos
       .map(
         (n) =>
           `with p as(insert into alexmar.productos(nombre) values('${n}') returning id) insert into alexmar.variantes(producto_id,nombre,precio) select id,'Principal',5 from p;`,
       )
       .join("")}
     insert into alexmar.clientes(id,nombre) values('${cliente}','Transporte Eco Sport'),(gen_random_uuid(),'Ecoservicios CA'),(gen_random_uuid(),'Pedro Echeverría');
     insert into alexmar.proveedores(nombre,marcas) values('Repuestos Ecosport CA','Ford'),('Distribuidora Andes','Toyota');
     set app.usuario='${admin}';set role authenticated;`,
  );
  return db;
}
async function nombres(db: PGlite, fn: string, q: string) {
  const r = (
    await db.query<{ r: { filas: { nombre: string }[] } }>(
      `select public.${fn}($1) r`,
      [JSON.stringify({ q })],
    )
  ).rows[0].r;
  return r.filas.map((f) => f.nombre);
}

test("rango común: inicio de palabra, espacios opcionales y errores de escritura", async () => {
  const db = await instalar();
  await db.exec("reset role;");
  const rango = async (t: string, q: string) =>
    (
      await db.query<{ r: number }>("select alexmar.rango_busqueda($1,$2) r", [
        t,
        q,
      ])
    ).rows[0].r;
  assert.equal(await rango("Eco Sport", "eco sport"), 0);
  assert.equal(await rango("Eco-Sport 2014", "ecosp"), 1);
  assert.equal(await rango("Faro Ecosport", "eco"), 2);
  assert.equal(await rango("Faro Eco Sport", "ecosport"), 2);
  assert.equal(await rango("Faro Ecosport", "eco s"), 2);
  assert.equal(await rango("Calcomanía decorativa", "eco"), 3);
  assert.equal(await rango("Stop Eco Sport", "ekosport"), 4);
  assert.equal(await rango("Bombillo H4", "bombiyo"), 4);
  assert.equal(await rango("Pedro Echeverría", "eco"), 9);
  assert.equal(await rango("Bombillo H4", "eko"), 9);
  assert.equal(await rango("Cualquier cosa", ""), 2);
});

test("cada buscador muestra primero lo más parecido mientras se escribe", async () => {
  const db = await instalar();
  // Productos (Inventario, Ventas, Compras, Reportes): 'eco' ya trae los Eco Sport primero.
  const eco = await nombres(db, "buscar_productos", "eco");
  assert.deepEqual(eco.slice(0, 3).sort(), [
    "FARO ECOSPORT 2014",
    "PARRILLA FORD ECO-SPORT",
    "STOP ECO SPORT",
  ]);
  assert.ok(
    eco.indexOf("CALCOMANIA DECORATIVA") > eco.indexOf("TAPA ECONOLINE"),
  );
  assert.ok(!eco.includes("BOMBILLO H4"));
  for (const q of ["ecosport", "eco sport", "eco-sport", "ekosport", "sport"])
    assert.deepEqual(
      (await nombres(db, "buscar_productos", q)).sort(),
      ["FARO ECOSPORT 2014", "PARRILLA FORD ECO-SPORT", "STOP ECO SPORT"],
      q,
    );
  assert.deepEqual(await nombres(db, "buscar_productos", "silverao"), [
    "BOMBILLO LED SILVERADO",
  ]);
  assert.deepEqual(await nombres(db, "buscar_productos", "filtor"), [
    "FILTRO DE AIRE TOYOTA",
  ]);
  const aprox = (
    await db.query<{ r: { filas: { aproximado: boolean }[] } }>(
      "select public.buscar_productos($1) r",
      [JSON.stringify({ q: "silverao" })],
    )
  ).rows[0].r.filas[0].aproximado;
  assert.equal(aprox, true);

  // Clientes y proveedores.
  assert.deepEqual(await nombres(db, "buscar_clientes", "eco"), [
    "Ecoservicios CA",
    "Transporte Eco Sport",
  ]);
  assert.deepEqual(await nombres(db, "buscar_clientes", "ecospor"), [
    "Transporte Eco Sport",
  ]);
  assert.deepEqual(await nombres(db, "buscar_proveedores", "eco sport"), [
    "Repuestos Ecosport CA",
  ]);

  // Ventas: por cliente o por producto vendido.
  const id = randomUUID();
  await db.query("select public.emitir_factura_rapida($1)", [
    JSON.stringify({
      id,
      version: 0,
      cliente_id: cliente,
      condicion: "credito",
      moneda: "USD",
      descuento: "0",
      abono: "0",
      metodo_pago: "",
      observaciones: "",
      permite_gratis: false,
      lineas: [
        {
          variante_id: null,
          descripcion: "Instalación de parrilla",
          cantidad: "1",
          precio: "10",
          clase_linea: "servicio",
        },
      ],
    }),
  ]);
  const ventas = async (q: string) =>
    (
      await db.query<{ r: { filas: { id: string }[] } }>(
        "select public.buscar_ventas($1) r",
        [JSON.stringify({ q })],
      )
    ).rows[0].r.filas.map((f) => f.id);
  assert.deepEqual(await ventas("ecospo"), [id]);
  assert.deepEqual(await ventas("parrila"), [id]);
  assert.deepEqual(await ventas("bombillo"), []);

  // Los permisos no cambian.
  await db.exec(`set app.usuario='${general}';`);
  await assert.rejects(nombres(db, "buscar_clientes", "eco"));
});

test("SQL 026: el texto preparado se mantiene al cambiar productos, clasificación y compatibilidades", async () => {
  const db = await instalar();
  await db.exec("reset role;");
  const preparado = async () =>
    (
      await db.query<{ n: number }>(
        `select count(*)::int n from alexmar.busqueda_catalogo b join alexmar.productos a on a.id=b.producto_id
         where b.texto=alexmar.texto_producto(a.id) and b.texto_b=alexmar.texto_busqueda(b.texto)
           and b.texto_aprox=alexmar.texto_aproximado(b.texto_b)`,
      )
    ).rows[0].n;
  assert.equal(await preparado(), productos.length);
  const { id } = (
    await db.query<{ id: string }>(
      "select id from alexmar.productos where nombre='TAPA ECONOLINE'",
    )
  ).rows[0];
  await db.exec(`update alexmar.productos set nombre='TAPA VALVULA' where id='${id}';
    insert into alexmar.compatibilidades(producto_id,marca,modelo) values('${id}','CHEVROLET','SILVERADO');
    insert into alexmar.clasificaciones_catalogo(id,categoria) values('${id}','Motor');`);
  assert.equal(await preparado(), productos.length);
  await db.exec(`set app.usuario='${admin}';set role authenticated;`);
  assert.ok((await nombres(db, "buscar_productos", "valvula")).includes("TAPA VALVULA"));
  assert.ok((await nombres(db, "buscar_productos", "silverao")).includes("TAPA VALVULA"));
  assert.ok(!(await nombres(db, "buscar_productos", "econoline")).length);
  await db.exec("reset role;");
  await db.exec(`delete from alexmar.compatibilidades where producto_id='${id}';delete from alexmar.clasificaciones_catalogo where id='${id}';`);
  assert.equal(await preparado(), productos.length);
  // Mismo resultado que calcular el rango al vuelo.
  const r = (
    await db.query<{ a: number; b: number }>(
      `select count(*) filter (where alexmar.rango_texto(texto_b,'ekosport',texto_aprox)<>alexmar.rango_busqueda(texto,'ekosport'))::int a, count(*)::int b from alexmar.busqueda_catalogo`,
    )
  ).rows[0];
  assert.equal(r.a, 0);
});
