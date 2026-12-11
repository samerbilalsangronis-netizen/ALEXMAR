export const TIENDAS = [
  { id: "tovar", nombre: "Tovar" },
  { id: "pueblo_llano", nombre: "Pueblo Llano" },
] as const;
export type Tienda = (typeof TIENDAS)[number]["id"];
export const COOKIE_TIENDA = "alexmar_tienda";
export function tiendaDeCookie(v: string | undefined | null): Tienda | null {
  return TIENDAS.some((t) => t.id === v) ? (v as Tienda) : null;
}
export function nombreTienda(v: string | null | undefined) {
  return TIENDAS.find((t) => t.id === v)?.nombre ?? "Tovar";
}
