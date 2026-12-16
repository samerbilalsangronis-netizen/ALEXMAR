"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Radio, Send } from "lucide-react";
import {
  frasePrecio,
  fraseSaldo,
  correccionOrden,
  esRepetir,
  respuestaVoz,
  textoTrasPalabra,
  type Orden,
} from "@/lib/asistente";
import { filasALineas, totalRapido } from "@/lib/venta-rapida";
import { monto } from "@/lib/formatos";
import { METODOS_PAGO } from "@/lib/pagos";
import { registrarGasto } from "@/app/gastos-actions";

/** Órdenes que guardan algo y por eso piden confirmar. */
const GUARDAN: Orden["accion"][] = [
  "cargar",
  "abono",
  "venta",
  "gasto",
  "recordar",
];
type Turno = { rol: "persona" | "alex"; texto: string };
type Recuerdo = { id: string; texto: string };

type Producto = {
  variante_id: string;
  nombre: string;
  precio: string | null;
  disponible: string;
};
type Cliente = {
  id: string;
  nombre: string;
  documento: string | null;
  saldo?: string | null;
};
type Respuesta = {
  orden: Orden;
  modo: "ia" | "respaldo" | "prueba";
  productos: Producto[];
  clientes: Cliente[];
  aproximado: boolean;
  motivo?: string;
  respuesta?: string;
  puede_cargar: boolean;
};

// El reconocimiento de voz del navegador no viene en los tipos de TypeScript.
type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
function crearReconocedor(): Reconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => Reconocedor;
    webkitSpeechRecognition?: new () => Reconocedor;
  };
  const C = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!C) return null;
  const r = new C();
  r.lang = "es-VE";
  r.interimResults = false;
  return r;
}

// Lo último que dijo Alex, para "me repites".
let ultimoDicho = "";
function hablar(texto: string) {
  ultimoDicho = texto;
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = "es-VE";
  const voz = window.speechSynthesis
    .getVoices()
    .find((v) => v.lang.toLowerCase().startsWith("es"));
  if (voz) u.voice = voz;
  window.speechSynthesis.speak(u);
}

export function AsistenteVoz({ nombre }: { nombre: string }) {
  const [soportado, setSoportado] = useState(true),
    [escuchando, setEscuchando] = useState(false),
    [siempre, setSiempre] = useState(false),
    [frase, setFrase] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [error, setError] = useState(""),
    [hecho, setHecho] = useState<{ texto: string; enlace?: string } | null>(
      null,
    ),
    [r, setR] = useState<Respuesta | null>(null),
    [clienteId, setClienteId] = useState(""),
    [varianteId, setVarianteId] = useState(""),
    [cantidad, setCantidad] = useState("1"),
    [precio, setPrecio] = useState(""),
    [nota, setNota] = useState(""),
    [importe, setImporte] = useState(""),
    [metodo, setMetodo] = useState("Efectivo"),
    [concepto, setConcepto] = useState(""),
    [practica, setPractica] = useState(false),
    [conversacion, setConversacion] = useState<Turno[]>([]),
    [recuerdos, setRecuerdos] = useState<Recuerdo[] | null>(null),
    [avisoMemoria, setAvisoMemoria] = useState("");
  const historial = useRef<Turno[]>([]);
  function agregarTurnos(...t: Turno[]) {
    historial.current = [...historial.current, ...t].slice(-12);
    setConversacion(historial.current);
  }
  function nuevaConversacion() {
    historial.current = [];
    setConversacion([]);
  }
  async function cargarRecuerdos() {
    try {
      const res = await fetch("/api/asistente/memoria", { cache: "no-store" }),
        d = await res.json();
      setRecuerdos(d.recuerdos ?? []);
      setAvisoMemoria(res.ok ? "" : d.error || "");
    } catch {
      setAvisoMemoria("No se pudo leer la memoria de Alex.");
    }
  }
  async function olvidar(id: string) {
    const res = await fetch("/api/asistente/memoria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accion: "olvidar", id }),
      }),
      d = await res.json();
    if (!res.ok) setAvisoMemoria(d.error || "No se pudo borrar.");
    await cargarRecuerdos();
  }
  useEffect(() => {
    setPractica(localStorage.getItem("alexmar_alex_practica") === "1");
  }, []);
  function cambiarPractica(v: boolean) {
    setPractica(v);
    localStorage.setItem("alexmar_alex_practica", v ? "1" : "0");
  }
  const rec = useRef<Reconocedor | null>(null),
    siempreRef = useRef(false),
    esperaOrden = useRef(0),
    pendiente = useRef<Respuesta | null>(null),
    // Una clave por tarjeta: si se confirma dos veces no se guarda dos veces.
    claveGuardado = useRef(""),
    confirmarRef = useRef<() => void>(() => {}),
    cancelarRef = useRef<() => void>(() => {}),
    bloqueo = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    setSoportado(crearReconocedor() !== null);
    window.speechSynthesis?.getVoices();
  }, []);

  const preguntar = useCallback(async (texto: string) => {
    const t = texto.trim();
    if (t.length < 2) return;
    if (esRepetir(t)) {
      setFrase(t);
      hablar(ultimoDicho || "Todavía no te he dicho nada. Pídeme algo.");
      return;
    }
    const abierta = pendiente.current;
    if (abierta) {
      const v = respuestaVoz(textoTrasPalabra(t) ?? t);
      if (v) {
        setFrase(t);
        if (v === "confirmar") confirmarRef.current();
        else cancelarRef.current();
        return;
      }
      const c = correccionOrden(t, abierta.orden.accion);
      if (c) {
        setFrase(t);
        setError("");
        const cambios: string[] = [];
        if (c.metodo) {
          setMetodo(c.metodo);
          cambios.push("por " + c.metodo);
        }
        if (c.monto) {
          setImporte(c.monto);
          cambios.push(c.monto + " dólares");
        }
        if (c.cantidad) {
          setCantidad(c.cantidad);
          cambios.push("cantidad " + c.cantidad);
        }
        hablar(`Cambiado: ${cambios.join(", ")}. Revisa y confirma.`);
        return;
      }
    }
    setFrase(t);
    setError("");
    setHecho(null);
    setOcupado(true);
    try {
      const res = await fetch("/api/asistente", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ frase: t, historial: historial.current }),
        }),
        d = await res.json();
      if (!res.ok) throw new Error(d.error || "No se pudo entender.");
      const resp = d as Respuesta;
      setR(resp);
      const p = resp.productos[0],
        c = resp.clientes[0];
      setVarianteId(p?.variante_id || "");
      setPrecio(p?.precio ?? "");
      setClienteId(c?.id || "");
      setCantidad(resp.orden.cantidad || "1");
      setNota(resp.orden.nota || "");
      setImporte(resp.orden.monto || "");
      setMetodo(resp.orden.metodo || "Efectivo");
      setConcepto(resp.orden.concepto || "");
      claveGuardado.current = crypto.randomUUID();
      pendiente.current = GUARDAN.includes(resp.orden.accion) ? resp : null;
      if (resp.orden.accion === "precio")
        hablar(
          p
            ? frasePrecio(p.nombre, p.precio)
            : "No encontré ese producto en el inventario.",
        );
      else if (resp.orden.accion === "cargar")
        hablar(
          p && c
            ? `¿Cargo ${resp.orden.cantidad} ${p.nombre} a ${c.nombre}? Revisa y confirma.`
            : "Revisa el cliente y el producto en pantalla.",
        );
      else if (resp.orden.accion === "inventario") {
        const con = resp.productos.filter((x) => Number(x.disponible) > 0);
        hablar(
          resp.productos.length
            ? `Encontré ${resp.productos.length} productos, ${con.length} con existencia.`
            : "No encontré ese producto en el inventario.",
        );
      } else if (resp.orden.accion === "abono")
        hablar(
          c
            ? `¿Registro un abono${resp.orden.monto ? " de " + resp.orden.monto + " dólares" : ""} a ${c.nombre}? Revisa y confirma.`
            : "No encontré ese cliente.",
        );
      else if (resp.orden.accion === "venta")
        hablar(
          p
            ? `¿Registro la venta de ${resp.orden.cantidad} ${p.nombre}? Revisa y confirma.`
            : "No encontré ese producto en el inventario.",
        );
      else if (resp.orden.accion === "gasto")
        hablar(
          `¿Registro un gasto${resp.orden.monto ? " de " + resp.orden.monto + " dólares" : ""}${resp.orden.concepto ? " en " + resp.orden.concepto : ""}? Revisa y confirma.`,
        );
      else if (resp.orden.accion === "recordar")
        hablar(`¿Recuerdo esto: ${resp.orden.nota}? Confirma.`);
      else if (
        resp.orden.accion === "hora" ||
        resp.orden.accion === "clima" ||
        resp.orden.accion === "general" ||
        resp.orden.accion === "negocio"
      )
        hablar(resp.respuesta || "No tengo ese dato ahora.");
      else if (resp.orden.accion === "cuenta")
        hablar(
          c
            ? fraseSaldo(c.nombre, c.saldo ?? null)
            : "No encontré ese cliente.",
        );
      else
        hablar(
          "No entendí. Puedes pedir precios, inventario, la cuenta de un cliente, cargar, abonar, vender o registrar un gasto.",
        );
      agregarTurnos(
        { rol: "persona", texto: t },
        { rol: "alex", texto: ultimoDicho },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo entender.");
    } finally {
      setOcupado(false);
    }
  }, []);

  // Una frase final del micrófono: en modo "siempre" solo cuenta si empieza con "Alex".
  const alOir = useCallback(
    (texto: string) => {
      if (!siempreRef.current) {
        void preguntar(texto);
        return;
      }
      let orden = textoTrasPalabra(texto);
      if (orden === null && Date.now() < esperaOrden.current) orden = texto;
      if (orden === null) return;
      if (!orden) {
        // Solo dijo "Alex": la siguiente frase es la orden.
        esperaOrden.current = Date.now() + 8000;
        hablar("Dime.");
        return;
      }
      esperaOrden.current = 0;
      const v = respuestaVoz(orden);
      if (v && pendiente.current) {
        if (v === "confirmar") confirmarRef.current();
        else cancelarRef.current();
        return;
      }
      void preguntar(orden);
    },
    [preguntar],
  );

  const detener = useCallback(() => {
    siempreRef.current = false;
    setSiempre(false);
    rec.current?.abort();
    rec.current = null;
    setEscuchando(false);
    void bloqueo.current?.release().catch(() => {});
    bloqueo.current = null;
  }, []);

  const iniciar = useCallback(
    (continuo: boolean) => {
      const x = crearReconocedor();
      if (!x) {
        setSoportado(false);
        return;
      }
      rec.current?.abort();
      rec.current = x;
      x.continuous = continuo;
      x.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++)
          if (e.results[i].isFinal) alOir(e.results[i][0].transcript);
      };
      x.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          setError(
            "El teléfono no dio permiso al micrófono. Actívalo en los permisos del navegador.",
          );
          detener();
        }
      };
      x.onend = () => {
        // El navegador corta tras un rato de silencio: en modo "siempre" se vuelve a encender.
        if (siempreRef.current && rec.current === x)
          setTimeout(() => {
            if (siempreRef.current && rec.current === x)
              try {
                x.start();
              } catch {
                /* ya estaba encendido */
              }
          }, 250);
        else if (rec.current === x) setEscuchando(false);
      };
      try {
        x.start();
        setEscuchando(true);
        setError("");
      } catch {
        setError("No se pudo encender el micrófono.");
      }
    },
    [alOir, detener],
  );

  async function activarSiempre() {
    if (siempreRef.current) return detener();
    siempreRef.current = true;
    setSiempre(true);
    iniciar(true);
    try {
      const n = navigator as unknown as {
        wakeLock?: {
          request: (t: string) => Promise<{ release: () => Promise<void> }>;
        };
      };
      bloqueo.current = (await n.wakeLock?.request("screen")) ?? null;
    } catch {
      /* sin bloqueo de pantalla: igual funciona mientras esté encendida */
    }
  }

  useEffect(() => () => detener(), [detener]);

  const producto = r?.productos.find((p) => p.variante_id === varianteId),
    cliente = r?.clientes.find((c) => c.id === clienteId);

  async function guardar(): Promise<{ texto: string; enlace?: string }> {
    if (!r) throw new Error("No hay nada que guardar.");
    const id = claveGuardado.current;
    const enviar = async (url: string, cuerpo: unknown) => {
      if (practica) return {};
      const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpo),
        }),
        d = await res.json();
      if (!res.ok) throw new Error(d.error || "No se pudo guardar.");
      return d;
    };
    const linea = () => {
      if (!producto) throw new Error("Elige el producto.");
      return filasALineas([
        {
          clave: "1",
          cantidad,
          descripcion: producto.nombre,
          precio,
          variante_id: producto.variante_id,
          tipo: "producto",
        },
      ]);
    };
    // Si corregiste el producto en la tarjeta, Alex aprende cómo lo llamas.
    const aprender = () => {
      const dicho = r.orden.producto.trim();
      if (practica || !producto || !dicho) return;
      if (r.productos[0]?.variante_id === producto.variante_id) return;
      void fetch("/api/asistente/memoria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accion: "aprender",
          variante_id: producto.variante_id,
          nombre: dicho.slice(0, 80),
        }),
      }).catch(() => {});
    };
    const usd = importe.trim().replace(",", ".");
    switch (r.orden.accion) {
      case "cargar": {
        if (!cliente) throw new Error("Elige el cliente.");
        const lineas = linea().map((l) =>
          nota.trim() ? { ...l, seccion: nota.trim().slice(0, 120) } : l,
        );
        await enviar("/api/facturacion/rapida", {
          id,
          version: 0,
          cliente_id: cliente.id,
          condicion: "credito",
          moneda: "USD",
          descuento: "0",
          abono: "0",
          metodo_pago: "",
          lineas,
          observaciones: "",
          permite_gratis: false,
        });
        aprender();
        return {
          texto: `Listo: ${cantidad} × ${producto!.nombre} cargado a ${cliente.nombre}.`,
          enlace: "/clientes/" + cliente.id,
        };
      }
      case "venta": {
        const lineas = linea();
        await enviar("/api/facturacion/rapida", {
          id,
          version: 0,
          cliente_id: null,
          cliente_contado: {
            nombre: "",
            documento: "",
            telefono: "",
            direccion: "",
          },
          condicion: "contado",
          moneda: "USD",
          descuento: "0",
          abono: totalRapido(lineas),
          metodo_pago: metodo,
          lineas,
          observaciones: "",
          permite_gratis: false,
        });
        aprender();
        return {
          texto: `Listo: venta de ${cantidad} × ${producto!.nombre} por ${monto(totalRapido(lineas))} (${metodo}).`,
          enlace: "/facturacion",
        };
      }
      case "abono": {
        if (!cliente) throw new Error("Elige el cliente.");
        if (!/^[0-9]{1,12}(\.[0-9]{1,2})?$/.test(usd) || !(Number(usd) > 0))
          throw new Error("Escribe el monto del abono.");
        await enviar("/api/clientes/abonar", {
          id,
          cliente_id: cliente.id,
          monto: usd,
          metodo,
          moneda: "USD",
          saldo_esperado: cliente.saldo ?? "0",
          confirmado: true,
        });
        return {
          texto: `Listo: abono de ${monto(usd)} (${metodo}) a ${cliente.nombre}.`,
          enlace: "/clientes/" + cliente.id,
        };
      }
      case "gasto": {
        if (!/^[0-9]{1,12}(\.[0-9]{1,2})?$/.test(usd) || !(Number(usd) > 0))
          throw new Error("Escribe el monto del gasto.");
        if (concepto.trim().length < 2)
          throw new Error("Escribe en qué fue el gasto.");
        if (!practica) {
          const g = await registrarGasto({
            id,
            monto: usd,
            concepto: concepto.trim().slice(0, 120),
            metodo,
          });
          if (g.error) throw new Error(g.error);
        }
        return {
          texto: `Listo: gasto de ${monto(usd)} en ${concepto.trim()} (${metodo}).`,
          enlace: "/facturacion",
        };
      }
      case "recordar": {
        const t = nota.trim();
        if (t.length < 3) throw new Error("Escribe qué debe recordar Alex.");
        await enviar("/api/asistente/memoria", {
          accion: "recordar",
          id,
          texto: t.slice(0, 300),
        });
        if (!practica) void cargarRecuerdos();
        return { texto: `Listo: lo recordaré. «${t}»` };
      }
      default:
        throw new Error("No hay nada que guardar.");
    }
  }

  async function confirmar() {
    if (!r || ocupado) return;
    setError("");
    setOcupado(true);
    try {
      const real = await guardar(),
        listo = practica
          ? {
              texto: real.texto.replace(
                /^Listo: /,
                "Práctica, no se guardó nada. Se habría hecho: ",
              ),
            }
          : real;
      setHecho(listo);
      hablar(
        practica
          ? "Práctica. No se guardó nada."
          : listo.texto.replace(/^Listo: /, "Listo, "),
      );
      setR(null);
      pendiente.current = null;
    } catch (e) {
      const m = e instanceof Error ? e.message : "No se pudo guardar.";
      setError(m);
      hablar("No se pudo guardar. " + m);
    } finally {
      setOcupado(false);
    }
  }
  function cancelar() {
    setR(null);
    pendiente.current = null;
    hablar("Cancelado.");
  }

  const selectorMetodo = (
    <label>
      Método de pago
      <select value={metodo} onChange={(e) => setMetodo(e.target.value)}>
        {METODOS_PAGO.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
    </label>
  );
  const botonesConfirmar = (texto: string, listo: boolean) => (
    <div className="acciones">
      <button
        type="button"
        className="boton asistente-si"
        disabled={ocupado || !r?.puede_cargar || !listo}
        onClick={() => void confirmar()}
      >
        {practica ? texto + " (práctica)" : texto}
      </button>
      <button type="button" className="boton secundario" onClick={cancelar}>
        Cancelar
      </button>
    </div>
  );
  const soloAdmin = !r?.puede_cargar && (
    <p className="aviso">Solo administración puede guardar esto.</p>
  );
  confirmarRef.current = () => void confirmar();
  cancelarRef.current = cancelar;

  return (
    <div className="asistente">
      <section className="panel asistente-mic">
        <p className="muted">
          {siempre
            ? "Escuchando. Di «Alex» y tu orden. Para guardar, di «Alex, confirma»."
            : `Hola ${nombre}. Toca el micrófono y di, por ejemplo: «precio de la tapa de gasolina del Tritón».`}
        </p>
        <div className="asistente-botones">
          <button
            type="button"
            className={
              "boton asistente-hablar" +
              (escuchando && !siempre ? " activo" : "")
            }
            disabled={!soportado || siempre || ocupado}
            onClick={() => (escuchando ? detener() : iniciar(false))}
          >
            {escuchando && !siempre ? <MicOff size={28} /> : <Mic size={28} />}
            <span>{escuchando && !siempre ? "Escuchando…" : "Hablar"}</span>
          </button>
          <button
            type="button"
            className={"boton secundario" + (siempre ? " activo" : "")}
            disabled={!soportado}
            onClick={() => void activarSiempre()}
            aria-pressed={siempre}
          >
            <Radio size={18} />
            <span>
              {siempre ? "Dejar de escuchar «Alex»" : "Escuchar «Alex» siempre"}
            </span>
          </button>
        </div>
        <label className="asistente-opcion asistente-practica">
          <input
            type="checkbox"
            checked={practica}
            onChange={(e) => cambiarPractica(e.target.checked)}
          />
          <span>
            <b>Modo práctica</b>: Alex entiende y te muestra todo, pero al
            confirmar no guarda nada.
          </span>
        </label>
        {practica && (
          <p className="aviso">
            Modo práctica activo: cargas, abonos, ventas y gastos NO se guardan.
          </p>
        )}
        {!soportado && (
          <p className="aviso">
            Este navegador no tiene dictado por voz. Usa Chrome en el teléfono o
            escribe la orden abajo.
          </p>
        )}
        <form
          className="asistente-escribir"
          onSubmit={(e) => {
            e.preventDefault();
            void preguntar(frase);
          }}
        >
          <label className="sr-only" htmlFor="orden-asistente">
            Orden
          </label>
          <input
            id="orden-asistente"
            value={frase}
            onChange={(e) => setFrase(e.target.value)}
            placeholder="O escribe: carga 2 bombillos H4 a Armando Rujano"
            autoComplete="off"
          />
          <button
            className="boton secundario"
            disabled={ocupado}
            aria-label="Enviar"
          >
            <Send size={18} />
          </button>
        </form>
      </section>

      {ocupado && <p className="muted">Pensando…</p>}
      {error && <p className="aviso">{error}</p>}
      {hecho && (
        <p className="exito">
          {hecho.texto}{" "}
          {hecho.enlace && (
            <Link href={hecho.enlace}>
              {hecho.enlace.startsWith("/clientes")
                ? "Ver cuenta"
                : "Ver en Ventas"}
            </Link>
          )}
        </p>
      )}

      {r?.modo === "prueba" && (
        <p className="muted asistente-modo">
          Modo de prueba: todavía no está la clave de la inteligencia
          artificial, así que entiende solo frases sencillas.
        </p>
      )}

      {r?.modo === "respaldo" && (
        <p className="muted asistente-modo">
          La inteligencia artificial no respondió esta vez, así que usé el modo
          sencillo.{r.motivo ? ` (${r.motivo})` : ""}
        </p>
      )}

      {r?.orden.accion === "inventario" && (
        <section className="panel">
          <h2>En inventario: {r.orden.producto}</h2>
          {r.productos.length ? (
            <ul className="asistente-lista">
              {r.productos.map((p) => (
                <li key={p.variante_id}>
                  <span>{p.nombre}</span>
                  <strong>
                    {Number(p.disponible) > 0
                      ? `Hay ${Number(p.disponible)}`
                      : "Agotado"}
                  </strong>
                  <small className="muted">
                    {p.precio === null ? "Sin precio" : monto(p.precio)}
                  </small>
                </li>
              ))}
            </ul>
          ) : (
            <p>No encontré ese producto en el inventario.</p>
          )}
        </section>
      )}

      {r?.aproximado && (
        <p className="muted asistente-modo">
          No encontré exactamente lo que dijiste («
          {r.orden.producto || r.orden.cliente}»). Estos son los más parecidos.
        </p>
      )}

      {r?.orden.accion === "cuenta" && (
        <section className="panel">
          <h2>Cuenta: {r.orden.cliente}</h2>
          {r.clientes.length ? (
            <ul className="asistente-lista asistente-cuenta">
              {r.clientes.map((c) => (
                <li key={c.id}>
                  <span>
                    {c.nombre}
                    {c.documento && (
                      <small className="muted"> · {c.documento}</small>
                    )}
                  </span>
                  <strong>
                    {c.saldo == null
                      ? "—"
                      : Number(c.saldo) > 0
                        ? "Debe " + monto(c.saldo)
                        : "Sin deuda"}
                  </strong>
                  <Link className="boton secundario" href={"/clientes/" + c.id}>
                    Ver cuenta
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>No encontré ese cliente. Dilo de nuevo con nombre y apellido.</p>
          )}
        </section>
      )}

      {r?.orden.accion === "precio" && (
        <section className="panel">
          <h2>Precio: {r.orden.producto}</h2>
          {r.productos.length ? (
            <ul className="asistente-lista">
              {r.productos.map((p) => (
                <li key={p.variante_id}>
                  <span>{p.nombre}</span>
                  <strong>
                    {p.precio === null ? "Sin precio" : monto(p.precio)}
                  </strong>
                  <small className="muted">Hay {Number(p.disponible)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p>No encontré ese producto en el inventario.</p>
          )}
        </section>
      )}

      {r?.orden.accion === "cargar" && (
        <section className="panel asistente-confirmar">
          <h2>¿Cargar a la cuenta a crédito?</h2>
          {!r.puede_cargar && (
            <p className="aviso">
              Solo administración puede cargar a una cuenta.
            </p>
          )}
          <fieldset disabled={ocupado || !r.puede_cargar}>
            <legend>
              Cliente{r.orden.cliente ? ` (dijiste «${r.orden.cliente}»)` : ""}
            </legend>
            {r.clientes.length ? (
              r.clientes.map((c) => (
                <label key={c.id} className="asistente-opcion">
                  <input
                    type="radio"
                    name="cliente"
                    checked={clienteId === c.id}
                    onChange={() => setClienteId(c.id)}
                  />
                  <span>{c.nombre}</span>
                  {c.documento && (
                    <small className="muted">{c.documento}</small>
                  )}
                </label>
              ))
            ) : (
              <p>
                No encontré ese cliente. Dilo de nuevo con nombre y apellido.
              </p>
            )}
          </fieldset>
          <fieldset disabled={ocupado || !r.puede_cargar}>
            <legend>
              Producto
              {r.orden.producto ? ` (dijiste «${r.orden.producto}»)` : ""}
            </legend>
            {r.productos.length ? (
              r.productos.map((p) => (
                <label key={p.variante_id} className="asistente-opcion">
                  <input
                    type="radio"
                    name="producto"
                    checked={varianteId === p.variante_id}
                    onChange={() => {
                      setVarianteId(p.variante_id);
                      setPrecio(p.precio ?? "");
                    }}
                  />
                  <span>{p.nombre}</span>
                  <strong>
                    {p.precio === null ? "Sin precio" : monto(p.precio)}
                  </strong>
                </label>
              ))
            ) : (
              <p>No encontré ese producto. Dilo de nuevo con otras palabras.</p>
            )}
          </fieldset>
          <div className="asistente-datos">
            <label>
              Cantidad
              <input
                inputMode="decimal"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
              />
            </label>
            <label>
              Precio USD
              <input
                inputMode="decimal"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
              />
            </label>
            <label className="asistente-nota">
              Nota en la cuenta
              <input
                value={nota}
                maxLength={120}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Ej.: Lo llevó su hija"
              />
            </label>
          </div>
          <div className="acciones">
            <button
              type="button"
              className="boton asistente-si"
              disabled={ocupado || !r.puede_cargar || !producto || !cliente}
              onClick={() => void confirmar()}
            >
              Confirmar y cargar
            </button>
            <button
              type="button"
              className="boton secundario"
              onClick={cancelar}
            >
              Cancelar
            </button>
          </div>
        </section>
      )}

      {(r?.orden.accion === "hora" ||
        r?.orden.accion === "clima" ||
        r?.orden.accion === "general" ||
        r?.orden.accion === "negocio") && (
        <section className="panel">
          <h2>
            {r.orden.accion === "hora"
              ? "La hora"
              : r.orden.accion === "clima"
                ? "El clima"
                : r.orden.accion === "negocio"
                  ? "Tus números"
                  : "Alex responde"}
          </h2>
          <p className="asistente-respuesta">{r.respuesta}</p>
          {r.orden.accion === "clima" && (
            <small className="muted">Datos: MET Norway (yr.no)</small>
          )}
          {(r.orden.accion === "general" || r.orden.accion === "negocio") && (
            <small className="muted">
              Respuesta de la inteligencia artificial: puede equivocarse.
              {r.orden.accion === "negocio" &&
                " Revisa las cifras en Ventas antes de decidir."}
            </small>
          )}
        </section>
      )}

      {r?.orden.accion === "recordar" && (
        <section className="panel asistente-confirmar">
          <h2>¿Recordar esto?</h2>
          {soloAdmin}
          <label className="asistente-nota">
            Alex recordará
            <textarea
              value={nota}
              maxLength={300}
              rows={3}
              onChange={(e) => setNota(e.target.value)}
            />
          </label>
          {botonesConfirmar("Recordar", nota.trim().length >= 3)}
        </section>
      )}

      {conversacion.length > 0 && (
        <section className="panel asistente-conversacion">
          <div className="asistente-conversacion-titulo">
            <h2>Conversación</h2>
            <button
              type="button"
              className="boton secundario"
              onClick={nuevaConversacion}
            >
              Nueva conversación
            </button>
          </div>
          <ol>
            {conversacion.map((t, i) => (
              <li key={i} className={"turno-" + t.rol}>
                <b>{t.rol === "persona" ? "Tú" : "Alex"}:</b> {t.texto}
              </li>
            ))}
          </ol>
          <small className="muted">
            Alex usa esta conversación para entender preguntas como «¿y por
            qué?». Se borra al cerrar la página.
          </small>
        </section>
      )}

      <details
        className="panel asistente-memoria"
        onToggle={(e) => {
          if ((e.target as HTMLDetailsElement).open) void cargarRecuerdos();
        }}
      >
        <summary>Lo que Alex recuerda</summary>
        <p className="muted">
          Dile «Alex, recuerda que…» para agregar algo. Lo usa en todas sus
          respuestas.
        </p>
        {avisoMemoria && <p className="aviso">{avisoMemoria}</p>}
        {recuerdos === null ? (
          <p className="muted">Cargando…</p>
        ) : recuerdos.length ? (
          <ul>
            {recuerdos.map((x) => (
              <li key={x.id}>
                <span>{x.texto}</span>
                <button
                  type="button"
                  className="boton secundario"
                  onClick={() => void olvidar(x.id)}
                >
                  Borrar
                </button>
              </li>
            ))}
          </ul>
        ) : (
          !avisoMemoria && <p className="muted">Todavía no recuerda nada.</p>
        )}
      </details>

      {r?.orden.accion === "abono" && (
        <section className="panel asistente-confirmar">
          <h2>¿Registrar un abono?</h2>
          {soloAdmin}
          <fieldset disabled={ocupado || !r.puede_cargar}>
            <legend>
              Cliente{r.orden.cliente ? ` (dijiste «${r.orden.cliente}»)` : ""}
            </legend>
            {r.clientes.length ? (
              r.clientes.map((c) => (
                <label key={c.id} className="asistente-opcion">
                  <input
                    type="radio"
                    name="cliente-abono"
                    checked={clienteId === c.id}
                    onChange={() => setClienteId(c.id)}
                  />
                  <span>{c.nombre}</span>
                  <small className="muted">
                    {c.saldo == null
                      ? ""
                      : Number(c.saldo) > 0
                        ? "Debe " + monto(c.saldo)
                        : "Sin deuda"}
                  </small>
                </label>
              ))
            ) : (
              <p>
                No encontré ese cliente. Dilo de nuevo con nombre y apellido.
              </p>
            )}
          </fieldset>
          <div className="asistente-datos">
            <label>
              Monto USD
              <input
                inputMode="decimal"
                value={importe}
                onChange={(e) => setImporte(e.target.value)}
                placeholder="0,00"
              />
            </label>
            {selectorMetodo}
          </div>
          {botonesConfirmar(
            "Confirmar abono",
            Boolean(cliente && importe.trim()),
          )}
        </section>
      )}

      {r?.orden.accion === "venta" && (
        <section className="panel asistente-confirmar">
          <h2>¿Registrar una venta de contado?</h2>
          {soloAdmin}
          <fieldset disabled={ocupado || !r.puede_cargar}>
            <legend>
              Producto
              {r.orden.producto ? ` (dijiste «${r.orden.producto}»)` : ""}
            </legend>
            {r.productos.length ? (
              r.productos.map((p) => (
                <label key={p.variante_id} className="asistente-opcion">
                  <input
                    type="radio"
                    name="producto-venta"
                    checked={varianteId === p.variante_id}
                    onChange={() => {
                      setVarianteId(p.variante_id);
                      setPrecio(p.precio ?? "");
                    }}
                  />
                  <span>{p.nombre}</span>
                  <strong>
                    {p.precio === null ? "Sin precio" : monto(p.precio)}
                  </strong>
                </label>
              ))
            ) : (
              <p>No encontré ese producto. Dilo de nuevo con otras palabras.</p>
            )}
          </fieldset>
          <div className="asistente-datos">
            <label>
              Cantidad
              <input
                inputMode="decimal"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
              />
            </label>
            <label>
              Precio USD
              <input
                inputMode="decimal"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
              />
            </label>
            {selectorMetodo}
          </div>
          {botonesConfirmar("Confirmar venta", Boolean(producto))}
        </section>
      )}

      {r?.orden.accion === "gasto" && (
        <section className="panel asistente-confirmar">
          <h2>¿Registrar un gasto del negocio?</h2>
          {soloAdmin}
          <div className="asistente-datos">
            <label>
              Monto USD
              <input
                inputMode="decimal"
                value={importe}
                onChange={(e) => setImporte(e.target.value)}
                placeholder="0,00"
              />
            </label>
            {selectorMetodo}
            <label className="asistente-nota">
              En qué fue
              <input
                value={concepto}
                maxLength={120}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder="Ej.: pan, merienda"
              />
            </label>
          </div>
          {botonesConfirmar(
            "Confirmar gasto",
            Boolean(importe.trim() && concepto.trim()),
          )}
        </section>
      )}

      {r?.orden.accion === "desconocido" && (
        <p className="aviso">
          No entendí «{frase}». Puedes pedir la hora, el clima, un precio
          («precio del filtro de aceite del Corolla»), lo que hay en inventario
          («qué bombillos tengo»), la cuenta de un cliente («la cuenta de
          Armando Rujano»), cargar algo a un cliente («carga 2 bombillos H4 a
          Armando Rujano»), un abono («abono de 20 dólares a Armando Rujano»),
          una venta («vendí un filtro de aceite en efectivo») o un gasto («gasto
          de 5 dólares en pan»).
        </p>
      )}
    </div>
  );
}
