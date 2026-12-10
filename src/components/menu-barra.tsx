"use client";
import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
/**
 * Botón compacto de la barra de filtros que abre un panel flotante.
 * El panel no empuja los resultados: se superpone y se cierra al elegir,
 * al pulsar fuera o con Escape. Solo un panel queda abierto a la vez.
 */
export function MenuBarra({
  etiqueta,
  valor,
  activo = false,
  ancho = false,
  icono,
  children,
}: {
  etiqueta: string;
  valor?: string;
  activo?: boolean;
  ancho?: boolean;
  icono?: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function fuera(e: Event) {
      const d = ref.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    }
    function tecla(e: KeyboardEvent) {
      const d = ref.current;
      if (e.key === "Escape" && d?.open) {
        d.open = false;
        d.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, []);
  function alternar() {
    const d = ref.current;
    if (!d?.open) return;
    document
      .querySelectorAll<HTMLDetailsElement>("details.menu-barra[open]")
      .forEach((otro) => {
        if (otro !== d) otro.open = false;
      });
  }
  function elegir(e: React.SyntheticEvent) {
    const t = e.target as HTMLElement;
    if (
      (t instanceof HTMLInputElement && t.type === "radio") ||
      t.closest("[data-cerrar]")
    )
      if (ref.current) ref.current.open = false;
  }
  return (
    <details
      ref={ref}
      className={
        "menu-barra" + (ancho ? " menu-ancho" : "") + (activo ? " activo" : "")
      }
      onToggle={alternar}
    >
      <summary>
        {icono}
        <span>{etiqueta}</span>
        {valor && <b>{valor}</b>}
        <ChevronDown size={14} aria-hidden="true" className="flecha" />
      </summary>
      <div className="menu-panel" onChange={elegir} onClick={elegir}>
        {children}
      </div>
    </details>
  );
}
