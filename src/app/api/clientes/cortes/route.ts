import { mismoOrigen } from "@/lib/origen";
import { NextRequest, NextResponse } from "next/server";
import { conexion } from "@/lib/supabase";

const UUID = /^[a-f0-9-]{36}$/i;

/** Limpiar la cuenta del cliente (SQL 025) o mover un bloque del historial a la papelera. */
export async function POST(req: NextRequest) {
  try {
    if (!mismoOrigen(req))
      return NextResponse.json(
        { error: "Origen no autorizado." },
        { status: 403 },
      );
    const db = await conexion();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (!user)
      return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
    const { data: perfil, error: fallo } = await db.rpc("mi_perfil");
    if (fallo || perfil?.rol !== "administrador")
      return NextResponse.json(
        { error: "No tienes permiso para limpiar cuentas." },
        { status: 403 },
      );
    const texto = await req.text();
    if (new TextEncoder().encode(texto).length > 2000)
      throw new Error("La solicitud supera el tamaño permitido.");
    const p = JSON.parse(texto);
    let resultado;
    if (p.accion === "limpiar") {
      if (!UUID.test(p.id || "") || !UUID.test(p.cliente_id || ""))
        throw new Error("Identifica el cliente.");
      resultado = await db.rpc("limpiar_cuenta_cliente", {
        p: { id: p.id, cliente_id: p.cliente_id, confirmado: true },
      });
    } else if (p.accion === "papelera" || p.accion === "restaurar") {
      if (!UUID.test(p.id || "")) throw new Error("Identifica el historial.");
      resultado = await db.rpc("papelera_corte_cliente", {
        p_id: p.id,
        p_papelera: p.accion === "papelera",
      });
    } else throw new Error("Acción no válida.");
    if (resultado.error) {
      if (resultado.error.code === "PGRST202")
        throw new Error(
          "Falta activar la limpieza de cuentas (SQL 025) en Supabase.",
        );
      throw new Error(resultado.error.message);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "No se pudo completar." },
      { status: 400 },
    );
  }
}
