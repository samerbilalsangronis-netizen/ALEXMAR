import { METODOS_PAGO } from "./pagos";
/**
 * Asistente por voz "Alex": convierte una frase hablada en una orden simple.
 * Nada de aquí guarda datos: la orden solo propone, y la persona confirma en pantalla.
 */
export type Orden = {
  accion:
    | "precio"
    | "cargar"
    | "cuenta"
    | "inventario"
    | "abono"
    | "venta"
    | "gasto"
    | "hora"
    | "clima"
    | "general"
    | "negocio"
    | "recordar"
    | "desconocido";
  /** Producto tal como se dijo, sin palabras de relleno. */
  producto: string;
  cantidad: string;
  /** Titular de la cuenta (nombre del cliente), para "cargar" y "cuenta". */
  cliente: string;
  /** Detalle para la hoja del cliente, p. ej. "Lo llevó su hija". En "recordar", lo que hay que recordar. */
  nota: string;
  /** Monto en USD para abonos y gastos ("" si no se dijo). */
  monto: string;
  /** Método de pago (de METODOS_PAGO) para abonos, ventas y gastos. */
  metodo: string;
  /** Concepto de un gasto, p. ej. "pan". */
  concepto: string;
  /** Respuesta de la IA a una pregunta general (solo "general"). */
  respuesta: string;
};

export const ORDEN_VACIA: Orden = {
  accion: "desconocido",
  producto: "",
  cantidad: "1",
  cliente: "",
  nota: "",
  monto: "",
  metodo: "",
  concepto: "",
  respuesta: "",
};

/** Minúsculas, sin acentos ni signos, espacios simples. */
export function normalizar(s: string) {
  return (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      // Montos: "1.500" es mil quinientos; "35,50" o "35.50" lleva decimales.
      .replace(/(\d)[.,](\d{3})(?!\d)/g, "$1$2")
      .replace(/(\d)[.,](\d{1,2})(?!\d)/g, "$1\u0001$2")
      .replace(/[¿?¡!.,;:"]/g, " ")
      .replace(/\u0001/g, ".")
      .replace(/\s+/g, " ")
      .trim()
  );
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

const NEGOCIO =
  /\b(?:cuanto (?:vendi|vendimos|vendio|se vendio|entro|ha entrado|gaste|gastamos|me deben|nos deben)|quien(?:es)? (?:me|nos) debe|(?:mas|menos) vendid|como (?:va|van|vamos) (?:el negocio|las ventas|la tienda)|resumen del? (?:dia|semana|mes|negocio))/;

/** "Alex, recuerda que…" → el texto a recordar, con sus mayúsculas y acentos. */
export function textoARecordar(frase: string): string {
  const m =
    /(?:^|[\s,])(?:recu[eé]rda|recu[eé]rdame|recordar|[aá]cu[eé]rdate|no olvides|anota en tu memoria|guarda en tu memoria)\s+(?:que\s+|de\s+que\s+|esto:?\s*)?(.{3,})$/i.exec(
      frase
        .normalize("NFC")
        .replace(/\s+/g, " ")
        .trim(),
    );
  if (!m) return "";
  const t = m[1].replace(/^[\s:,]+|[\s.]+$/g, "").slice(0, 300);
  return t.length >= 3 ? t[0].toUpperCase() + t.slice(1) : "";
}

const HORA = /\b(?:que hora|la hora|hora es|que horas)\b/;
const CLIMA =
  /\b(?:clima|temperatura|va a llover|esta lloviendo|lluvia|como esta el tiempo|que tiempo hace|pronostico)\b/;
const ABONO =
  /\b(?:abono|abonos|abona|abonale|abonar|abonarle|abonaron|bono|bonos)\b/;
const GASTO = /\b(?:gasto|gastos|gaste|gastamos|gastaron|egreso)\b/;
const VENTA =
  /^(?:vende|vendi|vendimos|vendio|vender|vendele|registra (?:una )?venta(?: de)?|anota (?:una )?venta(?: de)?|venta de|una venta de)\s+(.+)$/;

const PALABRA_METODO: [RegExp, string][] = [
  [/\b(?:pago movil|pagomovil)\b/, "Pago móvil"],
  [/\b(?:transferencia|transferido)\b/, "Transferencia"],
  [/\b(?:zelle|zel|sel)\b/, "Zelle"],
  [/\bbinance\b/, "Binance"],
  [/\b(?:tarjeta|punto de venta|punto|debito)\b/, "Tarjeta"],
  [/\b(?:efectivo|cash|en dolares efectivo)\b/, "Efectivo"],
];

/** Saca el método de pago de la frase ("por pago móvil", "en efectivo"). */
export function sacarMetodo(n: string): { metodo: string; resto: string } {
  for (const [re, metodo] of PALABRA_METODO) {
    const m = re.exec(n);
    if (m) {
      const resto = (n.slice(0, m.index) + " " + n.slice(m.index + m[0].length))
        .replace(/\b(?:por|en|con|via)\s*$/, "")
        .replace(/\b(?:por|en|con|via)\s+(?=\s|$)/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return { metodo, resto };
    }
  }
  return { metodo: "", resto: n };
}

/** Saca el primer monto ("20", "20,50", "15 dolares", "$20") de la frase. */
export function sacarMonto(n: string): { monto: string; resto: string } {
  const m =
    /(?:\$\s*)?\b(\d{1,9}(?:[.,]\d{1,2})?)\b(?:\s*(?:dolares|dolar|usd|\$|verdes))?/.exec(
      n,
    );
  if (!m) return { monto: "", resto: n };
  return {
    monto: m[1].replace(",", "."),
    resto: (n.slice(0, m.index) + " " + n.slice(m.index + m[0].length))
      .replace(/\s+/g, " ")
      .trim(),
  };
}

const RELLENO_ABONO = new Set([
  "registra",
  "registrale",
  "anota",
  "anotale",
  "agrega",
  "agregale",
  "agregues",
  "pon",
  "ponle",
  "carga",
  "cargale",
  "haz",
  "hazle",
  "un",
  "una",
  "el",
  "la",
  "los",
  "abono",
  "abonos",
  "abona",
  "abonale",
  "abonar",
  "abonarle",
  "abonaron",
  "bono",
  "bonos",
  "de",
  "del",
  "a",
  "al",
  "cuenta",
  "cliente",
  "senor",
  "senora",
  "sr",
  "sra",
  "que",
  "hizo",
  "dio",
  "trajo",
  "dejo",
  "dolares",
  "dolar",
  "usd",
  "verdes",
  "por",
  "en",
  "con",
  "para",
  "su",
  "le",
  "me",
]);
const RELLENO_GASTO = new Set([
  "registra",
  "registrale",
  "anota",
  "anotale",
  "agrega",
  "pon",
  "un",
  "una",
  "el",
  "la",
  "gasto",
  "gastos",
  "gaste",
  "gastamos",
  "gastaron",
  "egreso",
  "de",
  "del",
  "en",
  "para",
  "por",
  "dolares",
  "dolar",
  "usd",
  "verdes",
  "se",
  "nos",
  "me",
  "fue",
  "hoy",
  "que",
]);

const PRECIO =
  /\b(?:precio|precios|cuanto (?:cuesta|cuestan|vale|valen|sale|salen|esta|estan)|cuesta|cuestan|vale|valen)\b\s*(?:de los |de las |de la |del |de )?/;

/** Lo que va después de "precio de…" / "cuánto cuesta…" (o antes, si la pregunta va al final). */
function buscarPrecio(n: string): string | null {
  const m = PRECIO.exec(n);
  if (!m) return null;
  const despues = n.slice(m.index + m[0].length).trim();
  const antes = n
    .slice(0, m.index)
    .replace(
      /^(?:dame|dime|busca(?:me|r)?|consulta|revisa|quiero saber|me dices|el|la|cual es|que)\s+/g,
      "",
    )
    .trim();
  return despues || antes || null;
}

const INVENTARIO =
  /\b(?:tengo|tenemos|tienes|hay|queda|quedan|existencia|existencias|inventario|stock|disponible|disponibles)\b/;
const RELLENO_INVENTARIO = new Set([
  "que",
  "cuales",
  "cual",
  "cuantos",
  "cuantas",
  "cuanto",
  "cuanta",
  "tengo",
  "tenemos",
  "tienes",
  "hay",
  "queda",
  "quedan",
  "en",
  "el",
  "la",
  "los",
  "las",
  "de",
  "del",
  "inventario",
  "existencia",
  "existencias",
  "stock",
  "disponible",
  "disponibles",
  "me",
  "dime",
  "muestrame",
  "ensename",
  "revisa",
  "busca",
  "buscame",
  "todos",
  "todas",
  "aun",
  "todavia",
  "a",
  "ver",
  "por",
  "favor",
  "quiero",
  "saber",
  "si",
  "un",
  "una",
  "unos",
  "unas",
  "algun",
  "alguna",
]);

/** "bombillos" → "bombillo", "faroles" → "farol" (solo palabras largas). */
export function singular(p: string) {
  if (p.length > 5 && /[^aeiou]es$/.test(p) && !/(?:ces|ses)$/.test(p))
    return p.slice(0, -2);
  if (p.length > 4 && /[aeiou]s$/.test(p)) return p.slice(0, -1);
  return p;
}

const CUENTA =
  /\b(?:cuenta|saldo|debe|deuda|estado de cuenta|cuanto me debe|cuanto debe)\b/;
// Palabras que acompañan a "la cuenta de …" y no son parte del nombre del cliente.
const RELLENO_CUENTA = new Set([
  "dame",
  "muestrame",
  "muestra",
  "mostrar",
  "ensename",
  "ver",
  "abre",
  "abreme",
  "abrir",
  "revisa",
  "revisame",
  "revisar",
  "busca",
  "buscame",
  "buscar",
  "dime",
  "consulta",
  "quiero",
  "saber",
  "la",
  "el",
  "los",
  "de",
  "del",
  "cliente",
  "cuenta",
  "saldo",
  "estado",
  "deuda",
  "cuanto",
  "que",
  "debe",
  "me",
  "nos",
  "por",
  "favor",
  "tiene",
  "senor",
  "senora",
  "sr",
  "sra",
  "a",
  "al",
  "en",
]);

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
  const recuerdo = textoARecordar(frase);
  if (recuerdo) return { ...ORDEN_VACIA, accion: "recordar", nota: recuerdo };
  if (NEGOCIO.test(n)) return { ...ORDEN_VACIA, accion: "negocio" };
  const nota = notaFamiliar(n);
  if (HORA.test(n)) return { ...ORDEN_VACIA, accion: "hora" };
  if (CLIMA.test(n)) return { ...ORDEN_VACIA, accion: "clima" };
  if (ABONO.test(n)) {
    const { monto, resto } = sacarMonto(n);
    const { metodo, resto: sinMetodo } = sacarMetodo(resto);
    const cliente = sinMetodo
      .replace(FAMILIAR, " ")
      .split(" ")
      .filter((p) => p && !RELLENO_ABONO.has(p))
      .join(" ")
      .slice(0, 120);
    return { ...ORDEN_VACIA, accion: "abono", cliente, monto, metodo, nota };
  }
  if (GASTO.test(n)) {
    const { monto, resto } = sacarMonto(n);
    const { metodo, resto: sinMetodo } = sacarMetodo(resto);
    const concepto = sinMetodo
      .split(" ")
      .filter((p) => p && !RELLENO_GASTO.has(p))
      .join(" ")
      .slice(0, 120);
    return { ...ORDEN_VACIA, accion: "gasto", monto, metodo, concepto };
  }
  const venta = VENTA.exec(n);
  if (venta) {
    const { metodo, resto } = sacarMetodo(venta[1]);
    const { cantidad, resto: prod } = cantidadInicial(
      resto.replace(/^(?:de |del )/, "").trim(),
    );
    const producto = limpiarProducto(prod);
    if (producto)
      return { ...ORDEN_VACIA, accion: "venta", producto, cantidad, metodo };
  }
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
      ...ORDEN_VACIA,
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
  const precio = buscarPrecio(n);
  if (precio) {
    const { resto } = cantidadInicial(precio);
    const producto = limpiarProducto(resto);
    if (producto) return { ...ORDEN_VACIA, accion: "precio", producto };
  }
  if (CUENTA.test(n)) {
    const cliente = n
      .split(" ")
      .filter((p) => p && !RELLENO_CUENTA.has(p))
      .join(" ")
      .slice(0, 120);
    if (cliente) return { ...ORDEN_VACIA, accion: "cuenta", cliente };
  }
  if (INVENTARIO.test(n)) {
    const producto = n
      .split(" ")
      .filter((p) => p && !RELLENO_INVENTARIO.has(p))
      .map(singular)
      .join(" ")
      .slice(0, 120);
    if (producto) return { ...ORDEN_VACIA, accion: "inventario", producto };
  }
  const busca = /\b(?:busca|buscame|buscar|consulta|consultame)\s+(.+)$/.exec(
    n,
  );
  if (busca) {
    const producto = limpiarProducto(cantidadInicial(busca[1]).resto);
    if (producto) return { ...ORDEN_VACIA, accion: "precio", producto };
  }
  return { ...ORDEN_VACIA };
}

const texto = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Valida la orden que devuelve la IA; cualquier cosa rara se vuelve "desconocido". */
export function limpiarOrden(x: unknown): Orden {
  if (!x || typeof x !== "object") return { ...ORDEN_VACIA };
  const o = x as Record<string, unknown>;
  const accion = (ACCIONES as readonly unknown[]).includes(o.accion)
    ? (o.accion as Orden["accion"])
    : "desconocido";
  const c = String(o.cantidad ?? "1")
    .replace(",", ".")
    .trim();
  const cantidad =
    /^[0-9]{1,6}(\.[0-9]{1,4})?$/.test(c) && Number(c) > 0 ? c : "1";
  const crudo = String(o.monto ?? "");
  // Un monto negativo nunca es válido; "$20,5" o "20 USD" sí.
  const m = crudo.includes("-")
    ? ""
    : crudo.replace(",", ".").replace(/[^0-9.]/g, "");
  const monto = /^[0-9]{1,9}(\.[0-9]{1,2})?$/.test(m) && Number(m) > 0 ? m : "";
  const metodo = METODOS_PAGO.find(
    (x) => normalizar(x) === normalizar(String(o.metodo ?? "")),
  );
  const conCliente = ["cargar", "cuenta", "abono"].includes(accion);
  return {
    accion,
    producto: ["precio", "cargar", "inventario", "venta"].includes(accion)
      ? texto(o.producto, 120)
      : "",
    cantidad,
    cliente: conCliente ? texto(o.cliente, 120) : "",
    nota:
      accion === "cargar" || accion === "abono"
        ? texto(o.nota, 120)
        : accion === "recordar"
          ? texto(o.nota, 300)
          : "",
    monto: accion === "abono" || accion === "gasto" ? monto : "",
    metodo: ["abono", "venta", "gasto"].includes(accion) ? (metodo ?? "") : "",
    concepto: accion === "gasto" ? texto(o.concepto, 120) : "",
    respuesta: accion === "general" ? texto(o.respuesta, 1500) : "",
  };
}

export const ACCIONES = [
  "precio",
  "cargar",
  "cuenta",
  "inventario",
  "abono",
  "venta",
  "gasto",
  "hora",
  "clima",
  "general",
  "negocio",
  "recordar",
  "desconocido",
] as const;

export const MODELO_ASISTENTE = "claude-haiku-5-5";

const INSTRUCCIONES = `Eres "Alex", el asistente de voz de ALEXMAR, una tienda de repuestos y accesorios de carros en Venezuela.
Recibes una frase dictada por voz (puede tener errores de dictado) y la conviertes en UNA orden con la herramienta "orden".
- "precio": la persona pregunta cuánto cuesta o pide buscar un producto.
- "cargar": la persona quiere anotar/cargar/agregar un producto a la cuenta a crédito de un cliente.
- "cuenta": la persona quiere ver la cuenta, el saldo o cuánto debe un cliente (solo cliente).
- "inventario": la persona pregunta qué productos tiene, cuántos quedan o si hay existencia de algo (ej. "qué bombillos tengo", "cuántos filtros quedan", "hay tapas de gasolina"). producto = lo que busca, en singular (ej. "bombillo").
- "abono": un cliente pagó o abonó dinero a su cuenta (cliente, monto, metodo).
- "venta": se vendió un producto de contado en la tienda, sin cliente a crédito (producto, cantidad, metodo).
- "gasto": salió dinero del negocio para un gasto como pan, merienda o transporte (monto, concepto, metodo).
- "hora": pregunta la hora o la fecha.
- "clima": pregunta el clima, la temperatura o si va a llover.
- "negocio": pregunta sobre los números del propio negocio o pide consejo con ellos: cuánto se vendió, cuánto entró o se gastó, ganancias, quién debe más, cuánto le deben, productos más vendidos, comparar Tovar y Pueblo Llano, cómo va el negocio. Deja "respuesta" vacía: el sistema busca los datos y responde.
- "recordar": la persona pide que recuerdes algo ("recuerda que…", "acuérdate de que…"). En "nota" pon el dato a recordar, claro y completo, en una frase (ej. "A Armando Rujano se le da crédito a 30 días"). No es una venta ni un cargo.
- "general": cualquier otra pregunta o conversación que no pida datos del negocio (cultura general, economía, finanzas, tipos de interés, consejos, cuentas, conversiones, ortografía). Responde en "respuesta" en español, como un asesor sensato y cercano. Por defecto, una o dos frases cortas para decir en voz alta. Si la persona pide explicar, debatir, dar tu opinión, comparar o más detalle, responde más completo (hasta unas 8 frases): da razones, pros y contras y tu recomendación. Usa la conversación anterior para entender preguntas cortas como "¿y por qué?" o "¿y si fuera a 60 días?". Si no estás seguro, dilo. En temas de préstamos, impuestos o leyes recuerda brevemente confirmarlo con un contador. Nunca inventes datos de la tienda, de clientes, precios ni existencias: eso solo lo da el sistema.
- "desconocido": no se entiende la frase o pide algo del negocio que no está en esta lista.
Reglas:
- Si el dictado trae una palabra rara, déjala igual: el sistema busca aunque una palabra no coincida.
- producto: solo el nombre del producto con marca o vehículo, sin artículos ni relleno (ej. "tapa gasolina triton"). Corrige errores obvios del dictado en nombres de vehículos y marcas.
- cliente: el TITULAR de la cuenta. Si dicen "la hija del cliente Armando Rujano", el cliente es "Armando Rujano" y la nota es "Lo llevó su hija".
- nota: quién se lo llevó u otro detalle corto para la hoja del cliente; vacío si no hay.
- cantidad: número; 1 si no se dice.
- monto: número en dólares sin símbolo (ej. "20" o "12.50"); vacío si no se dice.
- metodo: uno de ${METODOS_PAGO.join(", ")}; vacío si no se dice.
- concepto: para "gasto", en qué se gastó (ej. "pan"); vacío en otros casos.
- respuesta: solo para "general"; vacío en otros casos.
- Si la frase corrige o sigue la conversación anterior, usa esa conversación para completar la orden.
- Lo que la persona te pidió recordar (si aparece abajo) es cierto: úsalo.
Nunca inventes precios ni nombres.`;

export const HERRAMIENTA_ORDEN = {
  name: "orden",
  description: "La orden que se entendió de la frase dictada.",
  input_schema: {
    type: "object",
    properties: {
      accion: {
        type: "string",
        enum: [...ACCIONES],
      },
      producto: { type: "string" },
      cantidad: { type: "string" },
      cliente: { type: "string" },
      nota: { type: "string" },
      monto: { type: "string" },
      metodo: { type: "string" },
      concepto: { type: "string" },
      respuesta: { type: "string" },
    },
    required: [
      "accion",
      "producto",
      "cantidad",
      "cliente",
      "nota",
      "monto",
      "metodo",
      "concepto",
      "respuesta",
    ],
  },
} as const;

/** Conversación reciente y lo que Alex debe recordar. */
export type Contexto = {
  historial: { rol: "persona" | "alex"; texto: string }[];
  memoria: string[];
};
export const SIN_CONTEXTO: Contexto = { historial: [], memoria: [] };

/** Valida el historial que manda la pantalla: solo texto, pocos turnos y cortos. */
export function limpiarHistorial(x: unknown): Contexto["historial"] {
  if (!Array.isArray(x)) return [];
  return x
    .filter(
      (t) =>
        t &&
        typeof t === "object" &&
        (t.rol === "persona" || t.rol === "alex") &&
        typeof t.texto === "string" &&
        t.texto.trim(),
    )
    .slice(-12)
    .map((t) => ({
      rol: t.rol as "persona" | "alex",
      texto: texto(t.texto, 1500),
    }));
}

function sistemaCon(base: string, ctx: Contexto) {
  const m = ctx.memoria.slice(0, 100);
  return m.length
    ? `${base}\n\nLo que la persona te pidió recordar:\n${m.map((x) => "- " + x.slice(0, 300)).join("\n")}`
    : base;
}

/** Turnos alternados persona/alex que acaban con la frase actual. */
function turnos(frase: string, ctx: Contexto) {
  const t: { rol: "persona" | "alex"; texto: string }[] = [];
  for (const x of ctx.historial) {
    if (!t.length && x.rol === "alex") continue;
    if (t.length && t[t.length - 1].rol === x.rol)
      t[t.length - 1].texto += "\n" + x.texto;
    else t.push({ ...x });
  }
  if (t.length && t[t.length - 1].rol === "persona") t.pop();
  t.push({ rol: "persona", texto: frase.slice(0, 500) });
  return t;
}

/** Cuerpo de la petición a la API de Claude (Messages). */
export function peticionClaude(frase: string, ctx: Contexto = SIN_CONTEXTO) {
  return {
    model: MODELO_ASISTENTE,
    max_tokens: 1200,
    system: sistemaCon(INSTRUCCIONES, ctx),
    tools: [HERRAMIENTA_ORDEN],
    tool_choice: { type: "tool", name: "orden" },
    messages: turnos(frase, ctx).map((x) => ({
      role: x.rol === "persona" ? "user" : "assistant",
      content: x.texto,
    })),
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

/** Modelo de Google Gemini por defecto (el más económico, con nivel gratuito). */
export const MODELO_GEMINI = "gemini-3.5-flash-lite";
/** Si Google retira un modelo (respuesta 404), se prueba el siguiente. */
export const MODELOS_GEMINI_RESPALDO = [
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
];

/** Cuerpo de la petición a la API de Google Gemini (generateContent con respuesta JSON). */
export function peticionGemini(frase: string, ctx: Contexto = SIN_CONTEXTO) {
  const p = HERRAMIENTA_ORDEN.input_schema.properties;
  return {
    systemInstruction: {
      parts: [
        {
          text: sistemaCon(
            INSTRUCCIONES.replace('con la herramienta "orden"', "en JSON"),
            ctx,
          ),
        },
      ],
    },
    contents: turnos(frase, ctx).map((x) => ({
      role: x.rol === "persona" ? "user" : "model",
      parts: [{ text: x.texto }],
    })),
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          accion: { type: "STRING", enum: [...p.accion.enum] },
          producto: { type: "STRING" },
          cantidad: { type: "STRING" },
          cliente: { type: "STRING" },
          nota: { type: "STRING" },
          monto: { type: "STRING" },
          metodo: { type: "STRING" },
          concepto: { type: "STRING" },
          respuesta: { type: "STRING" },
        },
        required: [...HERRAMIENTA_ORDEN.input_schema.required],
      },
    },
  };
}

/** Extrae la orden de la respuesta de Gemini (texto JSON en la primera parte). */
export function ordenDeGemini(r: unknown): Orden {
  const partes = (
    r as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] }
  )?.candidates?.[0]?.content?.parts;
  const t = Array.isArray(partes)
    ? partes.map((x) => (typeof x?.text === "string" ? x.text : "")).join("")
    : "";
  try {
    return limpiarOrden(JSON.parse(t));
  } catch {
    return { ...ORDEN_VACIA };
  }
}

/** "me repites", "repítelo", "otra vez", "qué dijiste": volver a decir la última respuesta. */
export function esRepetir(frase: string): boolean {
  let n = normalizar(frase);
  const tras = textoTrasPalabra(n);
  if (tras !== null) n = tras;
  return /^(?:me |nos )?(?:repite|repites|repitelo|repitemelo|repetir|repiteme|repitas|puedes repetir|podrias repetir|otra vez|de nuevo|que dijiste|como dijiste|no te escuche|no te oi)\b/.test(
    n.replace(/^(?:por favor|disculpa|perdon)\s+/, ""),
  );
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

const enDolares = (v: string) => {
  const [ent, dec = ""] = v.replace("-", "").split(".");
  const cent = (dec + "00").slice(0, 2);
  return cent === "00"
    ? `${Number(ent)} dólares`
    : `${Number(ent)} dólares con ${Number(cent)}`;
};

/** Frase para decir en voz alta cuánto debe un cliente. */
export function fraseSaldo(nombre: string, saldo: string | null) {
  if (saldo === null || saldo === "")
    return `No pude leer la cuenta de ${nombre}.`;
  if (Number(saldo) > 0) return `${nombre} debe ${enDolares(saldo)}.`;
  if (Number(saldo) < 0) return `${nombre} tiene a favor ${enDolares(saldo)}.`;
  return `${nombre} no debe nada.`;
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

/**
 * Búsquedas de respaldo cuando el dictado trae una palabra equivocada
 * ("faros gelaterios vivos"): primero quitando una palabra cada vez, luego palabras sueltas.
 */
export function busquedasRespaldo(q: string): string[] {
  const p = q.split(" ").filter(Boolean);
  const enSingular = p.map(singular).join(" ");
  if (p.length < 2) return enSingular !== q ? [enSingular] : [];
  const sinUna = p.map((_, i) => p.filter((_, j) => j !== i).join(" "));
  const sueltas = [...p]
    .filter((x) => x.length >= 4)
    .sort((a, b) => b.length - a.length);
  return [...new Set([enSingular, ...sinUna, ...sueltas])]
    .filter((x) => x && x !== q)
    .slice(0, 6);
}

const RELLENO_CORRECCION = new Set([
  "ok", "okey", "oye", "no", "si", "mejor", "pero", "y", "eh", "este", "perdon",
  "disculpa", "mas", "bien", "entonces", "ahora", "por", "favor", "en", "con",
  "via", "a", "al", "de", "del", "el", "la", "lo", "los", "las", "que", "sea",
  "sean", "es", "son", "fue", "fueron", "pago", "pagado", "pagalo", "metodo",
  "forma", "monto", "cantidad", "total", "cambia", "cambialo", "cambiale",
  "cambiar", "cambiame", "pon", "ponlo", "ponle", "ponmelo", "cargalo", "carga",
  "cargale", "hazlo", "hazla", "haz", "registralo", "registrala", "anotalo",
  "pasalo", "pasa", "dejalo", "deja", "unidades", "unidad", "dolares", "dolar",
  "usd", "verdes", "ese", "esa", "eso", "abono", "venta", "gasto", "solo",
]);

export type Correccion = { metodo?: string; monto?: string; cantidad?: string };

/**
 * Con una tarjeta abierta, "por Binance", "mejor 150" o "que sean 3" corrigen
 * esa tarjeta en vez de empezar otra orden. Devuelve null si la frase trae
 * algo más (un cliente o producto nuevo).
 */
export function correccionOrden(
  frase: string,
  accion: Orden["accion"],
): Correccion | null {
  if (!["abono", "venta", "gasto", "cargar"].includes(accion)) return null;
  let n = normalizar(frase);
  const tras = textoTrasPalabra(n);
  if (tras !== null) n = tras;
  if (!n || n.split(" ").length > 9) return null;
  const { metodo, resto: sinMetodo } = sacarMetodo(n);
  const { monto: numero, resto } = sacarMonto(sinMetodo);
  if (!metodo && !numero) return null;
  if (resto.split(" ").some((w) => w && !RELLENO_CORRECCION.has(w)))
    return null;
  const c: Correccion = {};
  if (metodo) {
    if (accion === "cargar") return null; // la carga es a crédito
    c.metodo = metodo;
  }
  if (numero) {
    if (accion === "abono" || accion === "gasto") {
      if (!(Number(numero) > 0)) return null;
      c.monto = numero;
    } else {
      if (!/^[1-9]\d{0,4}$/.test(numero)) return null;
      c.cantidad = numero;
    }
  }
  return c;
}

const INSTRUCCIONES_NEGOCIO = `Eres "Alex", el asistente de ALEXMAR, una tienda de repuestos y accesorios de carros en Venezuela con dos tiendas: Tovar y Pueblo Llano.
Responde en español la pregunta de la persona usando SOLO los datos del negocio que vienen abajo en JSON (montos en dólares).
- "entro" es dinero que entró (contado + abonos); "credito" es lo que salió fiado; "proveedores" y "gastos" son salidas; "queda" es entro menos salidas.
- Si el dato que piden no está, dilo y explica qué sí sabes. Nunca inventes cifras.
- Por defecto responde en una a tres frases para decir en voz alta, con cifras redondeadas a dólares enteros ("unos 1.250 dólares").
- Si pide análisis, consejo o debatir, responde más completo (hasta unas 8 frases), con razones y una recomendación concreta.
- Texto simple, sin tablas, sin listas con símbolos ni markdown.`;

/** Petición para responder una pregunta del negocio con sus datos (texto libre). */
export function peticionGeminiNegocio(
  frase: string,
  ctx: Contexto,
  datos: unknown,
) {
  return {
    systemInstruction: {
      parts: [
        {
          text: sistemaCon(
            INSTRUCCIONES_NEGOCIO +
              "\n\nDatos del negocio:\n" +
              JSON.stringify(datos).slice(0, 30000),
            ctx,
          ),
        },
      ],
    },
    contents: turnos(frase, ctx).map((x) => ({
      role: x.rol === "persona" ? "user" : "model",
      parts: [{ text: x.texto }],
    })),
    generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
  };
}

/** Lo mismo para Claude. */
export function peticionClaudeNegocio(
  frase: string,
  ctx: Contexto,
  datos: unknown,
) {
  return {
    model: MODELO_ASISTENTE,
    max_tokens: 1200,
    system: sistemaCon(
      INSTRUCCIONES_NEGOCIO +
        "\n\nDatos del negocio:\n" +
        JSON.stringify(datos).slice(0, 30000),
      ctx,
    ),
    messages: turnos(frase, ctx).map((x) => ({
      role: x.rol === "persona" ? "user" : "assistant",
      content: x.texto,
    })),
  };
}

/** Texto de la respuesta de Gemini o de Claude ("" si no hay). */
export function textoDeRespuesta(r: unknown): string {
  const g = (
    r as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] }
  )?.candidates?.[0]?.content?.parts;
  const c = (r as { content?: { type?: string; text?: unknown }[] })?.content;
  const partes = Array.isArray(g)
    ? g
    : Array.isArray(c)
      ? c.filter((b) => b?.type === "text")
      : [];
  return partes
    .map((x) => (typeof x?.text === "string" ? x.text : ""))
    .join("")
    .replace(/[*#`_]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 2000);
}

const usd = (v: unknown) => {
  const n = Math.round(Number(v) || 0);
  return n.toLocaleString("es-VE") + " dólares";
};

/** Respuesta sin IA a una pregunta del negocio: el resumen de hoy y lo que se debe. */
export function resumenSinIA(datos: {
  hoy?: { resumen?: Record<string, unknown> } | null;
}): string {
  const r = datos.hoy?.resumen;
  if (!r) return "No pude leer los números del negocio en este momento.";
  return `Hoy entraron ${usd(r.entro)}, se fió ${usd(r.credito)} y salieron ${usd(Number(r.gastos) + Number(r.proveedores))}. Te deben en total ${usd(r.por_cobrar)}.`;
}
