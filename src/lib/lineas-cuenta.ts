import DecimalBase from "decimal.js";
/** Línea de una factura mostrada en el historial del cliente (SQL 023). */
export type LineaCuenta = {
  id: string;
  variante_id: string | null;
  descripcion: string;
  cantidad: string;
  precio: string;
  importe: string;
  seccion: string | null;
  clase_linea: "producto" | "servicio" | "producto_pendiente";
  /** Ya completada en inventario: se puede corregir, no quitar. */
  fija: boolean;
};
export type FacturaCuenta = {
  movimiento_id: string;
  venta_id: string;
  numero: number;
  version: number;
  estado: string;
  total: string;
  editable: boolean;
  lineas: LineaCuenta[];
};
export const etiquetaFactura = (numero: number) =>
  "V-" + String(numero).padStart(6, "0");

/**
 * Cada cliente a crédito tiene UNA sola factura general: en la hoja y en el PDF no se
 * muestran los números internos de cada carga (V-000123). Por dentro se conservan.
 */
export function descripcionHoja(d: string) {
  const cobro = /^Cobro factura V-\d+/i;
  if (cobro.test(d)) return "Abono" + d.replace(cobro, "");
  return d.replace(/^Factura V-\d+( · )?/i, "") || "Productos cargados";
}

/** Agrupa líneas consecutivas por separador, conservando el orden. */
export function agruparPorSeccion(lineas: LineaCuenta[]) {
  const grupos: { seccion: string; lineas: LineaCuenta[] }[] = [];
  for (const l of lineas) {
    const s = l.seccion || "";
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.seccion === s) ultimo.lineas.push(l);
    else grupos.push({ seccion: s, lineas: [l] });
  }
  return grupos;
}

export type FilaPlana = {
  fecha: string;
  descripcion: string;
  tipo: string;
  importe: string;
  saldo: string;
  cantidad?: string | null;
  precio_unitario?: string | null;
};

/**
 * Convierte cada carga con productos en una fila por producto, con su saldo
 * acumulado. Si los productos no suman el cargo (descuento), añade el ajuste.
 */
export function aplanarCuenta(
  filas: (FilaPlana & { id: string })[],
  facturas: FacturaCuenta[],
): FilaPlana[] {
  const porMovimiento = new Map(facturas.map((f) => [f.movimiento_id, f]));
  const salida: FilaPlana[] = [];
  for (const m of filas) {
    const f = porMovimiento.get(m.id);
    if (!f || !f.lineas.length) {
      salida.push({ ...m, descripcion: descripcionHoja(m.descripcion) });
      continue;
    }
    let saldo = new DecimalBase(m.saldo).minus(m.importe);
    for (const l of f.lineas) {
      saldo = saldo.plus(l.importe);
      salida.push({
        fecha: m.fecha,
        descripcion: (l.seccion ? l.seccion + " · " : "") + l.descripcion,
        tipo: "CARGO",
        importe: l.importe,
        saldo: saldo.toFixed(),
        cantidad: l.cantidad.includes(".")
          ? l.cantidad.replace(/\.?0+$/, "")
          : l.cantidad,
        precio_unitario: l.precio,
      });
    }
    if (!saldo.eq(m.saldo))
      salida.push({
        fecha: m.fecha,
        descripcion: "Descuento / ajuste de la carga",
        tipo: "CARGO",
        importe: new DecimalBase(m.saldo).minus(saldo).toFixed(),
        saldo: m.saldo,
      });
  }
  return salida;
}
