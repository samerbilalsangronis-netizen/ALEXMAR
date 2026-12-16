import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { CABECERA_PERFIL, leerPerfilVerificado } from "@/lib/perfil-verificado";
import { tipoAcceso } from "@/lib/accesos";
import { redirect } from "next/navigation";
import { cache } from "react";
import { COOKIE_TIENDA, tiendaDeCookie } from "@/lib/tiendas";
export function configurado() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  );
}
export async function conexion() {
  if (!configurado())
    throw new Error(
      "Falta conectar el Supabase nuevo. Revisa las variables de entorno.",
    );
  const almacen = await cookies();
  const tienda = tiendaDeCookie(almacen.get(COOKIE_TIENDA)?.value);
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      // La base de datos registra cada venta, cobro y existencia en esta tienda.
      global: { headers: { "x-tienda": tienda ?? "tovar" } },
      cookies: {
        getAll: () => almacen.getAll(),
        setAll: (entradas) => {
          try {
            entradas.forEach(({ name, value, options }) =>
              almacen.set(name, value, options),
            );
          } catch {
            /* El proxy actualiza cookies desde componentes de servidor. */
          }
        },
      },
    },
  );
}
/**
 * Una sola verificación de usuario por carga de página: el diseño, la página y cada
 * consulta() comparten el resultado en vez de repetir getUser, mi_perfil y
 * registrar_ingreso (antes 4 veces por cada letra escrita en un buscador).
 */
export const sesion = cache(async function sesion() {
  const db = await conexion();
  // El proxy ya verificó la sesión y el perfil de esta misma petición.
  let perfil = leerPerfilVerificado((await headers()).get(CABECERA_PERFIL));
  if (!perfil) {
    const { data, error } = await db.auth.getClaims();
    if (error || !data?.claims?.sub) redirect("/");
    const { data: consultado, error: fallo } = await db.rpc("mi_perfil");
    if (fallo)
      throw new Error(
        "No se pudo verificar el acceso. Aplica la migración del proyecto nuevo.",
      );
    perfil = consultado;
  }
  if (!perfil) redirect("/?error=sin-perfil");
  if (perfil.bloqueado) redirect("/bloqueado");
  if (perfil.version_accesos === 13) {
    const { data: entrada, error: falloEntrada } = await db.rpc(
      "registrar_ingreso",
      { p_portal: tipoAcceso(perfil.rol) },
    );
    if (falloEntrada)
      throw new Error("No se pudo registrar el ingreso. Intenta nuevamente.");
    if (!entrada?.permitido)
      redirect(
        entrada?.motivo === "bloqueado" ? "/bloqueado" : "/?error=sin-perfil",
      );
  }
  return { db, perfil, user: { id: perfil.id } };
});

export async function consultar<T>(
  nombre: string,
  parametros: Record<string, unknown> = {},
): Promise<T> {
  const { db } = await sesion();
  const { data, error } = await db.rpc(nombre, parametros);
  if (error) throw new Error(error.message);
  return data as T;
}
