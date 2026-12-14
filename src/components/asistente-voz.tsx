"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Radio, Send } from "lucide-react";
import {
  frasePrecio,
  fraseSaldo,
  respuestaVoz,
  textoTrasPalabra,
  type Orden,
} from "@/lib/asistente";
import { filasALineas } from "@/lib/venta-rapida";
import { monto } from "@/lib/formatos";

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

function hablar(texto: string) {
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
    [hecho, setHecho] = useState<{ texto: string; cliente: string } | null>(
      null,
    ),
    [r, setR] = useState<Respuesta | null>(null),
    [clienteId, setClienteId] = useState(""),
    [varianteId, setVarianteId] = useState(""),
    [cantidad, setCantidad] = useState("1"),
    [precio, setPrecio] = useState(""),
    [nota, setNota] = useState("");
  const rec = useRef<Reconocedor | null>(null),
    siempreRef = useRef(false),
    esperaOrden = useRef(0),
    pendiente = useRef<Respuesta | null>(null),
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
    setFrase(t);
    setError("");
    setHecho(null);
    setOcupado(true);
    try {
      const res = await fetch("/api/asistente", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ frase: t }),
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
      pendiente.current = resp.orden.accion === "cargar" ? resp : null;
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
      } else if (resp.orden.accion === "cuenta")
        hablar(
          c
            ? fraseSaldo(c.nombre, c.saldo ?? null)
            : "No encontré ese cliente.",
        );
      else
        hablar(
          "No entendí. Puedes pedir un precio, la cuenta de un cliente o cargar algo a un cliente.",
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

  async function confirmar() {
    if (!r || !producto || !cliente || ocupado) return;
    setError("");
    setOcupado(true);
    try {
      const lineas = filasALineas([
        {
          clave: "1",
          cantidad,
          descripcion: producto.nombre,
          precio,
          variante_id: producto.variante_id,
          tipo: "producto",
        },
      ]).map((l) =>
        nota.trim() ? { ...l, seccion: nota.trim().slice(0, 120) } : l,
      );
      const res = await fetch("/api/facturacion/rapida", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: crypto.randomUUID(),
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
          }),
        }),
        d = await res.json();
      if (!res.ok) throw new Error(d.error || "No se pudo cargar.");
      setHecho({
        texto: `Listo: ${cantidad} × ${producto.nombre} cargado a ${cliente.nombre}.`,
        cliente: cliente.id,
      });
      hablar(`Listo, cargado a ${cliente.nombre}.`);
      setR(null);
      pendiente.current = null;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar.");
    } finally {
      setOcupado(false);
    }
  }
  function cancelar() {
    setR(null);
    pendiente.current = null;
    hablar("Cancelado.");
  }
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
          <Link href={"/clientes/" + hecho.cliente}>Ver cuenta</Link>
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

      {r?.orden.accion === "desconocido" && (
        <p className="aviso">
          No entendí «{frase}». Puedes pedir un precio («precio del filtro de
          aceite del Corolla»), lo que hay en inventario («qué bombillos
          tengo»), la cuenta de un cliente («la cuenta de Armando Rujano») o
          cargar algo a un cliente («carga 2 bombillos H4 a Armando Rujano»).
        </p>
      )}
    </div>
  );
}
