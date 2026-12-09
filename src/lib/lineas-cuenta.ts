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
