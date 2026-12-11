"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Minus, ArrowLeftRight } from "lucide-react";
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
  function abrir(t: string) {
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
        : "Pasar a " + otra.nombre;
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
      <div className="acciones no-imprimir">
        <button
          className="secundario"
          disabled={busy}
          onClick={() => abrir("entrada")}
        >
          <Plus size={17} />
          Agregar unidades
        </button>
        <button
          className="secundario"
          disabled={busy}
          onClick={() => abrir("salida")}
        >
          <Minus size={17} />
          Retirar unidades
        </button>
        <button
          className="secundario"
          disabled={busy}
          onClick={() => abrir("traslado")}
        >
          <ArrowLeftRight size={17} />
          Pasar a {otra.nombre}
        </button>
      </div>
      <dialog
        ref={dialog}
        className="factura-dialogo"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        aria-label={titulo}
      >
        <h2>{titulo}</h2>
        {tipo === "traslado" ? (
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
      </dialog>
    </>
  );
}
