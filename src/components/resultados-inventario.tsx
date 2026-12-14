"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Paginacion, Vacio } from "./comunes";
import { monto, cantidad, type Pagina, type Producto } from "../lib/formatos";
import { claveLista } from "../lib/lista-inventario";
import { EliminarProducto } from "./eliminar-producto";

type Datos = Pagina<Producto & { aproximado: boolean }>;

/**
 * Lista de productos del inventario. Al escribir en el buscador solo se pide
 * esta lista (API) y se muestra al momento; el resto de la pantalla (menús,
 * conteos, enlaces) se pone al día después en segundo plano, sin parpadeos.
 */
export function ResultadosInventario({
  inicial,
  clave: claveServidor,
  eliminar,
}: {
  inicial: Datos;
  clave: string;
  /** Solo administrador: muestra «Eliminar» en los productos pendientes de precio. */
  eliminar?: (id: string) => Promise<{ error?: string }>;
}) {
  const busqueda = useSearchParams();
  const router = useRouter();
  const clave = claveLista(busqueda);
  const [propia, setPropia] = useState<{ clave: string; datos: Datos } | null>(
    null,
  );
  const [error, setError] = useState("");
  const [, transicion] = useTransition();
  const ultima = useRef(clave);
  ultima.current = clave;
  const coincideServidor = clave === claveServidor;
  useEffect(() => {
    if (coincideServidor) return;
    const control = new AbortController();
    setError("");
    fetch("/api/inventario/productos?" + clave, {
      signal: control.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        const cuerpo = await r.json();
        if (!r.ok) throw new Error(cuerpo.error || "No se pudo buscar.");
        if (ultima.current !== clave) return;
        setPropia({ clave, datos: cuerpo });
        // Menús, conteos y enlaces se actualizan detrás, sin bloquear la lista.
        transicion(() => router.refresh());
      })
      .catch((e) => {
        if (control.signal.aborted) return;
        setError(e instanceof Error ? e.message : "No se pudo buscar.");
      });
    return () => control.abort();
  }, [clave, coincideServidor, router]);
  const d = coincideServidor
    ? inicial
    : propia?.clave === clave
      ? propia.datos
      : (propia?.datos ?? inicial);
  const buscando = !coincideServidor && propia?.clave !== clave && !error;
  const parametros = Object.fromEntries(new URLSearchParams(clave).entries());
  const [eliminados, setEliminados] = useState<string[]>([]);
  const filas = d.filas.filter((a) => !eliminados.includes(a.id));
  // Solo en los productos pendientes de precio.
  const eliminable = (a: Producto) => Boolean(eliminar) && a.precio === null;
  delete parametros.pagina;
  return (
    <>
      {error && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
      <div className="encabezado-lista" aria-busy={buscando}>
        <h2>
          Catálogo <span>{d.total}</span>
        </h2>
        <span className="muted">Moneda de precios: USD</span>
      </div>
      {filas.length === 0 ? (
        <Vacio texto="No hay productos para esta búsqueda" />
      ) : (
        <div className="productos">
          {filas.map((a) => {
            const tarjeta = (
              <Link
                className="producto"
                key={a.id}
                href={
                  "/inventario/" + a.id + "?volver=" + encodeURIComponent(clave)
                }
              >
                <div className="producto-superior">
                  <span className="etiqueta">
                    {a.categoria || "SIN CATEGORÍA"}
                  </span>
                  <span
                    className={
                      "estado " +
                      (Number(a.disponible) <= 0
                        ? "rojo"
                        : Number(a.disponible) < Number(a.minimo)
                          ? "ambar"
                          : "verde")
                    }
                  >
                    {Number(a.disponible) <= 0
                      ? "Agotado"
                      : Number(a.disponible) < Number(a.minimo)
                        ? "Bajo mínimo"
                        : "Disponible"}
                  </span>
                </div>
                <h3>{a.nombre}</h3>
                <p className="compatibilidad">
                  {a.vehiculos?.join(" · ") ||
                    a.compatibilidad ||
                    "Vehículo por identificar"}
                </p>
                {a.referencia && (
                  <small>
                    Ref. {a.referencia} · {a.marca}
                  </small>
                )}
                {a.aproximado && (
                  <small className="ambar">Coincidencia aproximada</small>
                )}
                <div className="producto-precio">
                  <strong className={a.precio === null ? "pendiente" : ""}>
                    {monto(a.precio)}
                  </strong>
                  <span>
                    <b>{cantidad(a.disponible)}</b> disponibles
                  </span>
                </div>
                <div className="producto-pie">
                  <span>
                    Físicas {cantidad(a.fisico)} · Reservadas{" "}
                    {cantidad(a.reservado)}
                  </span>
                  <span>{a.ubicacion || "Sin ubicación"}</span>
                </div>
              </Link>
            );
            return eliminable(a) ? (
              <div className="producto-tarjeta" key={a.id}>
                {tarjeta}
                <EliminarProducto
                  id={a.id}
                  nombre={a.nombre}
                  eliminar={eliminar!}
                  alEliminar={() => {
                    setEliminados((x) => [...x, a.id]);
                    transicion(() => router.refresh());
                  }}
                />
              </div>
            ) : (
              tarjeta
            );
          })}
        </div>
      )}
      <Paginacion {...d} ruta="/inventario" parametros={parametros} />
    </>
  );
}
