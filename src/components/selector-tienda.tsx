import { MapPin } from "lucide-react";
import { TIENDAS, nombreTienda, type Tienda } from "@/lib/tiendas";
import { elegirTienda } from "@/app/tienda-actions";
/** Tienda en la que se trabaja: cada venta, cobro y existencia se registra allí. */
export function SelectorTienda({ actual }: { actual: Tienda | null }) {
  if (!actual)
    return (
      <div
        className="tienda-inicio"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tienda-titulo"
      >
        <form action={elegirTienda} className="tienda-tarjeta">
          <MapPin size={28} />
          <h2 id="tienda-titulo">¿En qué tienda estás trabajando?</h2>
          <p>Las ventas, cobros y existencias se registrarán en esa tienda.</p>
          <div className="tienda-opciones">
            {TIENDAS.map((t) => (
              <button key={t.id} name="tienda" value={t.id}>
                {t.nombre}
              </button>
            ))}
          </div>
        </form>
      </div>
    );
  return (
    <form action={elegirTienda} className="tienda-actual">
      <MapPin size={15} aria-hidden="true" />
      <span className="sr-only">Tienda:</span>
      {TIENDAS.map((t) => (
        <button
          key={t.id}
          name="tienda"
          value={t.id}
          aria-pressed={t.id === actual}
          title={
            t.id === actual
              ? "Estás en " + nombreTienda(actual)
              : "Cambiar a " + t.nombre
          }
        >
          {t.nombre}
        </button>
      ))}
    </form>
  );
}
