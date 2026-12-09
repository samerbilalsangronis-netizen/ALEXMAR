# Búsqueda por aproximación · 2026-12-10

- `npm test`: 59 pruebas correctas. `tests/busqueda-aproximada.test.ts` instala todas las migraciones con SQL 024 y comprueba niveles de rango, espacios/guiones opcionales («ecosport» ↔ «eco sport»), errores de escritura («ekosport», «silverao», «filtor»), ruido evitado («eco» no trae «Echeverría»), productos con aviso de aproximado, clientes, proveedores, ventas por cliente/producto y General denegado.
- `npm run typecheck` y `npm run build`: correctos.
- Tiempos con 1.000 productos sintéticos en PGlite: igual o menor que antes.
- Sin SQL remoto ni datos reales.

---

