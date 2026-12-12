import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { sesion } from "@/lib/supabase";
import { Cabecera } from "@/components/comunes";
import { EditorVentaRapida } from "@/components/editor-venta-rapida";
import { cookies } from "next/headers";
import { COOKIE_TIENDA, nombreTienda, tiendaDeCookie } from "@/lib/tiendas";
export default async function Nueva({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const { db, perfil } = await sesion();
  if (!["administrador", "ventas"].includes(perfil.rol)) notFound();
  const p = await searchParams;
  const tienda = tiendaDeCookie((await cookies()).get(COOKIE_TIENDA)?.value);
  const productos = await db.rpc("buscar_productos", {
    p: { pagina: 1, estado: "activos" },
  });
  if (productos.error) throw new Error(productos.error.message);
  const seleccion = {
    filas: productos.data.filas.map(
      (r: {
        id: string;
        variante_id: string;
        nombre: string;
        precio: string | null;
        disponible: string;
      }) => ({
        id: r.id,
        variante_id: r.variante_id,
        nombre: r.nombre,
        precio: r.precio,
        disponible: r.disponible,
      }),
    ),
    paginas: productos.data.paginas,
  };
  let productoInicial;
  // Producto que no está en el inventario: se vende con el nombre escrito y queda por revisar.
  const nombreLibre = (p.nombre || "").trim().slice(0, 200);
  if (nombreLibre && !p.producto)
    productoInicial = { id: "", nombre: nombreLibre, precio: null };
  if (p.producto && /^[a-f0-9-]{36}$/i.test(p.producto)) {
    const { data, error } = await db.rpc("ficha_producto", {
      p_id: p.producto,
    });
    if (error) throw new Error(error.message);
    if (data?.activo)
      productoInicial = {
        id: data.id,
        variante_id: data.variante_id,
        nombre: data.nombre,
        precio: data.precio,
        disponible: data.disponible,
      };
  }
  return (
    <>
      <Link href="/facturacion">← Ventas</Link>
      <Cabecera
        titulo="Registrar venta"
        subtitulo={
          "Contado o crédito · se descuenta del inventario de " +
          nombreTienda(tienda)
        }
      />
      <EditorVentaRapida
        clave={randomUUID()}
        productos={seleccion.filas}
        productoInicial={productoInicial}
      />
    </>
  );
}
