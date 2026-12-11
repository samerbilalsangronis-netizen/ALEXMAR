"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { METODOS_PAGO } from "@/lib/pagos";
import { registrarGasto, quitarGasto } from "@/app/gastos-actions";

/** Botón y ventana para anotar un gasto del negocio (pan, limpieza, transporte…). */
export function RegistrarGasto({ tienda }: { tienda: string }) {
  const dialogo = useRef<HTMLDialogElement>(null),
    clave = useRef(""),
    router = useRouter();
  const [ocupado, setOcupado] = useState(false),
    [error, setError] = useState("");
  function abrir() {
    clave.current = crypto.randomUUID();
    setError("");
    dialogo.current?.showModal();
  }
  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      fd = new FormData(form);
    setOcupado(true);
    setError("");
    const r = await registrarGasto({
      id: clave.current,
      monto: String(fd.get("monto") || "")
        .trim()
        .replace(",", "."),
      concepto: String(fd.get("concepto") || ""),
      metodo: String(fd.get("metodo") || "Efectivo"),
    }).catch(() => ({ error: "No se pudo guardar. Intenta de nuevo." }));
    setOcupado(false);
    if (r.error) return setError(r.error);
    form.reset();
    dialogo.current?.close();
    router.refresh();
  }
  return (
    <>
      <button type="button" className="secundario" onClick={abrir}>
        <Plus size={16} /> Registrar gasto
      </button>
      <dialog
        ref={dialogo}
        className="factura-dialogo"
        aria-label="Registrar gasto"
        onCancel={(e) => {
          if (ocupado) e.preventDefault();
        }}
      >
        <h2>Registrar gasto</h2>
        <p>Sale como dinero gastado en {tienda}. No es pago a proveedor.</p>
        <form onSubmit={guardar} className="formulario">
          <label>
            ¿En qué se gastó?
            <input
              name="concepto"
              required
              minLength={2}
              maxLength={200}
              placeholder="Ej. pan para la merienda"
              disabled={ocupado}
            />
          </label>
          <label>
            Monto USD
            <input
              name="monto"
              inputMode="decimal"
              required
              disabled={ocupado}
            />
          </label>
          <label>
            Con qué se pagó
            <select name="metodo" defaultValue="Efectivo" disabled={ocupado}>
              {METODOS_PAGO.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          {error && (
            <p className="aviso" role="alert">
              {error}
            </p>
          )}
          <div className="acciones">
            <button
              type="button"
              className="secundario"
              disabled={ocupado}
              onClick={() => dialogo.current?.close()}
            >
              Volver
            </button>
            <button disabled={ocupado}>
              {ocupado ? "Guardando…" : "Guardar gasto"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function QuitarGasto({
  id,
  concepto,
}: {
  id: string;
  concepto: string;
}) {
  const router = useRouter();
  const [paso, setPaso] = useState<"" | "confirmar" | "ocupado">(""),
    [error, setError] = useState("");
  if (paso === "")
    return (
      <button
        type="button"
        className="icono ventas-quitar"
        aria-label={"Quitar gasto " + concepto}
        title="Quitar gasto registrado por error"
        onClick={() => setPaso("confirmar")}
      >
        <Trash2 size={15} />
      </button>
    );
  return (
    <span className="ventas-quitar-confirmar">
      <button
        type="button"
        className="peligro"
        disabled={paso === "ocupado"}
        onClick={async () => {
          setPaso("ocupado");
          const r = await quitarGasto(id).catch(() => ({
            error: "No se pudo quitar.",
          }));
          if (r.error) {
            setError(r.error);
            setPaso("confirmar");
            return;
          }
          router.refresh();
        }}
      >
        Quitar
      </button>
      <button type="button" className="secundario" onClick={() => setPaso("")}>
        No
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  );
}
