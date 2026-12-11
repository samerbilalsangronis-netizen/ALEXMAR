"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import type { AbonoEditable } from "@/lib/abonos";
import { CorregirAbonoCliente } from "./corregir-abono-cliente";

/** Lápiz que aparece al pasar el mouse por una fila de abono: abre "Corregir abono". */
export function LapizAbono({
  clienteId,
  filaId,
}: {
  clienteId: string;
  filaId: string;
}) {
  const [abono, setAbono] = useState<AbonoEditable | null>(null),
    [cargando, setCargando] = useState(false),
    [error, setError] = useState("");
  async function abrir() {
    if (cargando) return;
    setCargando(true);
    setError("");
    try {
      const r = await fetch(
        "/api/clientes/abonos/fila?" +
          new URLSearchParams({ cliente: clienteId, fila: filaId }),
        { cache: "no-store" },
      );
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo abrir el abono.");
      setAbono(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo abrir el abono.");
    } finally {
      setCargando(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="lapiz-fila"
        aria-label="Editar abono"
        title="Editar abono"
        disabled={cargando}
        onClick={abrir}
      >
        <Pencil size={14} aria-hidden="true" />
      </button>
      {error && (
        <small className="aviso-lapiz" role="alert">
          {error}
        </small>
      )}
      {abono && (
        <CorregirAbonoCliente
          abono={abono}
          abrirAlMontar
          alCerrar={() => setAbono(null)}
        />
      )}
    </>
  );
}
