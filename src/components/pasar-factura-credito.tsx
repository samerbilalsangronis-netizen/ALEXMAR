"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import DecimalBase from "decimal.js";
import { monto } from "@/lib/formatos";
import { METODOS_PAGO } from "@/lib/pagos";
import { Busqueda, type ResultadoVenta } from "./editor-venta";
import type { Venta } from "@/lib/ventas";
const Decimal = DecimalBase.clone({ precision: 128 });
export function PasarFacturaCredito({ venta }: { venta: Venta }) {
  const dialog = useRef<HTMLDialogElement>(null),
    intento = useRef<{ firma: string; clave: string } | null>(null),
    enviando = useRef(false),
    router = useRouter();
  const [nuevo, setNuevo] = useState(true),
    [cliente, setCliente] = useState<ResultadoVenta | null>(null),
    [abono, setAbono] = useState("0"),
    [metodo, setMetodo] = useState("Efectivo"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revisar, setRevisar] = useState<Record<string, unknown> | null>(null);
  function abrir() {
    setError("");
    setRevisar(null);
    dialog.current?.showModal();
  }
  function preparar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget),
      real = abono.trim().replace(",", ".");
    if (
      !/^[0-9]{1,16}(\.[0-9]{1,84})?$/.test(real) ||
      new Decimal(real).gte(venta.total)
    ) {
      setError("El abono real debe estar entre 0 y un importe menor al total.");
      return;
    }
    if (!nuevo && !cliente) {
      setError("Selecciona el cliente que recibirá la cuenta.");
      return;
    }
    setRevisar({
      id: venta.id,
      version: venta.version,
      cliente_id: nuevo ? null : cliente!.id,
      cliente: nuevo
        ? Object.fromEntries(
            ["nombre", "documento", "telefono", "direccion"].map((k) => [
              k,
              String(f.get(k) || "").trim(),
            ]),
          )
        : null,
      abono_real: real,
      metodo_real: new Decimal(real).gt(0) ? metodo : "",
      motivo: String(f.get("motivo") || "").trim(),
      confirmado: true,
    });
  }
  async function confirmar() {
    if (!revisar || enviando.current) return;
    enviando.current = true;
    setBusy(true);
    setError("");
    try {
      const firma = JSON.stringify(revisar);
      if (intento.current?.firma !== firma)
        intento.current = { firma, clave: crypto.randomUUID() };
      const r = await fetch("/api/facturacion/credito", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...revisar, clave: intento.current!.clave }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo cambiar la factura.");
      dialog.current?.close();
      router.push("/facturacion/" + venta.id + "?guardado=1");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cambiar.");
      setRevisar(null);
    } finally {
      enviando.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="secundario" onClick={abrir}>
        Pasar a crédito
      </button>
      <dialog
        ref={dialog}
        className="factura-dialogo correccion-abono"
        aria-label="Pasar factura a crédito"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>Pasar a crédito</h2>
        <p>
          Conserva esta factura, su número y productos. No vuelve a descontar
          inventario. Total: <strong>{monto(venta.total)}</strong>.
        </p>
        <form
          onSubmit={preparar}
          className="formulario"
          style={revisar ? { display: "none" } : undefined}
        >
          <fieldset className="ancho-completo" disabled={busy || !!revisar}>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={nuevo}
                onChange={(e) => setNuevo(e.target.checked)}
              />
              Crear cliente nuevo
            </label>
            {nuevo ? (
              <div className="formulario">
                {(
                  [
                    ["nombre", "Nombre del cliente"],
                    ["documento", "Cédula / RIF"],
                    ["telefono", "Teléfono"],
                    ["direccion", "Dirección"],
                  ] as const
                ).map(([k, t]) => (
                  <label key={k}>
                    {t}
                    <input
                      name={k}
                      required={k === "nombre"}
                      minLength={k === "nombre" ? 2 : undefined}
                      maxLength={
                        k === "nombre" ? 200 : k === "direccion" ? 1000 : 100
                      }
                    />
                  </label>
                ))}
              </div>
            ) : (
              <>
                <Busqueda tipo="clientes" elegir={setCliente} />
                {cliente && (
                  <p>
                    Cuenta seleccionada: <strong>{cliente.nombre}</strong>
                  </p>
                )}
              </>
            )}
            <label>
              Abono recibido realmente USD
              <input
                inputMode="decimal"
                value={abono}
                required
                onChange={(e) => setAbono(e.target.value)}
              />
            </label>
            <small>
              Escribe 0 si no pagó nada. El cobro de contado anterior se
              compensará; no se envía ni devuelve dinero.
            </small>
            <label>
              Método del abono real
              <select
                aria-label="Método del abono real"
                value={metodo}
                onChange={(e) => setMetodo(e.target.value)}
              >
                {METODOS_PAGO.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              Motivo del cambio
              <textarea
                name="motivo"
                required
                minLength={5}
                maxLength={1000}
                defaultValue="Se registró de contado por error; corresponde a una cuenta a crédito."
              />
            </label>
            <label className="checkbox">
              <input type="checkbox" required />
              Confirmo que el cobro de contado registrado fue un error y que el
              abono real indicado es correcto.
            </label>
          </fieldset>
          {!revisar && <button>Revisar cambio a crédito</button>}
        </form>
        {revisar && (
          <section className="panel">
            <p>
              Cliente:{" "}
              <strong>
                {nuevo
                  ? String((revisar.cliente as Record<string, string>).nombre)
                  : cliente?.nombre}
              </strong>
            </p>
            <p>
              Abono real: {monto(revisar.abono_real)} · Quedará debiendo{" "}
              <strong>
                {monto(
                  new Decimal(venta.total)
                    .minus(String(revisar.abono_real))
                    .toFixed(),
                )}
              </strong>
              .
            </p>
            <div className="acciones">
              <button
                type="button"
                className="secundario"
                disabled={busy}
                onClick={() => setRevisar(null)}
              >
                Volver a editar
              </button>
              <button type="button" disabled={busy} onClick={confirmar}>
                {busy ? "Guardando…" : "Confirmar y pasar a crédito"}
              </button>
            </div>
          </section>
        )}
        {error && (
          <p className="aviso" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          className="secundario"
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          Cerrar
        </button>
      </dialog>
    </>
  );
}
