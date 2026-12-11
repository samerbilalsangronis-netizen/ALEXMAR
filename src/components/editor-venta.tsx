"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import { monto, cantidad } from "@/lib/formatos";
export type ResultadoVenta = {
  id: string;
  variante_id?: string;
  nombre: string;
  documento?: string;
  precio?: string | null;
  disponible?: string;
};
type Resultados = { filas: ResultadoVenta[]; paginas: number };
export function Busqueda({
  tipo,
  elegir,
  inicial,
  permitirSinPrecio = false,
}: {
  tipo: "clientes" | "productos";
  elegir: (r: ResultadoVenta) => void;
  inicial?: Resultados;
  permitirSinPrecio?: boolean;
}) {
  const id = useId(),
    [q, setQ] = useState(""),
    [pagina, setPagina] = useState(1),
    [d, setD] = useState<Resultados | null>(inicial || null),
    [error, setError] = useState(""),
    [abierto, setAbierto] = useState(false),
    [indice, setIndice] = useState(-1),
    [cargando, setCargando] = useState(false);
  const cache = useRef(
    new Map<string, Resultados>(inicial ? [["|1", inicial]] : []),
  );
  useEffect(() => {
    const clave = q + "|" + pagina,
      cached = cache.current.get(clave);
    let vigente = true;
    if (cached) {
      setD(cached);
      setCargando(false);
      setError("");
      return;
    }
    const c = new AbortController();
    setCargando(true);
    setError("");
    const t = setTimeout(async () => {
      try {
        const r = await fetch(
          "/api/facturacion/buscar?" +
            new URLSearchParams({ tipo, q, pagina: String(pagina) }),
          { signal: c.signal },
        );
        const valor = await r.json();
        if (!r.ok) throw new Error(valor.error || "No se pudo buscar.");
        if (vigente) {
          if (cache.current.size >= 30)
            cache.current.delete(cache.current.keys().next().value!);
          cache.current.set(clave, valor);
          setD(valor);
          setIndice(-1);
        }
      } catch (e) {
        if (vigente) {
          setError(e instanceof Error ? e.message : "No se pudo buscar.");
          setD(null);
        }
      } finally {
        if (vigente) setCargando(false);
      }
    }, 140);
    return () => {
      vigente = false;
      clearTimeout(t);
      c.abort();
    };
  }, [q, pagina, tipo]);
  const seleccionar = (r: ResultadoVenta) => {
    if (tipo === "productos" && r.precio == null && !permitirSinPrecio) return;
    elegir(r);
    setAbierto(false);
    setQ("");
    setPagina(1);
    setIndice(-1);
  };
  return (
    <div
      className="factura-combobox"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false);
      }}
    >
      <label htmlFor={id}>
        {tipo === "clientes" ? "Buscar cliente" : "Añadir producto"}
      </label>
      <div className="factura-buscador">
        <Search size={17} aria-hidden="true" />
        <input
          id={id}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={abierto}
          aria-controls={id + "-lista"}
          aria-activedescendant={
            abierto && indice >= 0 ? id + "-" + indice : undefined
          }
          placeholder={
            tipo === "clientes"
              ? "Nombre, cédula / RIF o teléfono"
              : "Escribe las primeras letras: filtro Toyota…"
          }
          value={q}
          onFocus={() => setAbierto(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setPagina(1);
            setIndice(-1);
            setAbierto(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setAbierto(false);
              return;
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setAbierto(true);
              setIndice((i) =>
                Math.max(
                  0,
                  Math.min(
                    (d?.filas.length || 1) - 1,
                    i + (e.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (abierto && !cargando && indice >= 0 && d?.filas[indice])
                seleccionar(d.filas[indice]);
              else setAbierto(true);
            }
          }}
        />
      </div>
      {abierto && (
        <div className="factura-sugerencias">
          {cargando && <p role="status">Buscando…</p>}
          {error && <p role="alert">{error}</p>}
          <div
            id={id + "-lista"}
            role="listbox"
            aria-label={
              tipo === "clientes"
                ? "Clientes encontrados"
                : "Productos encontrados"
            }
            aria-busy={cargando}
          >
            {d?.filas.map((r, i) => (
              <button
                id={id + "-" + i}
                key={r.variante_id || r.id}
                role="option"
                aria-selected={i === indice}
                type="button"
                disabled={
                  cargando ||
                  (tipo === "productos" &&
                    r.precio == null &&
                    !permitirSinPrecio)
                }
                className={i === indice ? "seleccionado" : ""}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => seleccionar(r)}
              >
                <span>
                  <strong>{r.nombre}</strong>
                  <small>
                    {tipo === "clientes"
                      ? r.documento || "Sin documento"
                      : cantidad(r.disponible) + " disponibles"}
                  </small>
                </span>
                <b>
                  {tipo === "productos"
                    ? r.precio == null && permitirSinPrecio
                      ? "Definir precio"
                      : monto(r.precio)
                    : "Seleccionar"}
                </b>
              </button>
            ))}
          </div>
          {!cargando && d?.filas.length === 0 && (
            <p>No hay coincidencias. Prueba con menos palabras.</p>
          )}
          {d && d.paginas > 1 && (
            <div className="acciones">
              <button
                type="button"
                className="secundario"
                disabled={pagina === 1 || cargando}
                onClick={() => setPagina((p) => p - 1)}
              >
                Anterior
              </button>
              <small>
                Página {pagina} de {d.paginas}
              </small>
              <button
                type="button"
                className="secundario"
                disabled={pagina >= d.paginas || cargando}
                onClick={() => setPagina((p) => p + 1)}
              >
                Siguiente
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
