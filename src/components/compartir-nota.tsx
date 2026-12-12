"use client";
import { useEffect, useRef, useState } from "react";
import { Download, ImageIcon, MessageCircle } from "lucide-react";
import { leerContenidoNota } from "@/lib/notas";
import {
  acomodarNota,
  nombreImagenNota,
  paginarLineas,
  type EstiloTrozo,
  type LineaNota,
} from "@/lib/nota-imagen";

const ANCHO = 1080,
  MARGEN = 80,
  UTIL = ANCHO - MARGEN * 2,
  TAM = 38,
  ALTO_LINEA = 58,
  TAM_TITULO = 54,
  ALTO_TITULO = 70,
  LINEAS_POR_PAGINA = 32,
  TINTA = "#172b3a",
  NARANJA = "#f04e0f",
  PAPEL = "#fffef8",
  FAMILIA =
    'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

function fuente(estilo: EstiloTrozo, tam: number) {
  return `${estilo.cursiva ? "italic " : ""}${estilo.negrita ? 700 : 400} ${tam}px ${FAMILIA}`;
}

function cargarLogo() {
  return new Promise<HTMLImageElement | null>((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = "/logo-alexmar-sin-telefono.png";
  });
}

function dibujarLineas(
  ctx: CanvasRenderingContext2D,
  lineas: LineaNota[],
  y: number,
  tam: number,
  alto: number,
) {
  for (const linea of lineas) {
    for (const t of linea) {
      if (t.fondo && t.fondo !== "transparent") {
        ctx.fillStyle = t.fondo;
        ctx.fillRect(MARGEN + t.x, y + 4, t.ancho, alto - 8);
      }
    }
    for (const t of linea) {
      ctx.font = fuente(t, tam);
      ctx.fillStyle = t.color ?? TINTA;
      const base = y + alto / 2 + tam * 0.36;
      ctx.fillText(t.texto, MARGEN + t.x, base);
      if (t.subrayado) ctx.fillRect(MARGEN + t.x, base + 6, t.ancho, 3);
    }
    y += alto;
  }
  return y;
}

/** Dibuja la nota en una o varias imágenes PNG (una por cada ~32 líneas). */
async function crearImagenes(titulo: string, contenido: string) {
  await document.fonts?.ready;
  const logo = await cargarLogo();
  const medidor = document.createElement("canvas").getContext("2d")!;
  const medir = (tam: number) => (texto: string, estilo: EstiloTrozo) => {
    medidor.font = fuente(estilo, tam);
    return medidor.measureText(texto).width;
  };
  const lineasTitulo = acomodarNota(
    [{ texto: titulo.trim() || "Nota", negrita: true }],
    UTIL,
    medir(TAM_TITULO),
  );
  const paginas = paginarLineas(
    acomodarNota(leerContenidoNota(contenido), UTIL, medir(TAM)),
    LINEAS_POR_PAGINA,
  );
  const fecha = new Date().toLocaleDateString("es-VE", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const archivos: File[] = [];
  for (let i = 0; i < paginas.length; i++) {
    const primera = i === 0,
      cabecera = 230,
      alturaTitulo = primera ? lineasTitulo.length * ALTO_TITULO + 36 : 0,
      pie = 130;
    const alto = Math.max(
      1080,
      cabecera + alturaTitulo + paginas[i].length * ALTO_LINEA + pie + 40,
    );
    const lienzo = document.createElement("canvas");
    lienzo.width = ANCHO;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d")!;
    ctx.fillStyle = PAPEL;
    ctx.fillRect(0, 0, ANCHO, alto);
    // Cabecera: logo a la izquierda, marca y fecha a la derecha.
    if (logo) {
      const h = 150,
        w = (logo.width / logo.height) * h;
      ctx.drawImage(logo, MARGEN - 10, 36, w, h);
    }
    ctx.textAlign = "right";
    ctx.fillStyle = TINTA;
    ctx.font = fuente({ negrita: true }, 44);
    ctx.fillText("ALEXMAR", ANCHO - MARGEN, 100);
    ctx.fillStyle = "#5b6b78";
    ctx.font = fuente({}, 28);
    ctx.fillText(fecha, ANCHO - MARGEN, 146);
    ctx.textAlign = "left";
    ctx.fillStyle = NARANJA;
    ctx.fillRect(MARGEN, 206, UTIL, 6);
    let y = cabecera + 10;
    if (primera)
      y = dibujarLineas(ctx, lineasTitulo, y, TAM_TITULO, ALTO_TITULO) + 26;
    dibujarLineas(ctx, paginas[i], y, TAM, ALTO_LINEA);
    // Pie: marca y número de página.
    ctx.fillStyle = "#d9d6c8";
    ctx.fillRect(MARGEN, alto - 100, UTIL, 2);
    ctx.fillStyle = "#5b6b78";
    ctx.font = fuente({}, 26);
    ctx.fillText("Escudería ALEXMAR · Tovar - Mérida", MARGEN, alto - 50);
    if (paginas.length > 1) {
      ctx.textAlign = "right";
      ctx.fillText(`${i + 1} de ${paginas.length}`, ANCHO - MARGEN, alto - 50);
      ctx.textAlign = "left";
    }
    const blob = await new Promise<Blob | null>((ok) =>
      lienzo.toBlob(ok, "image/png"),
    );
    if (!blob) throw new Error("El teléfono no pudo crear la imagen.");
    archivos.push(
      new File([blob], nombreImagenNota(titulo, i + 1, paginas.length), {
        type: "image/png",
      }),
    );
  }
  return archivos;
}

/**
 * Botón de la tarjeta de nota: convierte la nota en imagen (no PDF) y la
 * comparte. En el móvil abre la lista de apps (WhatsApp); en la computadora,
 * donde no se puede compartir directo, la descarga para adjuntarla.
 */
export function CompartirNota({
  titulo,
  contenido,
}: {
  titulo: string;
  contenido: string;
}) {
  const [abierto, setAbierto] = useState(false),
    [archivos, setArchivos] = useState<File[]>([]),
    [vistas, setVistas] = useState<string[]>([]),
    [error, setError] = useState(""),
    [ocupado, setOcupado] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (abierto) dialogo.current?.showModal();
    else dialogo.current?.close();
  }, [abierto]);
  useEffect(
    () => () => vistas.forEach((u) => URL.revokeObjectURL(u)),
    [vistas],
  );
  const puedeCompartir =
    archivos.length > 0 &&
    typeof navigator !== "undefined" &&
    !!navigator.canShare?.({ files: archivos });

  async function preparar() {
    setAbierto(true);
    setError("");
    setOcupado(true);
    try {
      const a = await crearImagenes(titulo, contenido);
      setArchivos(a);
      setVistas(a.map((f) => URL.createObjectURL(f)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear la imagen.");
    } finally {
      setOcupado(false);
    }
  }
  async function compartir() {
    setError("");
    try {
      await navigator.share({ files: archivos, title: titulo || "Nota" });
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError"))
        setError("No se pudo abrir WhatsApp. Usa «Descargar imagen».");
    }
  }
  function descargar() {
    archivos.forEach((f, i) => {
      const a = document.createElement("a");
      a.href = vistas[i];
      a.download = f.name;
      a.click();
    });
  }

  return (
    <>
      <button type="button" className="secundario" onClick={preparar}>
        <MessageCircle size={16} aria-hidden="true" /> Enviar como imagen
      </button>
      <dialog
        ref={dialogo}
        className="factura-dialogo nota-imagen-dialogo"
        aria-label="Enviar nota como imagen"
        onCancel={() => setAbierto(false)}
      >
        <h2>
          <ImageIcon size={20} aria-hidden="true" /> Nota en imagen
        </h2>
        {ocupado && <p role="status">Creando imagen…</p>}
        {vistas.length > 0 && (
          <>
            <div className="nota-imagen-vista">
              {vistas.map((u, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={u}
                  src={u}
                  alt={`Vista previa de la nota, imagen ${i + 1}`}
                />
              ))}
            </div>
            {vistas.length > 1 && (
              <p className="muted">
                La nota es larga: se enviará en {vistas.length} imágenes.
              </p>
            )}
            <div className="acciones">
              {puedeCompartir && (
                <button type="button" onClick={compartir}>
                  <MessageCircle size={17} aria-hidden="true" /> Enviar por
                  WhatsApp
                </button>
              )}
              <button
                type="button"
                className={puedeCompartir ? "secundario" : undefined}
                onClick={descargar}
              >
                <Download size={17} aria-hidden="true" /> Descargar imagen
              </button>
            </div>
            {!puedeCompartir && (
              <p className="muted">
                Este equipo no permite compartir directo. Descarga la imagen y
                adjúntala en WhatsApp.
              </p>
            )}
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
