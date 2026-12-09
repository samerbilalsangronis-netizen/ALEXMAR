# Factura en lista, separadores y edición directa · SQL 023

En la cuenta del cliente cada factura muestra sus productos uno por fila, en lugar de un párrafo. Se pueden separar grupos dentro de la misma factura (por ejemplo «Cargo 1722» y «Tritón») y corregir una factura ya cargada sin anularla.

## Activación

Aplicar completo y una sola vez [SQL 023](../supabase/migrations/20261209002300_lineas_factura_cuenta.sql) en **Supabase nuevo → SQL Editor → New query → Run**. Requiere SQL 022; si ya se aplicó 022, no repetirlo ni los anteriores. Después recargar el despliegue Listo de Vercel. Publicar el código no ejecuta el SQL ni modifica facturas reales.

Mientras 023 no esté aplicado, la cuenta sigue mostrando la descripción anterior y no ofrece separadores ni Editar; nada se pierde.

## Ver la factura como lista

**Clientes → cliente → Historial completo**: la fila de la factura muestra número, cantidad de productos y su cargo total. Debajo aparece cada producto con cantidad, precio unitario e importe. Si la factura tiene separadores, cada grupo lleva su título y subtotal. El saldo acumulado sigue en la fila de la factura.

## Agregar productos

El botón se llama ahora **Agregar productos**. Se llenan las filas y se pulsa **Agregar a la cuenta**: se guarda directamente, sin pantalla de Revisar ni Confirmar. Las ventas de contado (Ventas → Nueva) conservan su revisión porque registran un cobro.

**Agregar separador** inserta una fila-título debajo de la última fila usada (o al inicio si aún no hay productos). Escribe el título, por ejemplo «Tritón»; los productos que siguen quedan bajo ese título en la misma factura y con un solo total. La factura impresa muestra también los títulos.

## Editar una factura ya cargada

En el historial, **Editar** junto a la factura abre sus productos en una tabla:

- Cambiar cantidad y precio de cualquier fila.
- Cambiar el nombre de productos escritos a mano o servicios. Los productos del inventario conservan su nombre; para cambiar el producto, quitar la fila y agregar el correcto.
- Quitar filas, agregar productos nuevos y agregar o quitar separadores.
- **Guardar cambios** guarda directo; **Cancelar** vuelve sin cambios.

Al guardar, en una sola transacción: se actualizan las líneas y el total de la misma factura (no se crea otra ni cambia su número), el cargo de la cuenta pasa al total nuevo y, si la factura descontaba inventario, las existencias se ajustan solo por la diferencia. Los productos escritos sin vínculo entran o salen de Productos sin cargar.

Límites:

- Solo administrativos, solo facturas vigentes a crédito de esa cuenta. Las anuladas no se editan; una de contado se pasa antes a crédito.
- El total no puede quedar por debajo de lo ya abonado a esa factura: corregir antes el abono.
- Aumentar un producto del inventario exige existencia disponible.
- Una fila ya completada en inventario desde Productos sin cargar queda **Fija**: se corrige su cantidad o precio, pero no se quita.
- Si otra persona cambió la factura mientras se editaba, se pide recargar. Repetir el mismo envío no duplica.

Cada edición queda registrada en privado con líneas y total anteriores y nuevos, responsable y fecha. Anular la factura después devuelve exactamente las unidades que quedaron descontadas tras las ediciones.

## Verificación

`tests/lineas-factura.test.ts` instala todas las migraciones y prueba separadores, lista por factura, edición de cantidad/precio/nombre, quitar pendiente, agregar servicio, stock por diferencia, saldo, idempotencia, versión, total menor que lo abonado, stock insuficiente, anulación posterior y permisos. `tests/facturacion.browser.mjs` recorre con componentes y API reales y base simulada: separador, guardado sin confirmación, lista con título en el historial y dos ediciones. No se escribió en la base real.
