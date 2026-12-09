"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DecimalBase from "decimal.js";
import { Plus, Trash2, SeparatorHorizontal } from "lucide-react";
import { monto } from "@/lib/formatos";
import {
  filasALineas,
  importeVisible,
  totalRapido,
  type FilaRapida,
} from "@/lib/venta-rapida";
import type { ResultadoVenta } from "./editor-venta";
import {
  CeldaProducto,
  FilaSeparador,
  conSeparador,
} from "./editor-venta-rapida";
import type { LineaCuenta } from "@/lib/lineas-cuenta";
const Decimal = DecimalBase.clone({ precision: 128 });

function vacia(): FilaRapida {
  return {
    clave: crypto.randomUUID(),
    cantidad: "1",
    descripcion: "",
    precio: "",
    variante_id: null,
    tipo: "producto",
  };
}
/** Filas del editor a partir de las líneas guardadas, con un separador por cada cambio de sección. */
export function filasDeLineas(lineas: LineaCuenta[]): FilaRapida[] {
  const filas: FilaRapida[] = [];
  let seccion = "";
  for (const l of lineas) {
    const s = l.seccion || "";
    if (s !== seccion) {
      filas.push({
        clave: "sep-" + l.id,
        cantidad: "1",
        descripcion: s,
        precio: "",
        variante_id: null,
        tipo: "separador",
      });
      seccion = s;
    }
    filas.push({
      clave: l.id,
      id: l.id,
      cantidad: l.cantidad,
      descripcion: l.descripcion,
      precio: l.precio,
      variante_id: l.variante_id,
      tipo: l.clase_linea === "servicio" ? "servicio" : "producto",
    });
  }
  return filas;
}

export function EditorFacturaCuenta({
  ventaId,
  numero,
  version,
  lineas,
  productos,
  ruta,
}: {
  ventaId: string;
  numero: string;
  version: number;
  lineas: LineaCuenta[];
  productos: ResultadoVenta[];
  ruta: string;
}) {
  const [filas, setFilas] = useState<FilaRapida[]>(() => [
      ...filasDeLineas(lineas),
      vacia(),
    ]),
    [error, setError] = useState(""),
    [ocupado, setOcupado] = useState(false);
  const fijas = new Set(lineas.filter((l) => l.fija).map((l) => l.id)),
    conInventario = new Set(
      lineas.filter((l) => l.variante_id).map((l) => l.id),
    ),
    clave = useRef(crypto.randomUUID()).current,
    router = useRouter();
  let total = "";
  try {
    total = filas
      .filter((f) => f.tipo !== "separador" && f.descripcion.trim())
      .reduce((s, f) => {
        const v = importeVisible(f);
        if (v === null) throw new Error();
        return s.plus(v);
      }, new Decimal(0))
      .toFixed();
  } catch {}
  function actualizar(i: number, c: Partial<FilaRapida>) {
    setFilas((fs) => fs.map((f, n) => (n === i ? { ...f, ...c } : f)));
    setError("");
  }
  async function guardar() {
    setError("");
    try {
      const ls = filasALineas(filas);
      totalRapido(ls);
      setOcupado(true);
      const r = await fetch("/api/clientes/factura", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: ventaId,
            clave,
            version,
            lineas: ls.map((l) => ({
              id: l.id,
              variante_id: l.variante_id,
              descripcion: l.descripcion,
              cantidad: l.cantidad,
              precio: l.precio,
              clase_linea: l.clase_linea,
              seccion: l.seccion || "",
            })),
          }),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo guardar.");
      router.push(ruta + "?guardado=1");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      setOcupado(false);
    }
  }
  return (
    <form
      className="venta-rapida"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <fieldset disabled={ocupado}>
        <section className="panel">
          <h2>Editar factura {numero}</h2>
          <p className="muted">
            Corrige cantidades, precios o nombres, quita filas, agrega productos
            o separadores. Al guardar se actualizan el saldo del cliente y las
            existencias.
          </p>
          <div className="tabla-contenedor tabla-rapida">
            <table>
              <thead>
                <tr>
                  <th>Cantidad</th>
                  <th>Producto / servicio</th>
                  <th>Precio unitario USD</th>
                  <th>Total USD</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f, i) => {
                  const quitar = () =>
                    setFilas((fs) => fs.filter((_, n) => n !== i));
                  if (f.tipo === "separador")
                    return (
                      <FilaSeparador
                        key={f.clave}
                        fila={f}
                        indice={i}
                        columnas={5}
                        actualizar={(c) => actualizar(i, c)}
                        quitar={quitar}
                      />
                    );
                  const importe = f.descripcion.trim()
                    ? importeVisible(f)
                    : null;
                  return (
                    <tr key={f.clave} data-fila={i}>
                      <td>
                        <input
                          aria-label={`Cantidad fila ${i + 1}`}
                          inputMode="decimal"
                          value={f.cantidad}
                          maxLength={20}
                          onChange={(e) =>
                            actualizar(i, { cantidad: e.target.value })
                          }
                        />
                      </td>
                      <td>
                        {f.id && conInventario.has(f.id) ? (
                          <span>
                            {f.descripcion}{" "}
                            <small className="muted">· Inventario</small>
                          </span>
                        ) : f.id ? (
                          <input
                            aria-label={`Producto o servicio fila ${i + 1}`}
                            value={f.descripcion}
                            maxLength={500}
                            onChange={(e) =>
                              actualizar(i, { descripcion: e.target.value })
                            }
                          />
                        ) : (
                          <CeldaProducto
                            fila={f}
                            indice={i}
                            actualizar={(c) => actualizar(i, c)}
                            inicial={productos}
                          />
                        )}
                      </td>
                      <td>
                        <input
                          aria-label={`Precio fila ${i + 1}`}
                          inputMode="decimal"
                          value={f.precio}
                          maxLength={100}
                          onChange={(e) =>
                            actualizar(i, { precio: e.target.value })
                          }
                        />
                      </td>
                      <td>{importe ? monto(importe) : "—"}</td>
                      <td>
                        {f.id && fijas.has(f.id) ? (
                          <small
                            className="muted"
                            title="Ya se completó en el inventario: corrige cantidad o precio"
                          >
                            Fija
                          </small>
                        ) : (
                          <button
                            type="button"
                            className="secundario"
                            aria-label={`Quitar fila ${i + 1}`}
                            onClick={quitar}
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="acciones">
            <button
              type="button"
              className="secundario"
              disabled={filas.length >= 200}
              onClick={() => setFilas((fs) => [...fs, vacia()])}
            >
              <Plus size={17} /> Agregar producto
            </button>
            <button
              type="button"
              className="secundario"
              disabled={filas.length >= 200}
              onClick={() => setFilas(conSeparador)}
            >
              <SeparatorHorizontal size={17} /> Agregar separador
            </button>
          </div>
          <p>
            Total de la factura:{" "}
            <strong>{total ? monto(total) : "Completa los precios"}</strong>
          </p>
        </section>
        <div className="acciones">
          <button>{ocupado ? "Guardando…" : "Guardar cambios"}</button>
          <Link className="boton secundario" href={ruta}>
            Cancelar
          </Link>
        </div>
      </fieldset>
      {error && (
        <p className="aviso" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
