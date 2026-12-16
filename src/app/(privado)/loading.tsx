/**
 * Se muestra al instante al tocar otra sección del menú, mientras el servidor
 * prepara los datos. Sin esto la pantalla anterior se quedaba quieta y parecía
 * que el toque no había funcionado.
 */
export default function Cargando() {
  return (
    <div role="status" aria-live="polite" className="factura-cargando">
      <p>Cargando…</p>
      <div className="panel" aria-hidden="true">
        <div />
        <div />
        <div />
      </div>
    </div>
  );
}
