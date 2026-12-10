import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2, RotateCcw, Check } from "lucide-react";
import { sesion } from "@/lib/supabase";
import { Cabecera } from "@/components/comunes";
import { cantidad, fecha, monto, pagina } from "@/lib/formatos";
import {
  agruparRepetidos,
  type ParRepetido,
  type ProductoRepetido,
} from "@/lib/repetidos";
import {
  descartarGrupo,
  enviarPapelera,
  restaurarProducto,
} from "@/app/repetidos-actions";

const NIVELES: Record<string, { umbral: number; texto: string }> = {
  alto: { umbral: 0.8, texto: "Muy parecidos" },
  medio: { umbral: 0.6, texto: "Parecidos" },
  bajo: { umbral: 0.45, texto: "Algo parecidos" },
};
const AVISOS: Record<string, string> = {
  papelera:
    "Producto enviado a la papelera. Si fue un error, lo puedes restaurar en «Papelera».",
  restaurado: "Producto restaurado: vuelve a estar en el inventario.",
  descartado: "Listo, ese grupo no volverá a aparecer como repetido.",
};
const SQL027 =
  "https://github.com/samerbilalsangronis-netizen/ALEXMAR/blob/main/supabase/migrations/20261210002700_productos_repetidos.sql";

type FilaPapelera = {
  id: string;
  nombre: string;
  referencia: string;
  marca: string;
  precio: string | null;
  fisico: string;
  enviado: string | null;
  motivo: string | null;
};

export default async function Repetidos({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const { db, perfil } = await sesion();
  if (perfil.rol !== "administrador") notFound();
  const p = await searchParams;
  const ver = p.ver === "papelera" ? "papelera" : "repetidos";
  const nivel = NIVELES[p.parecido] ? p.parecido : "medio";
  const ocultos = { parecido: nivel, ver };

  let contenido: React.ReactNode;
  if (ver === "repetidos") {
    const { data, error } = await db.rpc("productos_repetidos", {
      p: { umbral: NIVELES[nivel].umbral },
    });
    if (error) {
      if (["PGRST202", "42883"].includes(error.code)) return <Activar />;
      throw new Error(error.message);
    }
    const d = data as { pares: ParRepetido[]; productos: ProductoRepetido[] };
    const grupos = agruparRepetidos(d.pares, d.productos);
    contenido = (
      <>
        <form className="repetidos-nivel" method="get">
          <input type="hidden" name="ver" value="repetidos" />
          <label>
            Mostrar productos{" "}
            <select name="parecido" defaultValue={nivel}>
              {Object.entries(NIVELES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.texto}
                </option>
              ))}
            </select>
          </label>
          <button className="secundario">Buscar</button>
        </form>
        <p className="muted">
          {grupos.length
            ? `${grupos.length} grupos de posibles repetidos. Revisa cada grupo y manda a la papelera el que sobre. Las facturas y compras antiguas no cambian.`
            : "No encontré productos repetidos con este nivel de parecido."}
        </p>
        <div className="repetidos-grupos">
          {grupos.map((g) => (
            <section
              className="panel repetidos-grupo"
              key={g.productos.map((x) => x.id).join("-")}
            >
              <header>
                <strong>{g.productos.length} productos</strong>
                <span className="muted">
                  {g.motivos.join(" · ")} · parecido{" "}
                  {Math.round(g.parecido * 100)}%
                </span>
              </header>
              <ul>
                {g.productos.map((x) => (
                  <li key={x.id}>
                    <div>
                      <Link href={"/inventario/" + x.id}>{x.nombre}</Link>
                      <small className="muted">
                        {[x.referencia && "Ref. " + x.referencia, x.marca]
                          .filter(Boolean)
                          .join(" · ") || "Sin referencia"}
                      </small>
                      <small>
                        {x.precio == null ? "Sin precio" : monto(x.precio)} ·
                        Stock {cantidad(x.fisico)} · {x.ventas ?? 0} ventas ·{" "}
                        {x.compras ?? 0} compras
                      </small>
                    </div>
                    <form action={enviarPapelera}>
                      <Ocultos {...ocultos} />
                      <input type="hidden" name="id" value={x.id} />
                      <button
                        className="secundario peligro"
                        aria-label={"Enviar a la papelera " + x.nombre}
                      >
                        <Trash2 size={16} aria-hidden="true" /> Papelera
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
              <form action={descartarGrupo}>
                <Ocultos {...ocultos} />
                {g.pares.map((par) => (
                  <input
                    key={par.a + par.b}
                    type="hidden"
                    name="par"
                    value={par.a + ":" + par.b}
                  />
                ))}
                <button className="secundario">
                  <Check size={16} aria-hidden="true" /> No son repetidos
                </button>
              </form>
            </section>
          ))}
        </div>
      </>
    );
  } else {
    const n = pagina(p.pagina);
    const { data, error } = await db.rpc("papelera_productos", {
      p: { pagina: n, tam: 50 },
    });
    if (error) {
      if (["PGRST202", "42883"].includes(error.code)) return <Activar />;
      throw new Error(error.message);
    }
    const d = data as {
      total: number;
      pagina: number;
      hay_mas: boolean;
      filas: FilaPapelera[];
    };
    contenido = (
      <>
        <p className="muted">
          {d.total
            ? `${d.total} productos en la papelera. No aparecen en el inventario ni al facturar; sus facturas y existencias se conservan.`
            : "La papelera está vacía."}
        </p>
        <ul className="panel repetidos-papelera">
          {d.filas.map((x) => (
            <li key={x.id}>
              <div>
                <Link href={"/inventario/" + x.id}>{x.nombre}</Link>
                <small className="muted">
                  {[
                    x.referencia && "Ref. " + x.referencia,
                    x.marca,
                    x.enviado && "Enviado " + fecha(x.enviado),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <small>
                  {x.precio == null ? "Sin precio" : monto(x.precio)} · Stock{" "}
                  {cantidad(x.fisico)}
                </small>
              </div>
              <form action={restaurarProducto}>
                <Ocultos {...ocultos} pagina={String(d.pagina)} />
                <input type="hidden" name="id" value={x.id} />
                <button className="secundario">
                  <RotateCcw size={16} aria-hidden="true" /> Restaurar
                </button>
              </form>
            </li>
          ))}
        </ul>
        <nav className="paginacion" aria-label="Paginación">
          <span>Página {d.pagina}</span>
          <div>
            {d.pagina > 1 && (
              <Link
                className="boton secundario"
                href={`/inventario/repetidos?ver=papelera&pagina=${d.pagina - 1}`}
              >
                Anterior
              </Link>
            )}
            {d.hay_mas && (
              <Link
                className="boton secundario"
                href={`/inventario/repetidos?ver=papelera&pagina=${d.pagina + 1}`}
              >
                Siguiente
              </Link>
            )}
          </div>
        </nav>
      </>
    );
  }

  return (
    <>
      <Link href="/inventario">← Inventario</Link>
      <Cabecera
        titulo="Productos repetidos"
        subtitulo="Encuentra productos parecidos y manda a la papelera los que sobren."
      />
      {p.error && (
        <p role="alert" className="aviso">
          {p.error}
        </p>
      )}
      {AVISOS[p.aviso] && (
        <p role="status" className="exito">
          {AVISOS[p.aviso]}
        </p>
      )}
      <nav className="repetidos-pestanas" aria-label="Secciones">
        <Link
          className={"boton" + (ver === "repetidos" ? "" : " secundario")}
          aria-current={ver === "repetidos" ? "page" : undefined}
          href={`/inventario/repetidos?parecido=${nivel}`}
        >
          Posibles repetidos
        </Link>
        <Link
          className={"boton" + (ver === "papelera" ? "" : " secundario")}
          aria-current={ver === "papelera" ? "page" : undefined}
          href="/inventario/repetidos?ver=papelera"
        >
          <Trash2 size={16} aria-hidden="true" /> Papelera
        </Link>
      </nav>
      {contenido}
    </>
  );
}

function Ocultos(v: Record<string, string>) {
  return (
    <>
      {Object.entries(v).map(([k, x]) => (
        <input key={k} type="hidden" name={k} value={x} />
      ))}
    </>
  );
}

function Activar() {
  return (
    <section className="panel">
      <h2>Activar la revisión de repetidos</h2>
      <p>
        Aplica una vez el{" "}
        <a
          className="enlace-texto"
          href={SQL027}
          target="_blank"
          rel="noreferrer"
        >
          SQL 027 en Supabase
        </a>{" "}
        y recarga. No cambia tus productos, facturas ni existencias.
      </p>
    </section>
  );
}
