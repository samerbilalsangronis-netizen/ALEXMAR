import { FormularioVivo } from "@/components/formulario-vivo";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import DecimalBase from "decimal.js";
import { notFound } from "next/navigation";
import { sesion } from "@/lib/supabase";
import { type Pagina, monto, fecha, pagina } from "@/lib/formatos";
import { Cabecera, Paginacion, Avisos } from "@/components/comunes";
import { GestionPersona } from "@/components/gestion-persona";
import { PdfCliente } from "@/components/pdf-cliente";
import { AbonoCuenta } from "@/components/abono-cuenta";
import { ActivarRapida } from "@/components/activar-rapida";
import { EditorVentaRapida } from "@/components/editor-venta-rapida";
import { EditorFacturaCuenta } from "@/components/editor-factura-cuenta";
import { type FacturaCuenta, etiquetaFactura } from "@/lib/lineas-cuenta";
import { TablaCuenta } from "@/components/tabla-cuenta";
import { LimpiarCuenta, PapeleraCorte } from "@/components/cortes-cuenta";
import type { Cliente } from "../page";
const Decimal = DecimalBase.clone({ precision: 128 });
type Corte = {
  id: string;
  desde: string | null;
  hasta: string;
  cargos: string;
  abonos: string;
  movimientos: number;
  papelera: string | null;
};
export type Estado = Pagina<{
  id: string;
  fecha: string;
  descripcion: string;
  tipo: string;
  importe: string;
  saldo: string;
  cantidad?: string | null;
  precio_unitario?: string | null;
}> & {
  cliente: Cliente | null;
  anterior: string;
  final: string;
  cargos: string;
  abonos: string;
  moneda: string;
};
export default async function Cuenta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const { db, perfil } = await sesion();
  if (perfil.rol !== "administrador") notFound();
  async function consultar<T>(
    nombre: string,
    parametros: Record<string, unknown>,
  ): Promise<T> {
    const { data, error } = await db.rpc(nombre, parametros);
    if (error) throw new Error(error.message);
    return data as T;
  }
  const p = await searchParams;
  const moneda = ["USD", "VES", "COP"].includes(p.moneda) ? p.moneda : "USD";
  const args = { p_id: id, p_moneda: moneda };
  const global = await consultar<Estado>("estado_cliente", args);
  if (!global.cliente) notFound();
  const ruta = "/clientes/" + id;
  const d =
    !p.desde && !p.hasta && pagina(p.pagina) === 1
      ? global
      : await consultar<Estado>("estado_cliente", {
          ...args,
          p_desde: p.desde || null,
          p_hasta: p.hasta || null,
          p_pagina: pagina(p.pagina),
        });
  const exportar = new URLSearchParams({
    id,
    desde: p.desde || "",
    hasta: p.hasta || "",
    moneda,
  });
  // Productos de cada factura de la página (SQL 023). Sin 023 se conserva la descripción anterior.
  async function lineasDe(movimientos: string[]) {
    const { data, error } = await db.rpc("lineas_cuenta_cliente", {
      p_cliente: id,
      p_movimientos: movimientos,
    });
    if (error) {
      if (error.code === "PGRST202") return null;
      throw new Error(error.message);
    }
    return data as FacturaCuenta[];
  }
  const facturasPagina = await lineasDe(
    d.filas
      .filter((m) => m.tipo === "CARGO" && m.descripcion.startsWith("Factura "))
      .map((m) => m.id),
  );
  const conLineas = facturasPagina !== null;
  // Historial anterior de la cuenta (SQL 025). Sin 025 no hay limpieza.
  const { data: datosCortes, error: falloCortes } = await db.rpc(
    "cortes_cliente",
    { p_cliente: id },
  );
  if (falloCortes && falloCortes.code !== "PGRST202")
    throw new Error(falloCortes.message);
  const cortes = falloCortes ? null : ((datosCortes || []) as Corte[]);
  const corteAbierto =
    cortes && p.corte ? cortes.find((c) => c.id === p.corte) || null : null;
  const hojaCorte = corteAbierto
    ? await consultar<Estado>("estado_corte_cliente", {
        p_id: id,
        p_corte: corteAbierto.id,
        p_pagina: pagina(p.corte_pagina),
        p_moneda: moneda,
      })
    : null;
  const lineasCorte = hojaCorte
    ? await lineasDe(
        hojaCorte.filas
          .filter(
            (m) => m.tipo === "CARGO" && m.descripcion.startsWith("Factura "),
          )
          .map((m) => m.id),
      )
    : null;
  const saldoUsd =
    moneda === "USD"
      ? global.final
      : (
          await consultar<Estado>("estado_cliente", {
            p_id: id,
            p_moneda: "USD",
          })
        ).final;
  const puedeLimpiar =
    cortes !== null && global.total > 0 && new Decimal(saldoUsd).eq(0);
  const editar =
    conLineas && p.editar && /^[a-f0-9-]{36}$/i.test(p.editar)
      ? ((await lineasDe([p.editar])) || []).find((f) => f.editable) || null
      : null;
  let productos;
  let config;
  if (p.accion === "cargo" || editar) {
    [productos, config] = await Promise.all([
      consultar<{ filas: Record<string, unknown>[]; paginas: number }>(
        "buscar_productos",
        { p: { pagina: 1, estado: "activos" } },
      ),
      consultar<{ descontar_stock?: boolean; version_rapida?: number }>(
        "configuracion_facturacion",
        {},
      ),
    ]);
  }
  const visibles = cortes ? cortes.filter((c) => !c.papelera) : [];
  const enPapelera = cortes ? cortes.filter((c) => c.papelera) : [];
  const anteriores = p.pestana === "anteriores" && cortes && cortes.length > 0;
  const filtrando = Boolean(p.desde || p.hasta || moneda !== "USD");
  return (
    <>
      <Link href="/clientes">← Clientes</Link>
      <Cabecera
        titulo={global.cliente.nombre}
        subtitulo={
          (global.cliente.documento || "Sin documento") +
          " · " +
          (global.cliente.telefono || "Sin teléfono")
        }
      >
        <div className="cabecera-cliente">
          <Link
            className="boton"
            href={ruta + "?accion=cargo#operacion-cuenta"}
          >
            Agregar productos
          </Link>
          <Link
            className="boton secundario"
            href={ruta + "?accion=abono#operacion-cuenta"}
          >
            Registrar abono
          </Link>
          <PdfCliente id={id} nombre={global.cliente.nombre} />
        </div>
      </Cabecera>
      <Avisos p={p} />
      <GestionPersona tipo="cliente" dato={global.cliente} />
      <section className="indicadores factura-indicadores">
        <article>
          <small>CUENTA TOTAL · {moneda}</small>
          <strong>{monto(global.final, moneda)}</strong>
          <span>Saldo pendiente del cliente</span>
        </article>
        <article>
          <small>TOTAL CARGADO · {moneda}</small>
          <strong>{monto(global.cargos, moneda)}</strong>
          <span>Productos y cargos acumulados</span>
        </article>
        <article>
          <small>TOTAL ABONADO · {moneda}</small>
          <strong>{monto(global.abonos, moneda)}</strong>
          <span>Abonos y pagos acumulados</span>
        </article>
      </section>
      {puedeLimpiar && <LimpiarCuenta clienteId={id} />}
      {p.accion && (
        <section id="operacion-cuenta">
          <div className="acciones">
            <h2>
              {p.accion === "cargo"
                ? "Agregar productos a la cuenta"
                : "Abonar a la cuenta"}
            </h2>
            <Link className="boton secundario" href={ruta}>
              Cerrar y ver historial
            </Link>
          </div>
          {p.accion === "cargo" &&
            productos &&
            (config?.version_rapida ? (
              <EditorVentaRapida
                key={id}
                clave={randomUUID()}
                separadores={conLineas}
                cliente={{
                  id,
                  nombre: global.cliente.nombre,
                  documento: global.cliente.documento || undefined,
                }}
                productos={productos.filas.map((r) => ({
                  id: String(r.id),
                  variante_id: String(r.variante_id),
                  nombre: String(r.nombre),
                  precio: r.precio === null ? null : String(r.precio),
                  disponible: String(r.disponible),
                }))}
              />
            ) : (
              <ActivarRapida />
            ))}
          {p.accion === "abono" && <AbonoCuenta id={id} saldo={saldoUsd} />}
        </section>
      )}
      {editar && productos && (
        <section id="editar-factura">
          <EditorFacturaCuenta
            key={editar.venta_id + ":" + editar.version}
            ventaId={editar.venta_id}
            numero={etiquetaFactura(editar.numero)}
            version={editar.version}
            lineas={editar.lineas}
            ruta={ruta}
            productos={productos.filas.map((r) => ({
              id: String(r.id),
              variante_id: String(r.variante_id),
              nombre: String(r.nombre),
              precio: r.precio === null ? null : String(r.precio),
              disponible: String(r.disponible),
            }))}
          />
        </section>
      )}
      <section className="panel" id="historial">
        <nav className="pestanas" aria-label="Historial del cliente">
          <Link
            href={ruta + (moneda !== "USD" ? "?moneda=" + moneda : "")}
            aria-current={anteriores ? undefined : "page"}
          >
            Cuenta actual
          </Link>
          {cortes && cortes.length > 0 && (
            <Link
              href={
                ruta + "?pestana=anteriores&moneda=" + moneda + "#historial"
              }
              aria-current={anteriores ? "page" : undefined}
            >
              Cuentas anteriores ({visibles.length})
            </Link>
          )}
          {!anteriores && (
            <details open={filtrando}>
              <summary>Filtrar</summary>
              <FormularioVivo className="factura-filtro-fila">
                <label>
                  Desde
                  <input type="date" name="desde" defaultValue={p.desde} />
                </label>
                <label>
                  Hasta
                  <input type="date" name="hasta" defaultValue={p.hasta} />
                </label>
                <label>
                  Moneda
                  <select name="moneda" defaultValue={moneda}>
                    <option>USD</option>
                    <option>VES</option>
                    <option>COP</option>
                  </select>
                </label>
                <Link href={ruta}>Quitar filtros</Link>
                <a href={"/api/exportar?" + exportar}>Descargar CSV</a>
              </FormularioVivo>
            </details>
          )}
        </nav>
        {anteriores ? (
          <>
            <p className="muted">
              Cuentas ya pagadas y limpiadas. Ábrelas cuando las necesites.
            </p>
            {visibles.map((c) => (
              <BloqueCorte key={c.id} c={c} />
            ))}
            {!visibles.length && (
              <p className="vacio">
                Todas las cuentas anteriores están en la papelera.
              </p>
            )}
            {enPapelera.length > 0 && (
              <details className="mas-opciones">
                <summary>Papelera ({enPapelera.length})</summary>
                {enPapelera.map((c) => (
                  <BloqueCorte key={c.id} c={c} />
                ))}
              </details>
            )}
          </>
        ) : (
          <>
            {!p.desde && !p.hasta && !new Decimal(d.anterior).eq(0) && (
              <p>Saldo al inicio: {monto(d.anterior, moneda)}</p>
            )}
            {(p.desde || p.hasta) && (
              <p>
                Saldo al inicio: {monto(d.anterior, moneda)} · Cargos del
                periodo: {monto(d.cargos, moneda)} · Abonos del periodo:{" "}
                {monto(d.abonos, moneda)} · Saldo al cierre:{" "}
                {monto(d.final, moneda)}
              </p>
            )}
            <div className="tabla-contenedor">
              <TablaCuenta
                filas={d.filas}
                facturas={facturasPagina || []}
                moneda={moneda}
                ruta={ruta}
                clienteId={id}
                editable
              />
              {!d.total && (
                <p className="vacio">No hay movimientos en este periodo.</p>
              )}
            </div>
            <Paginacion
              {...d}
              ruta={ruta}
              parametros={{
                moneda,
                desde: p.desde || "",
                hasta: p.hasta || "",
              }}
            />
          </>
        )}
      </section>
    </>
  );

  function BloqueCorte({ c }: { c: Corte }) {
    const abierto = corteAbierto?.id === c.id && hojaCorte;
    return (
      <article className="bloque-corte">
        <div className="acciones">
          <div>
            <strong>
              {c.desde ? "Del " + fecha(c.desde) + " al " : "Hasta el "}
              {fecha(c.hasta)}
            </strong>
            <small className="muted">
              {" "}
              · Cargado {monto(c.cargos)} · Abonado {monto(c.abonos)}
            </small>
          </div>
          <div className="acciones">
            {abierto ? (
              <Link
                className="boton secundario"
                href={
                  ruta + "?pestana=anteriores&moneda=" + moneda + "#historial"
                }
              >
                Cerrar
              </Link>
            ) : (
              <Link
                className="boton secundario"
                href={
                  ruta +
                  "?pestana=anteriores&corte=" +
                  c.id +
                  "&moneda=" +
                  moneda +
                  "#historial"
                }
              >
                Ver
              </Link>
            )}
            <PapeleraCorte id={c.id} enPapelera={Boolean(c.papelera)} />
          </div>
        </div>
        {abierto && hojaCorte && (
          <>
            <div className="tabla-contenedor">
              <TablaCuenta
                filas={hojaCorte.filas}
                facturas={lineasCorte || []}
                moneda={moneda}
                ruta={ruta}
                editable={false}
              />
            </div>
            <Paginacion
              {...hojaCorte}
              ruta={ruta}
              parametroPagina="corte_pagina"
              parametros={{ pestana: "anteriores", corte: c.id, moneda }}
            />
          </>
        )}
      </article>
    );
  }
}
