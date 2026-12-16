import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CABECERA_PERFIL } from "@/lib/perfil-verificado";
export async function proxy(request: NextRequest) {
  // Nadie de afuera puede traer esta cabecera: solo el proxy la pone, ya verificada.
  request.headers.delete(CABECERA_PERFIL);
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;
  const recurso = request.nextUrl.pathname;
  if (
    recurso.startsWith("/compartir/pdf/") ||
    recurso === "/manifest.webmanifest" ||
    recurso.startsWith("/icons/") ||
    recurso === "/logo-alexmar-sin-telefono.png" ||
    recurso.startsWith("/vehiculos/")
  )
    return response;
  const db = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        items.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        items.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  // getClaims comprueba la firma de la sesión aquí mismo, sin otra consulta a
  // Supabase (la anterior getUser añadía un viaje en cada cambio de sección).
  // Si la sesión venció, la renueva igual que antes.
  const { data: datosSesion } = await db.auth.getClaims();
  const user = datosSesion?.claims?.sub ? { id: datosSesion.claims.sub } : null;
  const ruta = request.nextUrl.pathname;
  const publica =
    ruta === "/" ||
    ruta === "/bloqueado" ||
    ruta === "/manifest.webmanifest" ||
    ruta.startsWith("/icons/") ||
    ruta === "/logo-alexmar-sin-telefono.png" ||
    ruta.startsWith("/vehiculos/");
  function terminar(r: NextResponse) {
    for (const c of response.cookies.getAll()) r.cookies.set(c);
    r.headers.set("Cache-Control", "private, no-store");
    return r;
  }
  if (!user && !publica && !ruta.startsWith("/api/"))
    return terminar(NextResponse.redirect(new URL("/", request.url)));
  let perfilVerificado: unknown = null;
  if (user && !publica && ruta !== "/api/acceso/estado") {
    const { data: perfil, error } = await db.rpc("mi_perfil");
    if (error)
      return terminar(
        NextResponse.json(
          { error: "No se pudo verificar el permiso." },
          { status: 503 },
        ),
      );
    const api = ruta.startsWith("/api/");
    if (!perfil) {
      if (api)
        return terminar(
          NextResponse.json({ error: "Perfil inactivo." }, { status: 403 }),
        );
      return terminar(
        NextResponse.redirect(new URL("/?error=sin-perfil", request.url)),
      );
    }
    if (ruta !== "/api/acceso/estado") {
      if (perfil.bloqueado) {
        if (api)
          return terminar(
            NextResponse.json(
              { error: "Acceso general bloqueado." },
              { status: 403 },
            ),
          );
        return terminar(
          NextResponse.redirect(new URL("/bloqueado", request.url)),
        );
      }
      if (perfil.rol !== "administrador" && ruta !== "/consulta") {
        if (api)
          return terminar(
            NextResponse.json(
              { error: "Solo puedes consultar precios." },
              { status: 403 },
            ),
          );
        return terminar(
          NextResponse.redirect(new URL("/consulta", request.url)),
        );
      }
    }
    perfilVerificado = perfil;
  }
  if (user && perfilVerificado) {
    // El diseño y las páginas usan este perfil en vez de volver a pedirlo.
    request.headers.set(
      CABECERA_PERFIL,
      encodeURIComponent(JSON.stringify(perfilVerificado)),
    );
    const anterior = response;
    response = NextResponse.next({ request });
    for (const c of anterior.cookies.getAll()) response.cookies.set(c);
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
