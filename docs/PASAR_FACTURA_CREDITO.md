# Pasar una factura de contado a crédito

Sirve cuando se emitió una factura como pagada de contado por error y el comprador quedará debiendo. La misma venta pasa a crédito en una cuenta de cliente: no se anula y vuelve a emitir, ni se vuelve a descontar inventario.

## Activación

Aplicar completo y una sola vez [SQL 022](../supabase/migrations/20261205002200_pasar_factura_a_credito.sql) en **Supabase nuevo → SQL Editor → New query**. Requiere SQL 021; si ya se aplicó, no repetirlo. Después recargar el despliegue Listo de Vercel. Publicar el código no ejecuta el SQL ni modifica una factura real.

## Uso desde la factura

1. Abrir la ficha de la factura en Ventas (no la ventana de impresión).
2. **Pasar a crédito**. Solo aparece para administrativos en facturas confirmadas de contado.
3. **Crear cliente nuevo** y completar nombre/datos opcionales; o desmarcar para buscar una cuenta existente.
4. Indicar el **abono recibido realmente**, normalmente **0** cuando se marcó contado sin recibir pago. Si sí recibió una parte, introducirla y seleccionar su método. Debe ser menor al total para que quede deuda.
5. Escribir el motivo y confirmar que el cobro de contado se marcó por error. Revisar cliente/abono/saldo y **Confirmar y pasar a crédito**.
6. La ficha muestra la condición Crédito, saldo y enlace **Ver cuenta e historial**. El nuevo cliente y su deuda se crean juntos. El registro del cambio queda visible con fecha, administrativo y motivo.

La venta permanece registrada una sola vez, tanto si es contado como crédito. Sus cobros pasan a reflejar solo el abono real. No se solicita reconocer un reembolso de un dinero que no se recibió: esta es una corrección del registro; la pantalla no transfiere dinero por bancos ni plataformas.

## Conservación y validación

- Conserva ID, número, emisión, fecha original, productos, cantidades, precios, impuestos, subtotal y total de factura. Stock, reservas y cola de productos pendientes siguen iguales. Cambia cliente/condición, abono y método reales, versión y firma de emisión.
- Tabla privada con copia original del documento, pagos originales que se compensan, cliente anterior/destino, cobro registrado/abono real, motivo, actor y firma idempotente. RLS y sin acceso directo de usuarios. Pagos originales nunca se borran; se insertan compensaciones por cada método anterior.
- Si la factura ya estaba en una cuenta, se compensa el cobro erróneo allí; si cambia de cliente, también se compensa el cargo de la cuenta anterior y se carga en la nueva. Cargos/abonos netos no se inflan por el traslado. No traslada otras deudas del cliente anterior.
- El editor de abonos muestra como revertidos los cobros compensados por este cambio y no permite volver a revertirlos. El abono real nuevo, si existe, se puede gestionar normalmente.
- Solo una conversión por factura. Se rechazan documentos anulados/borradores/ya a crédito, versiones desactualizadas, total sin deuda, sobreabono, falta de confirmación, cliente inactivo y cobros/cuenta anterior que no concilien. Facturas con aplicaciones de abonos de cuenta requieren revisar dichas aplicaciones antes de este cambio.
- Crear cliente, compensar cobros, trasladar cargo y registrar abono real es una sola transacción. Un fallo revierte todo; repetir la misma confirmación no crea otro cliente, deuda, venta ni pago.
- PDFs ya descargados/compartidos siguen siendo copias previas. Generar uno nuevo refleja el crédito y saldo actuales. No cambia el sistema anterior ni aprueba una importación pendiente.

## Verificación local

Datos sintéticos, sin modificaciones de facturas reales. Pruebas SQL: contado anónimo y con cuenta previa; destino nuevo/existente; cobros con método corregido previamente; precisión; abono real; ID/fecha/líneas/facturado conservados; stock y anulación posterior; compensaciones que no se vuelven a corregir; versiones, idempotencia, autorización y rollback sin clientes huérfanos. Navegador con componentes/endpoints reales y DB simulada verifica revisar antes de escribir, conversión sin otra venta, enlace a la cuenta y General denegado.
