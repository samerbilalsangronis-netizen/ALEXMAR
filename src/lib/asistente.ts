/**
 * Asistente por voz "Alex": convierte una frase hablada en una orden simple.
 * Nada de aquí guarda datos: la orden solo propone, y la persona confirma en pantalla.
 */
export type Orden = {
  accion: "precio" | "cargar" | "desconocido";
  /** Producto tal como se dijo, sin palabras de relleno. */
  producto: string;
  cantidad: string;
  /** Titular de la cuenta (nombre del cliente). */
  cliente: string;
  /** Detalle para la hoja del cliente, p. ej. "Lo llevó su hija". */
  nota: string;
};

export const ORDEN_VACIA: Orden = {
  accion: "desconocido",
  producto: "",
  cantidad: "1",
  cliente: "",
  nota: "",
};

/** Minúsculas, sin acentos ni signos, espacios simples. */
export function normalizar(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[¿?¡!.,;:"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// "Alex" y las formas en que el dictado suele escribirlo.
const PALABRA =
  /(?:^|\s)(?:ok|okay|oye|hola|hey)?\s*(?:alex|alexmar|alexs|alek|aleks|alix)(?=\s|$)/;

/**
 * Si la frase contiene la palabra de activación, devuelve lo que se dijo después
 * ("" si solo dijo "Alex"); si no la contiene, null.
 */
export function textoTrasPalabra(frase: string): string | null {
  const n = normalizar(frase);
  const m = PALABRA.exec(n);
  if (!m) return null;
  return n.slice(m.index + m[0].length).trim();
}

const NUMEROS: Record<string, string> = {
  un: "1",
  uno: "1",
  una: "1",
  dos: "2",
  tres: "3",
  cuatro: "4",
  cinco: "5",
  seis: "6",
  siete: "7",
  ocho: "8",
  nueve: "9",
  diez: "10",
  par: "2",
};

const RELLENO = new Set([
  "el",
  "la",
  "los",
  "las",
  "de",
  "del",
  "un",
  "una",
  "unos",
  "unas",
  "por",
  "favor",
  "me",
  "que",
  "para",
]);

/** Quita artículos y preposiciones sueltas para que la búsqueda aproximada funcione mejor. */
export function limpiarProducto(s: string) {
  return normalizar(s)
    .split(" ")
    .filter((p) => p && !RELLENO.has(p))
    .join(" ")
    .slice(0, 120);
}

function cantidadInicial(s: string): { cantidad: string; resto: string } {
  const m = /^(\d{1,4}(?:[.,]\d{1,2})?|un par de|[a-z]+)\s+(.*)$/.exec(s);
  if (m) {
    if (/^\d/.test(m[1]))
      return { cantidad: m[1].replace(",", "."), resto: m[2] };
    if (m[1] === "un par de") return { cantidad: "2", resto: m[2] };
    if (NUMEROS[m[1]] && m[1] !== "par")
      return { cantidad: NUMEROS[m[1]], resto: m[2] };
  }
  return { cantidad: "1", resto: s };
}

const FAMILIAR =
  /\b(?:la |el )?(hija|hijo|esposa|esposo|mujer|hermana|hermano|mama|papa|sobrina|sobrino|nieta|nieto|cunada|cunado)\b/;

/** "Lo llevó su hija" si la frase menciona a un familiar del titular. */
function notaFamiliar(n: string) {
  const m = FAMILIAR.exec(n);
  return m ? `Lo llevó su ${m[1]}` : "";
}

/**
 * Interpretación sencilla sin inteligencia artificial (modo de prueba o si la IA falla).
 * Entiende: "precio de X", "cuánto cuesta X", "busca X" y
 * "carga [cantidad] X a [la cuenta de] CLIENTE" / "agrega a CLIENTE [cantidad] X".
 */
export function interpretarSinIA(frase: string): Orden {
  let n = normalizar(frase);
  const tras = textoTrasPalabra(n);
  if (tras !== null) n = tras;
  n = n.replace(/^(por favor|quiero que|necesito que)\s+/, "");
  const nota = notaFamiliar(n);
  const carga =
    /^(?:carga|cargale|cargar|cargues|cargarle|agrega|agregale|agregar|agregues|agregarle|anota|anotale|anotar|anotes|ponle|pon|pongas|fia|fiale|suma|sumale)\b\s*(.*)$/.exec(
      n,
    );
  if (carga) {
    let cuerpo = carga[1].replace(FAMILIAR, " ").replace(/\s+/g, " ").trim();
    let cliente = "",
      producto = "";
    // "a [la cuenta de] [del cliente] CLIENTE <cantidad> PRODUCTO"
    const alInicio =
      /^(?:a |al )(?:la cuenta de |cuenta de )?(?:del? )?(?:cliente |senor |senora |sr |sra )?(.+?)\s+((?:\d{1,4}|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s.+)$/.exec(
        cuerpo,
      );
    // "<cantidad> PRODUCTO a [la cuenta de] CLIENTE"
    const alFinal =
      /^(.+?)\s+(?:a|al) (?:la cuenta de |cuenta de )?(?:del? )?(?:cliente |senor |senora |sr |sra )?(.+)$/.exec(
        cuerpo,
      );
    if (alInicio) {
      cliente = alInicio[1];
      cuerpo = alInicio[2];
      producto = cuerpo;
    } else if (alFinal) {
      producto = alFinal[1];
      cliente = alFinal[2];
    } else producto = cuerpo;
    const { cantidad, resto } = cantidadInicial(producto.trim());
    return {
      accion: "cargar",
      producto: limpiarProducto(resto),
      cantidad,
      cliente: cliente
        .replace(/^(?:del?|la|el)\s+/, "")
        .trim()
        .slice(0, 120),
      nota,
    };
  }
  const precio =
    /^(?:busca(?:me|r)?|buscame|dime|consulta|revisa|cual es|que)?\s*(?:el )?(?:precio|cuanto (?:cuesta|cuestan|vale|valen|sale|salen)|valor)\s*(?:de |del |de la |de los |de las )?(.*)$/.exec(
      n,
    ) || /^(?:busca(?:me|r)?|buscame|consulta|revisa)\s+(.*)$/.exec(n);
  if (precio && precio[1].trim()) {
    const { resto } = cantidadInicial(precio[1].trim());
    return {
      ...ORDEN_VACIA,
      accion: "precio",
      producto: limpiarProducto(resto),
    };
  }
  return { ...ORDEN_VACIA };
}

const texto = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Valida la orden que devuelve la IA; cualquier cosa rara se vuelve "desconocido". */
export function limpiarOrden(x: unknown): Orden {
  if (!x || typeof x !== "object") return { ...ORDEN_VACIA };
  const o = x as Record<string, unknown>;
  const accion =
    o.accion === "precio" || o.accion === "cargar" ? o.accion : "desconocido";
  const c = String(o.cantidad ?? "1")
    .replace(",", ".")
    .trim();
  const cantidad =
    /^[0-9]{1,6}(\.[0-9]{1,4})?$/.test(c) && Number(c) > 0 ? c : "1";
  return {
    accion,
    producto: texto(o.producto, 120),
    cantidad,
    cliente: accion === "cargar" ? texto(o.cliente, 120) : "",
    nota: accion === "cargar" ? texto(o.nota, 120) : "",
  };
}

export const MODELO_ASISTENTE = "claude-haiku-5-5";

const INSTRUCCIONES = `Eres "Alex", el asistente de voz de ALEXMAR, una tienda de repuestos y accesorios de carros en Venezuela.
Recibes una frase dictada por voz (puede tener errores de dictado) y la conviertes en UNA orden con la herramienta "orden".
- "precio": la persona pregunta cuánto cuesta o pide buscar un producto.
- "cargar": la persona quiere anotar/cargar/agregar un producto a la cuenta a crédito de un cliente.
- "desconocido": cualquier otra cosa.
Reglas:
- producto: solo el nombre del producto con marca o vehículo, sin artículos ni relleno (ej. "tapa gasolina triton"). Corrige errores obvios del dictado en nombres de vehículos y marcas.
- cliente: el TITULAR de la cuenta. Si dicen "la hija del cliente Armando Rujano", el cliente es "Armando Rujano" y la nota es "Lo llevó su hija".
- nota: quién se lo llevó u otro detalle corto para la hoja del cliente; vacío si no hay.
- cantidad: número; 1 si no se dice.
Nunca inventes precios ni nombres.`;

export const HERRAMIENTA_ORDEN = {
  name: "orden",
  description: "La orden que se entendió de la frase dictada.",
  input_schema: {
    type: "object",
    properties: {
      accion: { type: "string", enum: ["precio", "cargar", "desconocido"] },
      producto: { type: "string" },
      cantidad: { type: "string" },
      cliente: { type: "string" },
      nota: { type: "string" },
    },
    required: ["accion", "producto", "cantidad", "cliente", "nota"],
  },
} as const;

/** Cuerpo de la petición a la API de Claude (Messages). */
export function peticionClaude(frase: string) {
  return {
    model: MODELO_ASISTENTE,
    max_tokens: 300,
    system: INSTRUCCIONES,
    tools: [HERRAMIENTA_ORDEN],
    tool_choice: { type: "tool", name: "orden" },
    messages: [{ role: "user", content: frase.slice(0, 500) }],
  };
}

/** Extrae la orden de la respuesta de la API de Claude. */
export function ordenDeRespuesta(r: unknown): Orden {
  const contenido = (r as { content?: unknown[] })?.content;
  if (!Array.isArray(contenido)) return { ...ORDEN_VACIA };
  const uso = contenido.find(
    (b) =>
      (b as { type?: string }).type === "tool_use" &&
      (b as { name?: string }).name === "orden",
  ) as { input?: unknown } | undefined;
  return limpiarOrden(uso?.input);
}

/** "sí, confirma" / "cancela" dichos con la tarjeta abierta. */
export function respuestaVoz(frase: string): "confirmar" | "cancelar" | null {
  const n = normalizar(frase);
  if (
    /^(si |dale |ok )?(confirma|confirmar|confirmo|confirmalo|guardalo|guarda)\b/.test(
      n,
    )
  )
    return "confirmar";
  if (/^(no |no,? )?(cancela|cancelar|cancelalo|olvidalo|borra eso)\b/.test(n))
    return "cancelar";
  return null;
}

/** Frase para decir en voz alta un precio en USD. */
export function frasePrecio(nombre: string, precio: string | null) {
  if (precio === null || precio === "")
    return `${nombre} no tiene precio cargado.`;
  const [ent, dec = ""] = String(precio).split(".");
  const cent = (dec + "00").slice(0, 2);
  return cent === "00"
    ? `${nombre} cuesta ${Number(ent)} dólares.`
    : `${nombre} cuesta ${Number(ent)} dólares con ${Number(cent)}.`;
}
