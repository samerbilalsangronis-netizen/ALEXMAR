"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PackagePlus, ShoppingCart } from "lucide-react";
import { cantidad, monto } from "@/lib/formatos";
import { guardarGestion } from "@/lib/gestion-cliente";
import type { ResultadoVenta } from "./editor-venta";

/** Buscador principal de Ventas: elegir un producto abre una venta nueva con él. */
export function VenderRapido({ tienda }: { tienda: string }) {
  const [q, setQ] = useState(""),
    [opciones, setOpciones] = useState<ResultadoVenta[]>([]),
    [abierto, setAbierto] = useState(false),
    [error, setError] = useState(""),
    [buscando, setBuscando] = useState(false),
    [nuevo, setNuevo] = useState(false);
  const router = useRouter(),
    id = useId();
  useEffect(() => {
    if (!q.trim()) {
      setOpciones([]);
      return;
    }
    const c = new AbortController();
    setBuscando(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(
          "/api/facturacion/buscar?" +
            new URLSearchParams({ tipo: "productos", q, pagina: "1" }),
          { signal: c.signal },
        );
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "No se pudo buscar.");
        setOpciones(d.filas.slice(0, 8));
        setError("");
        setBuscando(false);
      } catch (e) {
        if (!c.signal.aborted)
          setError(e instanceof Error ? e.message : "No se pudo buscar.");
        if (!c.signal.aborted) setBuscando(false);
      }
    }, 160);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [q]);
  const vender = (r: ResultadoVenta) =>
    router.push("/facturacion/nueva?producto=" + r.id);
  return (
    <div
      className="vender-rapido"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false);
      }}
    >
      <ShoppingCart size={18} aria-hidden="true" />
      <input
        role="combobox"
        aria-label="Vender un producto"
        aria-expanded={abierto && q.trim() !== ""}
        aria-controls={id}
        placeholder={"Vender: escribe el producto (ej. goma de puerta)"}
        value={q}
        autoComplete="off"
        onFocus={() => setAbierto(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setAbierto(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && opciones[0]) {
            e.preventDefault();
            vender(opciones[0]);
          }
          if (e.key === "Escape") setAbierto(false);
        }}
      />
      {abierto && q.trim() !== "" && (
        <div className="vender-opciones" id={id} role="listbox">
          {nuevo ? (
            <AgregarAlInventario
              nombre={q.trim()}
              tienda={tienda}
              cancelar={() => setNuevo(false)}
              listo={(producto) =>
                router.push("/facturacion/nueva?producto=" + producto)
              }
            />
          ) : (
            <>
              {error && <p className="aviso">{error}</p>}
              {!error && buscando && opciones.length === 0 && (
                <p className="muted">Buscando…</p>
              )}
              {!error && !buscando && opciones.length === 0 && (
                <p className="muted">No está en el inventario.</p>
              )}
              {opciones.map((r) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  key={r.id}
                  onClick={() => vender(r)}
                >
                  <span>
                    <strong>{r.nombre}</strong>
                    <small>
                      Hay {cantidad(r.disponible ?? "0")} en {tienda}
                    </small>
                  </span>
                  <span>{r.precio ? monto(r.precio) : "Sin precio"}</span>
                </button>
              ))}
              {!buscando && (
                <button
                  type="button"
                  className="vender-nuevo"
                  onClick={() => setNuevo(true)}
                >
                  <span>
                    <PackagePlus size={16} aria-hidden="true" />{" "}
                    <strong>Agregar «{q.trim()}» al inventario y venderlo</strong>
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Alta rápida: crea el producto, carga lo que hay en la tienda y abre la venta con él. */
function AgregarAlInventario({
  nombre,
  tienda,
  cancelar,
  listo,
}: {
  nombre: string;
  tienda: string;
  cancelar: () => void;
  listo: (producto: string) => void;
}) {
  const [ocupado, setOcupado] = useState(false),
    [error, setError] = useState("");
  // Mismas claves si se reintenta tras un error: no se crea el producto dos veces.
  const claves = useRef({
    producto: crypto.randomUUID(),
    existencia: crypto.randomUUID(),
  });
  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setOcupado(true);
    setError("");
    try {
      const f = new FormData(e.currentTarget),
        hay = String(f.get("cantidad") || "0").trim().replace(",", ".");
      const r = await fetch("/api/facturacion/producto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: claves.current.producto,
          nombre: String(f.get("nombre") || "").trim(),
          precio: String(f.get("precio") || "").trim().replace(",", "."),
          referencia: "",
          categoria: "",
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo crear el producto.");
      if (Number(hay) > 0)
        await guardarGestion("mover_existencia", {
          id: d.id,
          tipo: "entrada",
          cantidad: hay,
          motivo: "Producto nuevo agregado desde Ventas",
          clave: claves.current.existencia,
        });
      listo(d.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      setOcupado(false);
    }
  }
  return (
    <form
      className="vender-alta"
      aria-label="Agregar producto al inventario"
      onSubmit={guardar}
    >
      <strong>Nuevo producto en el inventario</strong>
      <label>
        Nombre
        <input
          name="nombre"
          defaultValue={nombre}
          required
          minLength={2}
          maxLength={200}
        />
      </label>
      <div className="vender-alta-fila">
        <label>
          Precio USD
          <input name="precio" inputMode="decimal" required autoFocus />
        </label>
        <label>
          Cuántas tienes en {tienda}
          <input
            name="cantidad"
            inputMode="decimal"
            defaultValue="1"
            required
          />
        </label>
      </div>
      {error && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
      <div className="acciones">
        <button
          type="button"
          className="secundario"
          onClick={cancelar}
          disabled={ocupado}
        >
          Cancelar
        </button>
        <button disabled={ocupado}>
          {ocupado ? "Guardando…" : "Guardar y vender"}
        </button>
      </div>
    </form>
  );
}
