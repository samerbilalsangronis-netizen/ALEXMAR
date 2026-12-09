import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { filasALineas, type FilaRapida } from "../src/lib/venta-rapida";

const admin = "11111111-1111-4111-8111-111111111111",
  general = "33333333-3333-4333-8333-333333333333",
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
     insert into alexmar.clientes(id,nombre) values('${cliente}','Cliente sintético');
     insert into alexmar.productos(id,nombre) values('${producto}','Faro sintético');
     insert into alexmar.variantes(id,producto_id,nombre,precio) values('${producto}','${producto}','Principal',10);
     insert into alexmar.movimientos_stock(variante_id,cantidad,motivo,usuario_id,idempotencia) values('${producto}',10,'Inicial','${admin}','prueba-inicial');
     update alexmar.configuracion_comercial set descontar_stock=true where id=1;
     set app.usuario='${admin}';set role authenticated;`,
  );
  return db;
}
async function stock(db: PGlite) {
  await db.exec("reset role;");
  const s = (
    await db.query<{ s: string }>(
      `select sum(cantidad)::text s from alexmar.movimientos_stock where variante_id='${producto}'`,
    )
  ).rows[0].s;
  await db.exec("set role authenticated;");
  return String(Number(s));
}
const saldo = async (db: PGlite) =>
  String(Number((await rpc(db, "estado_cliente", [cliente])).final));

async function cargar(db: PGlite) {
  const id = randomUUID();
  await json(db, "emitir_factura_rapida", {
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
        variante_id: producto,
        descripcion: "Faro sintético",
        cantidad: "2",
        precio: "10",
        clase_linea: "producto",
        seccion: "Cargo 1722",
      },
      {
        variante_id: null,
        descripcion: "Instalación",
        cantidad: "1",
        precio: "15",
        clase_linea: "servicio",
        seccion: "Cargo 1722",
      },
      {
        variante_id: null,
        descripcion: "Pieza sin cargar",
        cantidad: "1",
        precio: "5",
        clase_linea: "producto_pendiente",
        seccion: "Tritón",
      },
    ],
  });
  return id;
}
async function lineas(db: PGlite) {
  const e = await rpc(db, "estado_cliente", [cliente]);
  return rpc(db, "lineas_cuenta_cliente", [
    cliente,
    `{${e.filas.map((f: { id: string }) => f.id).join(",")}}`,
  ]);
}

test("filas con separador se convierten en líneas con sección", () => {
  const base = { cantidad: "1", precio: "", variante_id: null } as const;
  const filas: FilaRapida[] = [
    { ...base, clave: "a", descripcion: "Cargo 1722", tipo: "separador" },
    {
      ...base,
      clave: "b",
      descripcion: "Faro",
      precio: "10",
      tipo: "producto",
    },
    { ...base, clave: "c", descripcion: "", tipo: "producto" },
    { ...base, clave: "d", descripcion: "Tritón", tipo: "separador" },
    { ...base, clave: "e", descripcion: "Mica", precio: "3", tipo: "servicio" },
  ];
  const ls = filasALineas(filas);
  assert.deepEqual(
    ls.map((l) => [l.descripcion, l.seccion]),
    [
      ["Faro", "Cargo 1722"],
      ["Mica", "Tritón"],
    ],
  );
  assert.throws(
    () =>
      filasALineas([
        { ...base, clave: "x", descripcion: "Solo", tipo: "separador" },
      ]),
    /al menos una fila/,
  );
});

test("lista, separadores y edición directa de una factura a crédito", async () => {
  const db = await instalar();
  const id = await cargar(db);
  assert.equal(await stock(db), "8");
  assert.equal(await saldo(db), "40");

  let [f] = await lineas(db);
  assert.equal(f.venta_id, id);
  assert.equal(f.editable, true);
  assert.deepEqual(
    f.lineas.map((l: any) => [l.descripcion, l.cantidad, l.seccion]),
    [
      ["Faro sintético", "2", "Cargo 1722"],
      ["Instalación", "1", "Cargo 1722"],
      ["Pieza sin cargar", "1", "Tritón"],
    ],
  );
  const ficha = await rpc(db, "ficha_venta", [id]);
  assert.equal(ficha.lineas[2].seccion, "Tritón");

  // Corregir cantidad y precio, quitar el pendiente, agregar otro producto.
  const clave = randomUUID();
  const cambio = {
    id,
    clave,
    version: f.version,
    lineas: [
      {
        id: f.lineas[0].id,
        variante_id: producto,
        descripcion: "x",
        cantidad: "3",
        precio: "9",
        seccion: "Cargo 1722",
      },
      {
        id: f.lineas[1].id,
        descripcion: "Instalación completa",
        cantidad: "1",
        precio: "20",
        clase_linea: "servicio",
        seccion: "Cargo 1722",
      },
      {
        descripcion: "Calcomanía",
        cantidad: "2",
        precio: "2.5",
        clase_linea: "servicio",
        seccion: "Tritón",
      },
    ],
  };
  const r = await json(db, "editar_factura_cuenta", cambio);
  assert.equal(Number(r.total), 52);
  assert.equal(await stock(db), "7");
  assert.equal(await saldo(db), "52");
  // Reintento idéntico no duplica; con otros datos se rechaza.
  await json(db, "editar_factura_cuenta", cambio);
  assert.equal(await stock(db), "7");
  await assert.rejects(
    json(db, "editar_factura_cuenta", {
      ...cambio,
      lineas: cambio.lineas.slice(0, 2),
    }),
    /otros datos/,
  );
  const pendientes = await rpc(db, "listar_productos_sin_cargar", [1]);
  assert.equal(pendientes.total, 0);

  [f] = await lineas(db);
  assert.deepEqual(
    f.lineas.map((l: any) => [l.descripcion, l.cantidad, l.precio, l.seccion]),
    [
      ["Faro sintético", "3", "9", "Cargo 1722"],
      ["Instalación completa", "1", "20", "Cargo 1722"],
      ["Calcomanía", "2", "2.5", "Tritón"],
    ],
  );
  // Versión anterior rechazada.
  await assert.rejects(
    json(db, "editar_factura_cuenta", { ...cambio, clave: randomUUID() }),
    /cambió/,
  );

  // Con abono, el total no puede bajar del pago.
  await json(db, "cobrar_factura", {
    id,
    idempotencia: randomUUID(),
    monto: "50",
    metodo: "Efectivo",
  });
  [f] = await lineas(db);
  await assert.rejects(
    json(db, "editar_factura_cuenta", {
      id,
      clave: randomUUID(),
      version: f.version,
      lineas: [
        {
          id: f.lineas[0].id,
          variante_id: producto,
          cantidad: "1",
          precio: "9",
        },
      ],
    }),
    /pagos por 50/,
  );
  // Stock insuficiente al aumentar.
  await assert.rejects(
    json(db, "editar_factura_cuenta", {
      id,
      clave: randomUUID(),
      version: f.version,
      lineas: [
        {
          id: f.lineas[0].id,
          variante_id: producto,
          cantidad: "11",
          precio: "9",
        },
      ],
    }),
    /insuficiente/,
  );
  assert.equal(await stock(db), "7");

  // Anular devuelve la salida neta, incluida la edición.
  await rpc(db, "anular_venta", [id, "Prueba de anulación", true]);
  assert.equal(await stock(db), "10");
  [f] = await lineas(db);
  assert.equal(f.editable, false);

  // Permisos: General no puede consultar ni editar.
  await db.exec(`set app.usuario='${general}';`);
  await assert.rejects(lineas(db));
  await assert.rejects(
    json(db, "editar_factura_cuenta", {
      id,
      clave: randomUUID(),
      version: 1,
      lineas: [],
    }),
  );
});
