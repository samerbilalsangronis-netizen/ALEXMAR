import { NextRequest, NextResponse } from "next/server";
import { conexion } from "@/lib/supabase";
/** Abono original de una fila verde de la hoja (SQL 028), para corregirlo con el lápiz. */
export async function GET(req: NextRequest) {
  const db = await conexion(),
    {
      data: { user },
    } = await db.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  const { data: perfil, error: fallo } = await db.rpc("mi_perfil");
  if (fallo || perfil?.rol !== "administrador")
    return NextResponse.json({ error: "Acceso denegado." }, { status: 403 });
  const p = req.nextUrl.searchParams,
    cliente = p.get("cliente") || "",
    fila = p.get("fila") || "";
  if (!/^[a-f0-9-]{36}$/i.test(cliente) || !/^[a-f0-9-]{36}$/i.test(fila))
    return NextResponse.json({ error: "Abono inválido." }, { status: 400 });
  const { data, error } = await db.rpc("abono_de_fila", {
    p_cliente: cliente,
    p_movimiento: fila,
  });
  if (error)
    return NextResponse.json(
      {
        error: ["PGRST202", "42883"].includes(error.code)
          ? "Para editar abonos desde la hoja, aplica una vez el SQL 028."
          : error.message,
      },
      { status: 400 },
    );
  if (!data)
    return NextResponse.json(
      { error: "Este abono no se puede corregir desde aquí." },
      { status: 404 },
    );
  return NextResponse.json(data, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
