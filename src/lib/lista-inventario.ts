/** Filtros del inventario que cambian la lista de productos (no incluye avisos ni página). */
export const CLAVES_LISTA_INVENTARIO = [
  "q",
  "agrupar",
  "marca_vehiculo",
  "categoria",
  "modelo",
  "categoria_origen",
  "vehiculo",
  "stock",
  "precio",
  "anio",
  "marca",
  "ubicacion",
  "precio_min",
  "precio_max",
  "orden",
  "estado",
] as const;
/** Texto estable de los filtros activos, para saber si la lista mostrada corresponde a la URL. */
export function claveLista(p: URLSearchParams | Record<string, string>) {
  const q = p instanceof URLSearchParams ? p : new URLSearchParams(p);
  const r = new URLSearchParams();
  for (const k of [...CLAVES_LISTA_INVENTARIO, "pagina"]) {
    const v = q.get(k);
    if (v) r.set(k, v);
  }
  return r.toString();
}
