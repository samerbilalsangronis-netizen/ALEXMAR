"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  Users,
  StickyNote,
  FileText,
  Settings,
  Truck,
  ChevronRight,
  Mic,
} from "lucide-react";
const enlaces = [
  ["/panel", "Rendimiento", LayoutDashboard, "todos"],
  ["/facturacion", "Ventas", FileText, "ventas"],
  ["/asistente", "Asistente Alex", Mic, "ventas"],
  ["/inventario", "Inventario", Package, "todos"],
  ["/proveedores", "Proveedores", Truck, "inventario"],
  ["/clientes", "Clientes", Users, "ventas"],
  // Reportes oculto del menú por decisión del propietario (2026-12-14); la página /reportes sigue existiendo.
  ["/notas", "Notas", StickyNote, "admin"],
  ["/configuracion", "Configuración", Settings, "admin"],
] as const;
export function Navegacion({ rol }: { rol: string }) {
  const ruta = usePathname();
  return (
    <nav aria-label="Navegación principal">
      {rol !== "administrador" ? (
        <Link
          href="/consulta"
          aria-current={ruta === "/consulta" ? "page" : undefined}
        >
          <Package size={19} />
          <span>Consultar precios</span>
        </Link>
      ) : (
        enlaces
          .filter(
            (e) =>
              e[3] === "todos" ||
              rol === "administrador" ||
              (e[3] === "ventas" && rol === "ventas") ||
              (e[3] === "inventario" && rol === "inventario"),
          )
          .map(([href, texto, Icono]) => (
            <Link
              key={href}
              href={href}
              aria-current={
                ruta === href || ruta.startsWith(href + "/")
                  ? "page"
                  : undefined
              }
            >
              <Icono size={19} />
              <span>{texto}</span>
              <ChevronRight size={14} />
            </Link>
          ))
      )}
    </nav>
  );
}
