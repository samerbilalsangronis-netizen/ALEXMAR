import { mismoOrigen } from "@/lib/origen";
import { NextRequest, NextResponse } from "next/server";
import { conexion } from "@/lib/supabase";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sinCache = { headers: { "Cache-Control": "private, no-store" } };

/** Lo que Alex recuerda. Los permisos los revisa la base de datos. */
export async function GET() {
  const db = await conexion();
  const { data, error } = await db.rpc("asistente_memoria");
  if (error)
    return NextResponse.json(
      {
        error: /asistente_memoria/.test(error.message)
          ? "Falta aplicar el SQL 032 para que Alex recuerde."
          : error.message,
        recuerdos: [],
      },
      { status: 400, ...sinCache },
    );
  return NextResponse.json({ recuerdos: data ?? [] }, sinCache);
}

/**
 * Guardar o borrar un recuerdo, o aprender cómo llamas a un producto.
 * { accion: "recordar", id, texto } · { accion: "olvidar", id } · { accion: "aprender", variante_id, nombre }
 */
export async function POST(req: NextRequest) {
  try {
    if (!mismoOrigen(req))
      return NextResponse.json({ error: "Origen no autorizado." }, { status: 403 });
    const texto = await req.text();
    if (new TextEncoder().encode(texto).length > 2000)
      throw new Error("Demasiado largo.");
    const p = JSON.parse(texto) ?? {};
    const db = await conexion();
    if (p.accion === "recordar") {
      if (!UUID.test(String(p.id))) throw new Error("Identifica el recuerdo.");
      const { error } = await db.rpc("asistente_recordar", {
        p: { id: p.id, texto: String(p.texto ?? "").slice(0, 300) },
      });
      if (error) throw new Error(error.message);
    } else if (p.accion === "olvidar") {
      if (!UUID.test(String(p.id))) throw new Error("Identifica el recuerdo.");
      const { error } = await db.rpc("asistente_olvidar", { p_id: p.id });
      if (error) throw new Error(error.message);
    } else if (p.accion === "aprender") {
      if (!UUID.test(String(p.variante_id))) throw new Error("Elige el producto.");
      const { error } = await db.rpc("asistente_aprender_nombre", {
        p_variante: p.variante_id,
        p_nombre: String(p.nombre ?? "").slice(0, 80),
      });
      if (error) throw new Error(error.message);
    } else throw new Error("Acción no válida.");
    return NextResponse.json({ ok: true }, sinCache);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "No se pudo guardar." },
      { status: 400 },
    );
  }
}
