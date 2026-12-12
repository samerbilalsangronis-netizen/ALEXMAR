import { mismoOrigen } from "@/lib/origen";
import { NextRequest, NextResponse } from "next/server";
import { conexion } from "@/lib/supabase";
import {
  interpretarSinIA,
  ordenDeRespuesta,
  peticionClaude,
  type Orden,
} from "@/lib/asistente";

/** Pide a Claude que entienda la frase. Devuelve null si no hay clave o si falla. */
async function interpretarConIA(frase: string): Promise<Orden | null> {
  const clave = process.env.ANTHROPIC_API_KEY;
  if (!clave) return null;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": clave,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(peticionClaude(frase)),
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });
    if (!r.ok) return null;
    return ordenDeRespuesta(await r.json());
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!mismoOrigen(req))
      return NextResponse.json(
        { error: "Origen no autorizado." },
        { status: 403 },
      );
    const texto = await req.text();
    if (new TextEncoder().encode(texto).length > 4000)
      throw new Error("La frase es demasiado larga.");
    const frase = String(JSON.parse(texto)?.frase || "")
      .trim()
      .slice(0, 500);
    if (frase.length < 2) throw new Error("No se escuchó ninguna orden.");
    const db = await conexion();
    const [
      {
        data: { user },
      },
      { data: perfil, error: fallo },
    ] = await Promise.all([db.auth.getUser(), db.rpc("mi_perfil")]);
    if (!user)
      return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
    if (fallo || !["administrador", "ventas"].includes(perfil?.rol))
      return NextResponse.json(
        { error: "No tienes permiso para usar el asistente." },
        { status: 403 },
      );
    const conIA = await interpretarConIA(frase);
    const orden = conIA ?? interpretarSinIA(frase);
    const modo = conIA
      ? "ia"
      : process.env.ANTHROPIC_API_KEY
        ? "respaldo"
        : "prueba";
    const buscar = (fn: string, q: string) =>
      q
        ? db.rpc(fn, {
            p: { q: q.slice(0, 200), pagina: 1, estado: "activos" },
          })
        : Promise.resolve({ data: { filas: [] }, error: null });
    const [prod, cli] = await Promise.all([
      orden.accion === "desconocido"
        ? buscar("buscar_productos", "")
        : buscar("buscar_productos", orden.producto),
      orden.accion === "cargar"
        ? buscar("buscar_clientes", orden.cliente)
        : buscar("buscar_clientes", ""),
    ]);
    if (prod.error) throw new Error(prod.error.message);
    if (cli.error) throw new Error(cli.error.message);
    const productos = (prod.data?.filas || [])
      .slice(0, 6)
      .map((a: Record<string, unknown>) => ({
        variante_id: a.variante_id,
        nombre: a.nombre,
        precio: a.precio,
        disponible: a.disponible,
      }));
    const clientes = (cli.data?.filas || [])
      .slice(0, 6)
      .map((c: Record<string, unknown>) => ({
        id: c.id,
        nombre: c.nombre,
        documento: c.documento,
      }));
    return NextResponse.json(
      {
        orden,
        modo,
        productos,
        clientes,
        // Cargar a crédito usa la misma regla que la hoja del cliente.
        puede_cargar: perfil?.rol === "administrador",
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "No se pudo entender." },
      { status: 400 },
    );
  }
}
