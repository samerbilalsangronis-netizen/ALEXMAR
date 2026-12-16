import { mismoOrigen } from "@/lib/origen";
import { NextRequest, NextResponse } from "next/server";
import { conexion } from "@/lib/supabase";
import { cookies } from "next/headers";
import { COOKIE_TIENDA, tiendaDeCookie } from "@/lib/tiendas";
import { LUGARES, textoClima, textoHora } from "@/lib/clima";
import {
  busquedasRespaldo,
  interpretarSinIA,
  limpiarHistorial,
  peticionClaudeNegocio,
  peticionGeminiNegocio,
  resumenSinIA,
  textoDeRespuesta,
  type Contexto,
  MODELO_GEMINI,
  MODELOS_GEMINI_RESPALDO,
  ordenDeGemini,
  ordenDeRespuesta,
  peticionClaude,
  peticionGemini,
  type Orden,
} from "@/lib/asistente";

/** Pide a Google Gemini que entienda la frase. Devuelve null si falla. */
type Intento = { orden: Orden | null; motivo: string };

/** Motivo corto y sin datos sensibles cuando la IA no responde bien. */
async function motivoFallo(nombre: string, r: Response) {
  let detalle = "";
  try {
    const d = await r.json();
    detalle = String(d?.error?.message || d?.error?.status || "").slice(0, 160);
  } catch {
    /* sin cuerpo legible */
  }
  const motivo = `${nombre} respondió ${r.status}${detalle ? ": " + detalle : ""}`;
  console.error("[asistente]", motivo);
  return motivo;
}

/** Llama a Gemini con el cuerpo dado; si un modelo está retirado o saturado, prueba otro. */
async function pedirGemini(
  cuerpo: unknown,
  clave: string,
): Promise<{ json: unknown; motivo: string }> {
  const modelos = [
    ...new Set([
      process.env.GEMINI_MODEL || MODELO_GEMINI,
      MODELO_GEMINI,
      ...MODELOS_GEMINI_RESPALDO,
    ]),
  ].map((m) => m.replace(/[^a-z0-9.\-]/gi, ""));
  let motivo = "";
  for (const modelo of modelos) {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": clave,
          },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(12000),
          cache: "no-store",
        },
      );
      if (r.ok) return { json: await r.json(), motivo: "" };
      motivo = await motivoFallo(`Gemini (${modelo})`, r);
      // Modelo retirado (404), saturado (503/500) o sin cupo (429): se prueba otro.
      if (![404, 429, 500, 503].includes(r.status)) break;
    } catch (e) {
      motivo =
        "Gemini no respondió: " + (e instanceof Error ? e.name : "error");
      console.error("[asistente]", motivo);
      break;
    }
  }
  return { json: null, motivo };
}

async function interpretarConGemini(
  frase: string,
  ctx: Contexto,
  clave: string,
): Promise<Intento> {
  const { json, motivo } = await pedirGemini(peticionGemini(frase, ctx), clave);
  return { orden: json ? ordenDeGemini(json) : null, motivo };
}

async function pedirClaude(cuerpo: unknown, clave: string) {
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": clave,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!r.ok) return { json: null, motivo: await motivoFallo("Claude", r) };
    return { json: (await r.json()) as unknown, motivo: "" };
  } catch (e) {
    return {
      json: null,
      motivo: "Claude no respondió: " + (e instanceof Error ? e.name : "error"),
    };
  }
}

/** Responde una pregunta del negocio con sus datos. "" si no hay IA o falla. */
async function responderNegocio(
  frase: string,
  ctx: Contexto,
  datos: unknown,
): Promise<{ texto: string; motivo: string }> {
  const g = process.env.GEMINI_API_KEY,
    c = process.env.ANTHROPIC_API_KEY;
  const { json, motivo } = g
    ? await pedirGemini(peticionGeminiNegocio(frase, ctx, datos), g)
    : c
      ? await pedirClaude(peticionClaudeNegocio(frase, ctx, datos), c)
      : { json: null, motivo: "" };
  return { texto: json ? textoDeRespuesta(json) : "", motivo };
}

/** Fecha de Caracas como AAAA-MM-DD, desplazada en días. */
function diaCaracas(desplazar = 0) {
  const d = new Date(Date.now() + desplazar * 86400000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
  }).format(d);
}

/** Números del negocio, solo lectura: control de Ventas por periodo y el resumen de Alex. */
async function datosNegocio(db: Awaited<ReturnType<typeof conexion>>) {
  const hoy = diaCaracas(),
    mes = hoy.slice(0, 8) + "01",
    [a, m] = hoy.split("-").map(Number),
    mesAnterior = `${m === 1 ? a - 1 : a}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-01`,
    finAnterior = new Intl.DateTimeFormat("en-CA", {
      timeZone: "UTC",
    }).format(new Date(Date.UTC(a, m - 1, 0)));
  const periodo = async (desde: string, hasta: string) => {
    const { data, error } = await db.rpc("control_ventas", {
      p: { desde, hasta, tienda: "" },
    });
    if (error) return null;
    return { desde, hasta, resumen: data?.resumen, por_tienda: data?.por_tienda };
  };
  const [dHoy, semana, esteMes, anterior, resumen] = await Promise.all([
    periodo(hoy, hoy),
    periodo(diaCaracas(-6), hoy),
    periodo(mes, hoy),
    periodo(mesAnterior, finAnterior),
    db.rpc("asistente_resumen").then(({ data, error }) => (error ? null : data)),
  ]);
  return {
    hoy: dHoy,
    ultimos_7_dias: semana,
    este_mes: esteMes,
    mes_anterior: anterior,
    ...(resumen ? { resumen } : {}),
  };
}

/** Hay IA si existe una clave: primero Google Gemini, luego Claude. */
const hayClaveIA = () =>
  Boolean(process.env.GEMINI_API_KEY || process.env.ANTHROPIC_API_KEY);

/** Pide a la IA configurada que entienda la frase. Devuelve null si no hay clave o si falla. */
async function interpretarConIA(
  frase: string,
  ctx: Contexto,
): Promise<Intento> {
  if (process.env.GEMINI_API_KEY)
    return interpretarConGemini(frase, ctx, process.env.GEMINI_API_KEY);
  const clave = process.env.ANTHROPIC_API_KEY;
  if (!clave) return { orden: null, motivo: "" };
  const { json, motivo } = await pedirClaude(peticionClaude(frase, ctx), clave);
  return { orden: json ? ordenDeRespuesta(json) : null, motivo };
}

/** Clima de la tienda donde se trabaja (MET Norway, sin clave). */
async function clima(): Promise<string> {
  const tienda = tiendaDeCookie((await cookies()).get(COOKIE_TIENDA)?.value);
  const l = LUGARES[tienda ?? "tovar"];
  try {
    const r = await fetch(
      `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${l.lat}&lon=${l.lon}&altitude=${l.altitud}`,
      {
        headers: { "User-Agent": "ALEXMAR-asistente/1.0" },
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 900 },
      },
    );
    if (!r.ok) throw new Error(String(r.status));
    return textoClima(await r.json(), l.nombre);
  } catch (e) {
    console.error("[asistente] clima:", e instanceof Error ? e.message : e);
    return `No pude consultar el clima de ${l.nombre} en este momento.`;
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
    if (new TextEncoder().encode(texto).length > 24000)
      throw new Error("La frase es demasiado larga.");
    const cuerpo = JSON.parse(texto);
    const frase = String(cuerpo?.frase || "")
      .trim()
      .slice(0, 500);
    const historial = limpiarHistorial(cuerpo?.historial);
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
    // Lo que Alex recuerda (si el SQL 032 aún no está, sigue sin memoria).
    const { data: recuerdos } = await db.rpc("asistente_memoria");
    const ctx: Contexto = {
      historial,
      memoria: Array.isArray(recuerdos)
        ? recuerdos.map((x: { texto?: unknown }) => String(x?.texto ?? ""))
        : [],
    };
    const intento = await interpretarConIA(frase, ctx);
    const conIA = intento.orden;
    // Si la IA no entendió pero las reglas sencillas sí, se usan las reglas.
    const sencilla = interpretarSinIA(frase);
    const orden =
      conIA &&
      (conIA.accion !== "desconocido" || sencilla.accion === "desconocido")
        ? conIA
        : sencilla;
    const modo = conIA ? "ia" : hayClaveIA() ? "respaldo" : "prueba";
    // Solo lectura: las mismas búsquedas que usa la pantalla de Ventas.
    const buscar = async (fn: string, q: string) => {
      if (!q) return [] as Record<string, unknown>[];
      const { data, error } = await db.rpc(fn, {
        p: { q: q.slice(0, 200), pagina: 1, estado: "activos" },
      });
      if (error) throw new Error(error.message);
      return (data?.filas || []) as Record<string, unknown>[];
    };
    // Si el dictado cambió una palabra, se busca de nuevo sin esa palabra.
    const conRespaldo = async (fn: string, q: string, clave: string) => {
      const exactas = await buscar(fn, q);
      if (exactas.length) return { filas: exactas, aproximado: false };
      const vistos = new Set<unknown>(),
        filas: Record<string, unknown>[] = [];
      for (const lote of await Promise.all(
        busquedasRespaldo(q).map((x) => buscar(fn, x)),
      ))
        for (const f of lote)
          if (!vistos.has(f[clave])) {
            vistos.add(f[clave]);
            filas.push(f);
          }
      return { filas, aproximado: filas.length > 0 };
    };
    const ninguno = {
      filas: [] as Record<string, unknown>[],
      aproximado: false,
    };
    const [prod, cli] = await Promise.all([
      ["precio", "cargar", "inventario", "venta"].includes(orden.accion)
        ? conRespaldo("buscar_productos", orden.producto, "variante_id")
        : ninguno,
      ["cargar", "cuenta", "abono"].includes(orden.accion)
        ? conRespaldo("buscar_clientes", orden.cliente, "id")
        : ninguno,
    ]);
    const productos = prod.filas
      .slice(0, orden.accion === "inventario" ? 30 : 6)
      .map((a) => ({
        variante_id: a.variante_id,
        nombre: a.nombre,
        precio: a.precio,
        disponible: a.disponible,
      }));
    const conSaldo = orden.accion === "cuenta" || orden.accion === "abono";
    const elegidos = cli.filas.slice(0, conSaldo ? 3 : 6);
    // Para "cuenta" y "abono" se lee el saldo de los clientes encontrados (sin modificar nada).
    const saldos = conSaldo
      ? await Promise.all(
          elegidos.map(async (c) => {
            const { data, error } = await db.rpc("estado_cliente", {
              p_id: c.id,
            });
            if (error) throw new Error(error.message);
            return data?.final == null ? null : String(data.final);
          }),
        )
      : [];
    const clientes = elegidos.map((c, i) => ({
      id: c.id,
      nombre: c.nombre,
      documento: c.documento,
      ...(conSaldo ? { saldo: saldos[i] } : {}),
    }));
    let motivo = intento.motivo;
    let negocio = "";
    if (orden.accion === "negocio") {
      const datos = await datosNegocio(db);
      const r = conIA
        ? await responderNegocio(frase, ctx, datos)
        : { texto: "", motivo: "" };
      negocio = r.texto || resumenSinIA(datos);
      motivo ||= r.motivo;
    }
    const respuesta =
      orden.accion === "negocio"
        ? negocio
        : orden.accion === "hora"
        ? textoHora()
        : orden.accion === "clima"
          ? await clima()
          : orden.accion === "general"
            ? orden.respuesta || "No tengo una respuesta para eso."
            : "";
    return NextResponse.json(
      {
        orden,
        modo,
        productos,
        clientes,
        aproximado: prod.aproximado || cli.aproximado,
        motivo,
        respuesta,
        // Cargar, abonar, vender y gastos: misma regla que el resto del sistema.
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
