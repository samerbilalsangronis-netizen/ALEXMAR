import Link from "next/link";
import { ActivarFacturacion } from "@/components/activar-facturacion";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { sesion } from "@/lib/supabase";
import { Cabecera } from "@/components/comunes";
import { EditorVentaRapida } from "@/components/editor-venta-rapida";
import { ActivarRapida } from "@/components/activar-rapida";
import { cookies } from "next/headers";
import { COOKIE_TIENDA, nombreTienda, tiendaDeCookie } from "@/lib/tiendas";
export default async function Nueva({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const { db, perfil } = await sesion();
  if (!["administrador", "ventas"].includes(perfil.rol)) notFound();
  const { data: config, error: pendiente } = await db.rpc(
    "configuracion_facturacion",
  );
  if (pendiente && !["PGRST202", "42883"].includes(pendiente.code))
    throw new Error(pendiente.message);
  if (!config || config.version !== 11) return <ActivarFacturacion />;
  const p = await searchParams;
  const tienda = tiendaDeCookie((await cookies()).get(COOKIE_TIENDA)?.value);
  if (!config.version_rapida) return <ActivarRapida />;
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
