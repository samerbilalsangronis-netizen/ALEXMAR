"use client";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

/** Botón «Eliminar» con confirmación en línea. El producto va a la papelera. */
export function EliminarProducto({
  id,
  nombre,
  eliminar,
  alEliminar,
}: {
  id: string;
  nombre: string;
  /** Acción del servidor que envía el producto a la papelera. */
  eliminar: (id: string) => Promise<{ error?: string }>;
  alEliminar: () => void;
}) {
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState("");
  const [pendiente, iniciar] = useTransition();
  if (!confirmar)
    return (
      <div className="eliminar-producto">
        <button
          type="button"
          className="secundario peligro"
          aria-label={"Eliminar " + nombre}
          onClick={() => setConfirmar(true)}
        >
          <Trash2 size={14} aria-hidden="true" /> Eliminar
        </button>
      </div>
    );
  return (
    <div className="eliminar-producto confirmar" role="group">
      <p>¿Eliminar del inventario? Podrás recuperarlo en la papelera.</p>
      <div>
        <button
          type="button"
          className="secundario"
          disabled={pendiente}
          onClick={() => {
            setConfirmar(false);
            setError("");
          }}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="peligro"
          disabled={pendiente}
          onClick={() =>
            iniciar(async () => {
              const r = await eliminar(id);
              if (r.error) setError(r.error);
              else alEliminar();
            })
          }
        >
          {pendiente ? "Eliminando…" : "Sí, eliminar"}
        </button>
      </div>
      {error && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
