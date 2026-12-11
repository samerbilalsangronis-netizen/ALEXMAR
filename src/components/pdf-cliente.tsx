"use client";
import { useEffect, useRef, useState } from "react";
import { Download, MessageCircle, Printer, Share2 } from "lucide-react";
type Enlace = {
  id: string;
  ruta: string;
  vence: string;
  nombre: string;
  tipo: string;
};
/**
 * Botón pequeño de impresora (arriba a la derecha de la ficha). Un cliente a crédito
 * tiene una sola factura general: al pulsarlo se genera de inmediato y se ofrece
 * enviarla por WhatsApp o descargarla en PDF.
 */
export function PdfCliente({ id, nombre }: { id: string; nombre: string }) {
  const [abierto, setAbierto] = useState(false),
    [error, setError] = useState(""),
    [ocupado, setOcupado] = useState(false),
    [enlace, setEnlace] = useState<Enlace | null>(null),
    [archivo, setArchivo] = useState<File | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null),
    op = useRef(false);
  useEffect(() => {
    if (abierto) dialogo.current?.showModal();
    else dialogo.current?.close();
  }, [abierto]);
  async function peticion(p: Record<string, unknown>) {
    const r = await fetch(`/api/clientes/${id}/documento`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(p),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "No se pudo generar la factura.");
    return d;
  }
  async function generar() {
    if (op.current) return;
    op.current = true;
    setOcupado(true);
    setError("");
    setEnlace(null);
    setArchivo(null);
    try {
      const d = await peticion({ factura: null });
      setEnlace(d);
      try {
        const r = await fetch(d.ruta, { cache: "no-store" });
        if (
          r.ok &&
          r.headers.get("Content-Type")?.includes("application/pdf")
        ) {
          const f = new File([await r.blob()], d.nombre, {
            type: "application/pdf",
          });
          if (navigator.canShare?.({ files: [f] })) setArchivo(f);
        }
      } catch {
        /* El enlace y la descarga siguen disponibles. */
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo generar la factura.",
      );
    } finally {
      op.current = false;
      setOcupado(false);
    }
  }
  async function revocar() {
    if (!enlace) return;
    setOcupado(true);
    setError("");
    try {
      await peticion({ revocar: enlace.id });
      setEnlace(null);
      setArchivo(null);
      setAbierto(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No se pudo desactivar el enlace.",
      );
    } finally {
      setOcupado(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="boton secundario boton-icono"
        aria-label="Generar factura"
        title="Generar factura (WhatsApp o PDF)"
        onClick={() => {
          setAbierto(true);
          generar();
        }}
      >
        <Printer size={19} aria-hidden="true" />
      </button>
      <dialog
        className="factura-dialogo"
        ref={dialogo}
        aria-label="Factura del cliente"
        onCancel={() => setAbierto(false)}
      >
        <h2>Factura de {nombre}</h2>
        <p className="muted">
          Una sola factura con todos sus productos, abonos y el saldo pendiente.
        </p>
        {ocupado && !enlace && <p role="status">Generando factura…</p>}
        {enlace && (
          <>
            <div className="acciones">
              <a
                className="boton"
                href={
                  "https://wa.me/?text=" +
                  encodeURIComponent(
                    "Hola, te compartimos tu factura de ALEXMAR en PDF: " +
                      (typeof window !== "undefined"
                        ? window.location.origin
                        : "") +
                      enlace.ruta,
                  )
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={17} aria-hidden="true" /> Enviar por
                WhatsApp
              </a>
              <a
                className="boton secundario"
                href={enlace.ruta}
                download={enlace.nombre}
              >
                <Download size={17} aria-hidden="true" /> Descargar PDF
              </a>
              {archivo && (
                <button
                  type="button"
                  className="secundario"
                  onClick={async () => {
                    try {
                      await navigator.share({
                        files: [archivo],
                        title: "ALEXMAR · Factura",
                      });
                    } catch (e) {
                      if (!(e instanceof Error && e.name === "AbortError"))
                        setError(
                          "Utiliza Descargar PDF o Enviar por WhatsApp.",
                        );
                    }
                  }}
                >
                  <Share2 size={17} aria-hidden="true" /> Compartir archivo
                </button>
              )}
            </div>
            <p className="muted">
              El enlace de WhatsApp sirve 7 días.{" "}
              <a href={enlace.ruta} target="_blank" rel="noopener noreferrer">
                Ver PDF
              </a>{" "}
              ·{" "}
              <button
                type="button"
                className="enlace-boton"
                disabled={ocupado}
                onClick={revocar}
              >
                Desactivar enlace
              </button>
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="aviso">
            {error}
          </p>
        )}
        <p>
          <button
            type="button"
            className="secundario"
            onClick={() => setAbierto(false)}
          >
            Cerrar
          </button>
        </p>
      </dialog>
    </>
  );
}
