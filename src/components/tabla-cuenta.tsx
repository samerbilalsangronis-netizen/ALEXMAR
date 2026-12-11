import Link from "next/link";
import { Fragment } from "react";
import DecimalBase from "decimal.js";
import { Pencil } from "lucide-react";
import { LapizAbono } from "./lapiz-abono";
import { monto, fecha } from "@/lib/formatos";
import {
  type FacturaCuenta,
  agruparPorSeccion,
  descripcionHoja,
} from "@/lib/lineas-cuenta";

const Decimal = DecimalBase.clone({ precision: 128 });

export type FilaCuenta = {
  id: string;
  fecha: string;
  descripcion: string;
  tipo: string;
  importe: string;
  saldo: string;
  cantidad?: string | null;
  precio_unitario?: string | null;
};

const cantidadCorta = (q: string) =>
  q.includes(".") ? q.replace(/\.?0+$/, "") : q;

/**
 * Hoja del cliente como una sola cuenta: cada producto es una fila con su
 * fecha y saldo acumulado, y cada abono es una fila en verde. Al pasar el mouse
 * por una fila editable aparece un lápiz para corregirla.
 */
export function TablaCuenta({
  filas,
  facturas,
  moneda,
  ruta,
  editable,
  clienteId,
}: {
  clienteId?: string;
  filas: FilaCuenta[];
  facturas: FacturaCuenta[];
  moneda: string;
  ruta: string;
  editable: boolean;
}) {
  const porMovimiento = new Map(facturas.map((f) => [f.movimiento_id, f]));
  return (
    <table className="hoja-cuenta">
      <thead>
        <tr>
          <th>Fecha</th>
          <th>Producto / descripción</th>
          <th>Cantidad</th>
          <th>Precio unitario</th>
          <th>Cargo</th>
          <th>Abono</th>
          <th>Saldo</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((m) => {
          const f = porMovimiento.get(m.id);
          if (f && f.lineas.length) {
            // Saldo antes de esta carga; cada producto lo va aumentando.
            let saldo = new Decimal(m.saldo).minus(m.importe);
            return (
              <Fragment key={m.id}>
                {agruparPorSeccion(f.lineas).map((g, gi) => (
                  <Fragment key={gi}>
                    {g.seccion && (
                      <tr className="fila-seccion">
                        <td></td>
                        <td colSpan={3}>{g.seccion}</td>
                        <td colSpan={3}>
                          Subtotal{" "}
                          {monto(
                            g.lineas
                              .reduce(
                                (s, l) => s.plus(l.importe),
                                new Decimal(0),
                              )
                              .toFixed(),
                            moneda,
                          )}
                        </td>
                      </tr>
                    )}
                    {g.lineas.map((l) => {
                      saldo = saldo.plus(l.importe);
                      const primera = l.id === f.lineas[0].id;
                      return (
                        <tr key={l.id} className="fila-editable">
                          <td>{fecha(m.fecha)}</td>
                          <td>
                            {l.descripcion}
                            {primera && f.estado === "anulada" && (
                              <small className="muted"> · Anulada</small>
                            )}
                            {editable && f.editable && (
                              <Link
                                className="lapiz-fila"
                                aria-label={"Editar " + l.descripcion}
                                title="Editar"
                                href={
                                  ruta + "?editar=" + m.id + "#editar-factura"
                                }
                              >
                                <Pencil size={14} aria-hidden="true" />
                              </Link>
                            )}
                          </td>
                          <td>{cantidadCorta(l.cantidad)}</td>
                          <td>{monto(l.precio, moneda)}</td>
                          <td>{monto(l.importe, moneda)}</td>
                          <td>—</td>
                          <td>{monto(saldo.toFixed(), moneda)}</td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
                {!saldo.eq(m.saldo) && (
                  // Descuento u otra diferencia entre los productos y el cargo real.
                  <tr>
                    <td>{fecha(m.fecha)}</td>
                    <td>Descuento / ajuste de la carga</td>
                    <td>—</td>
                    <td>—</td>
                    <td>
                      {monto(
                        new Decimal(m.saldo).minus(saldo).toFixed(),
                        moneda,
                      )}
                    </td>
                    <td>—</td>
                    <td>{monto(m.saldo, moneda)}</td>
                  </tr>
                )}
              </Fragment>
            );
          }
          const abono = m.tipo === "ABONO";
          return (
            <tr
              key={m.id}
              className={abono ? "fila-abono fila-editable" : undefined}
            >
              <td>{fecha(m.fecha)}</td>
              <td>
                {descripcionHoja(m.descripcion)}
                {abono && editable && clienteId && (
                  <LapizAbono clienteId={clienteId} filaId={m.id} />
                )}
              </td>
              <td>{m.cantidad && m.cantidad !== "null" ? m.cantidad : "—"}</td>
              <td>
                {m.precio_unitario && m.precio_unitario !== "null"
                  ? monto(m.precio_unitario, moneda)
                  : "—"}
              </td>
              <td>{m.tipo === "CARGO" ? monto(m.importe, moneda) : "—"}</td>
              <td>{abono ? monto(m.importe, moneda) : "—"}</td>
              <td>{monto(m.saldo, moneda)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
