import { NextRequest, NextResponse } from "next/server";
import { conexion } from "@/lib/supabase";
import { pagina } from "@/lib/formatos";
import { CLAVES_LISTA_INVENTARIO } from "@/lib/lista-inventario";
/** Solo la lista de productos del inventario, para el buscador (sin recargar la pantalla). */
export async function GET(req: NextRequest) {
  try {
    const db = await conexion();
    const entrada = req.nextUrl.searchParams;
    const p: Record<string, string | number> = {};
    for (const k of CLAVES_LISTA_INVENTARIO) {
      const v = entrada.get(k);
      if (v) p[k] = v.slice(0, 200);
    }
    p.pagina = pagina(entrada.get("pagina"));
    // Usuario, permiso y búsqueda a la vez; nada se devuelve si falla la verificación.
    const [
      {
        data: { user },
      },
      { data: perfil, error: fallo },
      { data, error },
    ] = await Promise.all([
      db.auth.getUser(),
      db.rpc("mi_perfil"),
      db.rpc("buscar_productos", { p }),
    ]);
    if (!user)
      return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
    if (fallo || perfil?.rol !== "administrador" || perfil?.bloqueado)
      return NextResponse.json(
        { error: "No tienes permiso para ver el inventario." },
        { status: 403 },
      );
    if (error) throw new Error(error.message);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "No se pudo buscar." },
      { status: 400 },
    );
  }
}
