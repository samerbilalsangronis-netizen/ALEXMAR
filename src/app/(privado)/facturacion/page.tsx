import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { sesion } from "@/lib/supabase";
import { Cabecera } from "@/components/comunes";
import { FormularioVivo } from "@/components/formulario-vivo";
import { VenderRapido } from "@/components/vender-rapido";
import { RegistrarGasto, QuitarGasto } from "@/components/gastos-negocio";
import { cantidad, monto } from "@/lib/formatos";
import {
  COOKIE_TIENDA,
  TIENDAS,
  nombreTienda,
  tiendaDeCookie,
} from "@/lib/tiendas";
import {
  VISTAS,
  cuando,
  hoyCaracas,
  mover,
  periodo,
  titulo,
  vistaValida,
} from "@/lib/periodo-ventas";

type Control = {
  resumen: {
    contado: string;
    abonos: string;
    entro: string;
    credito: string;
    proveedores: string;
    gastos: string;
    queda: string;
    ventas_contado: number;
    clientes_credito: number;
    clientes_abono: number;
    por_cobrar: string;
  };
  por_tienda: { tienda: string; entro: string; credito: string }[];
  metodos: { metodo: string; entro: string; salio: string }[];
  contado: {
    id: string;
    fecha: string;
    tienda: string;
    total: string;
    metodo: string | null;
    productos: string;
    cliente: string | null;
  }[];
  credito: {
    id: string;
    fecha: string;
    tienda: string;
    total: string;
    pagado: string;
    productos: string;
    cliente_id: string;
    cliente: string;
    debe: string;
  }[];
  abonos: {
    fecha: string;
    tienda: string;
    monto: string;
    metodo: string;
    cliente_id: string | null;
    cliente: string | null;
    debe: string;
  }[];
  gastos: {
    id: string;
    fecha: string;
    tienda: string;
    monto: string;
    metodo: string;
    concepto: string;
    usuario: string;
  }[];
  proveedores: {
    fecha: string;
    tienda: string;
    monto: string;
    metodo: string;
    proveedor: string;
  }[];
  busqueda:
    | {
        venta_id: string;
        fecha: string;
        tienda: string;
        condicion: string;
        cliente: string | null;
        descripcion: string;
        cantidad: string;
        precio: string;
        importe: string;
      }[]
    | null;
};

export default async function Ventas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const { db, perfil } = await sesion();
  if (!["administrador", "ventas"].includes(perfil.rol)) notFound();
  const p = await searchParams;
  const actual =
    tiendaDeCookie((await cookies()).get(COOKIE_TIENDA)?.value) ?? "tovar";
  const filtroTienda =
    p.t === "todas" ? "todas" : (tiendaDeCookie(p.t) ?? actual);
  const hoy = hoyCaracas();
  const vista = vistaValida(p.v);
  const rango = periodo(vista, p.f, hoy);
  const q = (p.q || "").slice(0, 100);
  const [{ data, error }, porRevisar] = await Promise.all([
    db.rpc("control_ventas", {
      p: {
        desde: rango.desde,
        hasta: rango.hasta,
        tienda: filtroTienda === "todas" ? "" : filtroTienda,
        q,
      },
    }),
    // Productos vendidos que no estaban en el inventario (solo el administrador los revisa).
    perfil.rol === "administrador"
      ? db.rpc("listar_productos_sin_cargar", { p_pagina: 1 })
      : Promise.resolve({ data: null }),
  ]);
  if (error) throw new Error(error.message);
  const revisar = Number(
    (porRevisar.data as { total?: number } | null)?.total || 0,
  );
  const d = data as Control;
  const r = d.resumen;
  const enlace = (cambios: Record<string, string>) => {
    const u = new URLSearchParams({
      v: vista,
      f: rango.fecha,
      t: filtroTienda,
      ...(q ? { q } : {}),
      ...cambios,
    });
    return "/facturacion?" + u.toString();
  };
  const esHoy = rango.desde <= hoy && hoy <= rango.hasta;
  const deLasDos = filtroTienda === "todas";
  const etiquetaTienda = (t: string) =>
    deLasDos ? <span className="ventas-tienda">{nombreTienda(t)}</span> : null;
  const queHoy =
    vista === "d" ? (esHoy ? "hoy" : "ese día") : "en este periodo";
  return (
    <>
      <Cabecera
        titulo="Ventas"
        subtitulo="Lo que entró, lo que salió a crédito y lo que se cobró."
      >
        <div className="acciones">
          <Link className="boton" href="/facturacion/nueva">
            <Plus size={17} /> Registrar venta
          </Link>
        </div>
      </Cabecera>

      {p.guardado && (
        <p role="status" className="exito">
          Venta registrada.
        </p>
      )}
      <VenderRapido tienda={nombreTienda(actual)} />
      {revisar > 0 && (
        <p className="ventas-revisar">
          <Link href="/inventario/pendientes">
            {revisar === 1
              ? "1 producto vendido no está en el inventario: revisar"
              : revisar +
                " productos vendidos no están en el inventario: revisar"}
          </Link>
        </p>
      )}

      <section className="ventas-barra">
        <div className="ventas-dia">
          <Link
            href={enlace({ f: mover(vista, rango.fecha, -1) })}
            aria-label="Periodo anterior"
          >
            <ChevronLeft size={20} />
          </Link>
          <strong>{titulo(vista, rango.desde, rango.hasta, hoy)}</strong>
          <Link
            href={enlace({ f: mover(vista, rango.fecha, 1) })}
            aria-label="Periodo siguiente"
          >
            <ChevronRight size={20} />
          </Link>
        </div>
        <nav className="ventas-segmentos" aria-label="Periodo">
          {VISTAS.map((x) => (
            <Link
              key={x.id}
              href={enlace({ v: x.id })}
              aria-current={x.id === vista ? "page" : undefined}
              title={x.nombre}
            >
              {x.letra}
            </Link>
          ))}
        </nav>
        <nav className="ventas-segmentos" aria-label="Tienda">
          {[...TIENDAS.map((t) => [t.id, t.nombre]), ["todas", "Las dos"]].map(
            ([id, nombre]) => (
              <Link
                key={id}
                href={enlace({ t: id })}
                aria-current={id === filtroTienda ? "page" : undefined}
              >
                {nombre}
              </Link>
            ),
          )}
        </nav>
        {!esHoy && (
          <Link className="ventas-hoy" href={enlace({ f: hoy })}>
            Ir a hoy
          </Link>
        )}
      </section>

      <details className="ventas-historial" open={Boolean(q)}>
        <summary>Buscar en ventas anteriores</summary>
        <FormularioVivo className="ventas-buscar">
          <input type="hidden" name="v" value={vista} />
          <input type="hidden" name="f" value={rango.fecha} />
          <input type="hidden" name="t" value={filtroTienda} />
          <Search size={17} aria-hidden="true" />
          <input
            name="q"
            defaultValue={q}
            aria-label="Buscar en ventas anteriores"
            placeholder="¿Cuándo y a quién se vendió…? (producto o cliente)"
            autoComplete="off"
          />
          {q && <Link href={enlace({ q: "" })}>Cerrar</Link>}
        </FormularioVivo>
      </details>

      {d.busqueda ? (
        <section className="panel ventas-lista">
          <h2>
            Ventas anteriores de “{q}”{" "}
            <em>{d.busqueda.length} resultados · todas las fechas</em>
          </h2>
          {d.busqueda.length === 0 && (
            <p className="muted">No hay ventas con ese producto o cliente.</p>
          )}
          {d.busqueda.map((b, i) => (
            <div className="ventas-fila" key={b.venta_id + i}>
              <div>
                {b.descripcion} ×{cantidad(b.cantidad)}
                <small>
                  {new Intl.DateTimeFormat("es-VE", {
                    timeZone: "America/Caracas",
                    dateStyle: "medium",
                  }).format(new Date(b.fecha))}{" "}
                  · {b.condicion === "credito" ? "Crédito" : "Contado"}
                  {b.cliente ? " · " + b.cliente : ""} ·{" "}
                  {nombreTienda(b.tienda)}
                </small>
              </div>
              <div className="ventas-monto">
                {monto(b.importe)}
                <small>{monto(b.precio)} c/u</small>
                <Link
                  className="ventas-ver"
                  href={"/facturacion/" + b.venta_id}
                >
                  Ver factura
                </Link>
              </div>
            </div>
          ))}
        </section>
      ) : (
        <>
          <section className="ventas-indicadores">
            <article className="ventas-entro">
              <div>
                <small>DINERO QUE ENTRÓ {queHoy.toUpperCase()}</small>
                <strong>{monto(r.entro)}</strong>
                <span>
                  Contado {monto(r.contado)} + abonos {monto(r.abonos)}
                </span>
              </div>
              {/* Resumen del día a la derecha: ingresos, egresos y lo que queda. */}
              <dl className="ventas-balance" aria-label={"Balance " + queHoy}>
                <div>
                  <dt>Ingresos</dt>
                  <dd className="ventas-verde">{monto(r.entro)}</dd>
                </div>
                <div>
                  <dt>Egresos</dt>
                  <dd className="ventas-rojo">
                    − {monto(Number(r.proveedores) + Number(r.gastos))}
                  </dd>
                </div>
                <div className="ventas-balance-total">
                  <dt>Queda</dt>
                  <dd>{monto(r.queda)}</dd>
                </div>
              </dl>
            </article>
            <article>
              <small>CONTADO</small>
              <strong>{monto(r.contado)}</strong>
              <span>
                {r.ventas_contado} {r.ventas_contado === 1 ? "venta" : "ventas"}
              </span>
            </article>
            <article>
              <small>ABONOS RECIBIDOS</small>
              <strong>{monto(r.abonos)}</strong>
              <span>
                {r.clientes_abono}{" "}
                {r.clientes_abono === 1 ? "cliente" : "clientes"}
              </span>
            </article>
            <article className="ventas-credito">
              <small>A CRÉDITO (NO ES INGRESO)</small>
              <strong>{monto(r.credito)}</strong>
              <span>
                {r.clientes_credito}{" "}
                {r.clientes_credito === 1 ? "cliente" : "clientes"} · ya bajó
                del inventario
              </span>
            </article>
            <article>
              <small>SALIÓ DINERO</small>
              <strong>{monto(Number(r.proveedores) + Number(r.gastos))}</strong>
              <span>
                Gastos {monto(r.gastos)} · proveedores {monto(r.proveedores)}
              </span>
            </article>
          </section>

          {deLasDos && (
            <section className="panel ventas-lista">
              <h2>
                Comparación por tienda <em>dinero que entró</em>
              </h2>
              {d.por_tienda.map((x) => (
                <div className="ventas-fila" key={x.tienda}>
                  <div>
                    {nombreTienda(x.tienda)}
                    <small>A crédito: {monto(x.credito)}</small>
                  </div>
                  <div className="ventas-monto ventas-verde">
                    {monto(x.entro)}
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="panel ventas-lista">
            <h2>
              Vendido de contado <em>{monto(r.contado)}</em>
            </h2>
            {d.contado.length === 0 && (
              <p className="muted">Sin ventas de contado {queHoy}.</p>
            )}
            {d.contado.map((v) => (
              <Link
                className="ventas-fila"
                key={v.id}
                href={"/facturacion/" + v.id}
              >
                <div>
                  {v.productos || "Venta"}
                  <small>
                    {cuando(v.fecha, vista)}
                    {v.metodo ? " · " + v.metodo : ""}
                    {v.cliente ? " · " + v.cliente : ""}
                    {etiquetaTienda(v.tienda)}
                  </small>
                </div>
                <div className="ventas-monto">{monto(v.total)}</div>
              </Link>
            ))}
            {r.ventas_contado > d.contado.length && (
              <p className="muted">
                Se muestran las {d.contado.length} más recientes de{" "}
                {r.ventas_contado}.
              </p>
            )}
          </section>

          <section className="panel ventas-lista">
            <h2>
              Salió a crédito <em>{monto(r.credito)}</em>
            </h2>
            {d.credito.length === 0 && (
              <p className="muted">Nada salió a crédito {queHoy}.</p>
            )}
            {d.credito.map((v) => (
              <Link
                className="ventas-fila"
                key={v.id}
                href={"/facturacion/" + v.id}
              >
                <div>
                  <strong>{v.cliente}</strong>
                  <small>
                    {v.productos}
                    {vista !== "d" ? " · " + cuando(v.fecha, vista) : ""}
                    {Number(v.pagado) > 0
                      ? " · pagó " + monto(v.pagado) + " al llevar"
                      : ""}
                    {etiquetaTienda(v.tienda)}
                  </small>
                </div>
                <div className="ventas-monto ventas-azul">
                  {monto(v.total)}
                  <small>debe hoy {monto(v.debe)}</small>
                </div>
              </Link>
            ))}
          </section>

          <section className="panel ventas-lista">
            <h2>
              Abonos recibidos <em>{monto(r.abonos)}</em>
            </h2>
            {d.abonos.length === 0 && (
              <p className="muted">No se recibieron abonos {queHoy}.</p>
            )}
            {d.abonos.map((a, i) => (
              <div className="ventas-fila" key={i}>
                <div>
                  <strong>{a.cliente || "Cliente"}</strong>
                  <small>
                    {vista !== "d" ? cuando(a.fecha, vista) + " · " : ""}
                    {a.metodo}
                    {Number(a.monto) < 0 ? " · corrección" : ""}
                    {etiquetaTienda(a.tienda)}
                  </small>
                </div>
                <div className="ventas-monto ventas-verde">
                  {monto(a.monto)}
                  <small>le resta {monto(a.debe)}</small>
                </div>
              </div>
            ))}
          </section>

          <section className="panel ventas-lista">
            <h2>
              Gastos del negocio <em>{monto(r.gastos)}</em>
            </h2>
            {d.gastos.length === 0 && (
              <p className="muted">No se anotaron gastos {queHoy}.</p>
            )}
            {d.gastos.map((x) => (
              <div className="ventas-fila" key={x.id}>
                <div>
                  <strong>{x.concepto}</strong>
                  <small>
                    {cuando(x.fecha, vista)} · {x.metodo}
                    {x.usuario ? " · " + x.usuario : ""}
                    {etiquetaTienda(x.tienda)}
                  </small>
                </div>
                <div className="ventas-monto">
                  − {monto(x.monto)}
                  {perfil.rol === "administrador" && (
                    <QuitarGasto id={x.id} concepto={x.concepto} />
                  )}
                </div>
              </div>
            ))}
            <RegistrarGasto tienda={nombreTienda(actual)} />
          </section>

          {d.proveedores.length > 0 && (
            <section className="panel ventas-lista">
              <h2>
                Pagado a proveedores <em>{monto(r.proveedores)}</em>
              </h2>
              {d.proveedores.map((x, i) => (
                <div className="ventas-fila" key={i}>
                  <div>
                    <strong>{x.proveedor}</strong>
                    <small>
                      {vista !== "d" ? cuando(x.fecha, vista) + " · " : ""}
                      {x.metodo}
                      {etiquetaTienda(x.tienda)}
                    </small>
                  </div>
                  <div className="ventas-monto">− {monto(x.monto)}</div>
                </div>
              ))}
            </section>
          )}

          <section className="panel ventas-lista">
            <h2>Cuadre de caja</h2>
            {d.metodos.length === 0 && (
              <p className="muted">Sin movimientos de dinero {queHoy}.</p>
            )}
            {d.metodos.map((m) => (
              <div className="ventas-fila" key={m.metodo}>
                <div>{m.metodo}</div>
                <div className="ventas-monto">
                  {monto(Number(m.entro) - Number(m.salio))}
                  {Number(m.salio) > 0 && (
                    <small>
                      entró {monto(m.entro)} · salió {monto(m.salio)}
                    </small>
                  )}
                </div>
              </div>
            ))}
            {(Number(r.proveedores) > 0 || Number(r.gastos) > 0) && (
              <p className="muted">
                Ya se restaron gastos ({monto(r.gastos)}) y pagos a proveedores
                ({monto(r.proveedores)}).
              </p>
            )}
            <div className="ventas-fila ventas-total">
              <div>Queda en caja</div>
              <div className="ventas-monto">{monto(r.queda)}</div>
            </div>
            <p className="muted">
              Por cobrar a todos los clientes hoy:{" "}
              <strong>{monto(r.por_cobrar)}</strong>
            </p>
          </section>
        </>
      )}
    </>
  );
}
