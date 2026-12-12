"use client";
import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { PackagePlus, ShoppingCart } from "lucide-react";
import { cantidad, monto } from "@/lib/formatos";
import type { ResultadoVenta } from "./editor-venta";

/** Buscador principal de Ventas: elegir un producto abre una venta nueva con él. */
export function VenderRapido({ tienda }: { tienda: string }) {
  const [q, setQ] = useState(""),
    [opciones, setOpciones] = useState<ResultadoVenta[]>([]),
    [abierto, setAbierto] = useState(false),
    [error, setError] = useState(""),
    [buscando, setBuscando] = useState(false);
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
                onClick={() =>
                  router.push(
                    "/facturacion/nueva?" +
                      new URLSearchParams({ nombre: q.trim().slice(0, 200) }),
                  )
                }
              >
                <span>
                  <PackagePlus size={16} aria-hidden="true" />{" "}
                  <strong>
                    Vender «{q.trim()}» aunque no esté en el inventario
                  </strong>
                  <small>
                    Queda en «Productos por revisar» para agregarlo o unirlo
                    después.
                  </small>
                </span>
              </button>
            )}
          </>
        </div>
      )}
    </div>
  );
}
