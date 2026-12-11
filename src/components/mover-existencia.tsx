"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Minus,
  ArrowLeftRight,
  ClipboardCheck,
  PackageOpen,
} from "lucide-react";
import { ajustarStock } from "@/app/actions";
import { guardarGestion } from "@/lib/gestion-cliente";
import { TIENDAS, nombreTienda } from "@/lib/tiendas";
export function MoverExistencia({
  id,
  tienda = "tovar",
}: {
  id: string;
  tienda?: string;
}) {
  const otra = TIENDAS.find((t) => t.id !== tienda)!;
  const [tipo, setTipo] = useState("entrada"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    clave = useRef(""),
    router = useRouter();
  function abrir(t = "entrada") {
    setTipo(t);
    setError("");
    clave.current = crypto.randomUUID();
    dialog.current?.showModal();
  }
  const titulo =
    tipo === "entrada"
      ? "Agregar unidades"
      : tipo === "salida"
        ? "Retirar unidades"
        : tipo === "conteo"
          ? "Ajustar por conteo"
          : "Pasar a " + otra.nombre;
  const opciones = [
    ["entrada", "Agregar", Plus],
    ["salida", "Retirar", Minus],
    ["conteo", "Ajustar por conteo", ClipboardCheck],
    ["traslado", "Pasar a " + otra.nombre, ArrowLeftRight],
  ] as const;
  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      const p = Object.fromEntries(new FormData(form));
      if (tipo === "traslado")
        await guardarGestion("pasar_mercancia", {
          cantidad: String(p.cantidad).replace(",", "."),
          id,
          destino: otra.id,
          clave: clave.current,
        });
      else
        await guardarGestion("mover_existencia", {
          ...p,
          cantidad: String(p.cantidad).replace(",", "."),
          id,
          tipo,
          clave: clave.current,
        });
      form.reset();
      dialog.current?.close();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="secundario no-imprimir"
        disabled={busy}
        onClick={() => abrir()}
      >
        <PackageOpen size={17} />
        Cambiar existencia
      </button>
      <dialog
        ref={dialog}
        className="factura-dialogo"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        aria-label="Cambiar existencia"
      >
        <h2>Cambiar existencia</h2>
        <div
          className="opciones-existencia"
          role="radiogroup"
          aria-label="Qué quieres hacer"
        >
          {opciones.map(([valor, texto, Icono]) => (
            <button
              key={valor}
              type="button"
              role="radio"
              aria-checked={tipo === valor}
              className={tipo === valor ? "" : "secundario"}
              disabled={busy}
              onClick={() => {
                setTipo(valor);
                setError("");
              }}
            >
              <Icono size={16} aria-hidden="true" />
              {texto}
            </button>
          ))}
        </div>
        {tipo === "conteo" ? (
          <p>
            Escribe cuántas unidades contaste en {nombreTienda(tienda)}. El
            sistema registra la diferencia como movimiento trazable.
          </p>
        ) : tipo === "traslado" ? (
          <p>
            Las unidades salen de {nombreTienda(tienda)} y entran en{" "}
            {otra.nombre}. No cuenta como venta.
          </p>
        ) : (
          <p>
            Indica cuántas unidades entran o salen de {nombreTienda(tienda)}. El
            movimiento conservará fecha, responsable y motivo.
          </p>
        )}
        {tipo === "salida" && (
          <p>
            Para una venta, usa «Registrar venta» y se contabilizará también en
            rendimiento.
          </p>
        )}
        {tipo === "conteo" ? (
          <form action={ajustarStock} className="formulario">
            <input name="id" value={id} type="hidden" />
            <input name="clave" value={clave.current} type="hidden" />
            <label>
              Unidades contadas en {nombreTienda(tienda)}
              <input name="contado" inputMode="decimal" required />
            </label>
            <label>
              Motivo
              <input name="motivo" required minLength={5} maxLength={1000} />
            </label>
            <div className="acciones">
              <button
                type="button"
                className="secundario"
                onClick={() => dialog.current?.close()}
              >
                Volver
              </button>
              <button>Registrar ajuste</button>
            </div>
          </form>
        ) : (
          <form onSubmit={guardar} className="formulario">
            <label>
              Cantidad
              <input
                name="cantidad"
                inputMode="decimal"
                required
                disabled={busy}
              />
            </label>
            {tipo !== "traslado" && (
              <label>
                Motivo
                <input
                  name="motivo"
                  minLength={5}
                  maxLength={1000}
                  required
                  disabled={busy}
                />
              </label>
            )}
            {error && (
              <p className="aviso" role="alert">
                {error}
              </p>
            )}
            <div className="acciones">
              <button
                type="button"
                disabled={busy}
                className="secundario"
                onClick={() => dialog.current?.close()}
              >
                Volver
              </button>
              <button disabled={busy}>
                {busy
                  ? "Guardando…"
                  : tipo === "traslado"
                    ? "Pasar mercancía"
                    : "Registrar movimiento"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
