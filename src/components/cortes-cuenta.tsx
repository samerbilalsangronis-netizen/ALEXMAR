"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

async function enviar(cuerpo: Record<string, unknown>) {
  const r = await fetch("/api/clientes/cortes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "No se pudo completar.");
}

/** Botón "Limpiar cuenta": solo se muestra con saldo 0. Pide confirmación. */
export function LimpiarCuenta({ clienteId }: { clienteId: string }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const clave = useRef<string | null>(null);
  async function limpiar() {
    setOcupado(true);
    setError("");
    try {
      clave.current ||= crypto.randomUUID();
      await enviar({
        accion: "limpiar",
        id: clave.current,
        cliente_id: clienteId,
      });
      clave.current = null;
      setConfirmando(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo limpiar.");
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="limpiar-cuenta">
      {error && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
      {!confirmando ? (
        <button
          type="button"
          className="secundario"
          onClick={() => setConfirmando(true)}
        >
          Limpiar cuenta
        </button>
      ) : (
        <div className="factura-confirmar-cobro">
          <p>
            La cuenta está pagada. La hoja quedará en blanco y todo lo anterior
            se guardará en la pestaña <strong>Cuentas anteriores</strong>.
          </p>
          <div className="acciones">
            <button
              type="button"
              className="secundario"
              disabled={ocupado}
              onClick={() => setConfirmando(false)}
            >
              Volver
            </button>
            <button type="button" disabled={ocupado} onClick={limpiar}>
              {ocupado ? "Limpiando…" : "Sí, limpiar cuenta"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Enviar un bloque del historial a la papelera o restaurarlo. Nada se borra. */
export function PapeleraCorte({
  id,
  enPapelera,
}: {
  id: string;
  enPapelera: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="secundario"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setError("");
          try {
            await enviar({ accion: enPapelera ? "restaurar" : "papelera", id });
            router.refresh();
          } catch (e) {
            setError(e instanceof Error ? e.message : "No se pudo completar.");
          } finally {
            setOcupado(false);
          }
        }}
      >
        {enPapelera ? "Restaurar" : "Enviar a papelera"}
      </button>
      {error && (
        <span className="aviso" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
