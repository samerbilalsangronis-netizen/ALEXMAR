# Búsqueda más rápida · 2026-12-10

- `npm test`: 63 pruebas correctas. Nueva prueba SQL 026: texto preparado igual al calculado al vuelo tras renombrar, añadir/quitar compatibilidad y clasificación; buscar_productos encuentra el nombre nuevo y por aproximación; rango idéntico al de 024.
- `npm run typecheck` y `npm run build`: correctos.
- Medición PGlite (1.000 y 5.000 productos sintéticos) antes de 024, con 024 y con 024+026. Sin SQL remoto ni datos reales.

---

# Búsqueda por aproximación · 2026-12-10

- `npm test`: 59 pruebas correctas. `tests/busqueda-aproximada.test.ts` instala todas las migraciones con SQL 024 y comprueba niveles de rango, espacios/guiones opcionales («ecosport» ↔ «eco sport»), errores de escritura («ekosport», «silverao», «filtor»), ruido evitado («eco» no trae «Echeverría»), productos con aviso de aproximado, clientes, proveedores, ventas por cliente/producto y General denegado.
- `npm run typecheck` y `npm run build`: correctos.
- Tiempos con 1.000 productos sintéticos en PGlite: igual o menor que antes.
- Sin SQL remoto ni datos reales.

---

# Factura en lista, separadores y edición · 2026-12-09

- `npm test`: 57 pruebas correctas. `tests/lineas-factura.test.ts` instala todas las migraciones con SQL 023: separadores conservados al emitir, lista por factura, edición de cantidad/precio/nombre, quitar pendiente y agregar servicio, stock por diferencia neta, saldo y cargo actualizados, reintento idéntico sin duplicar, otros datos con la misma clave rechazados, versión obsoleta, total menor que lo abonado, stock insuficiente, anulación posterior devolviendo la salida neta y General denegado.
- `npm run typecheck` y `npm run build`: correctos.
- `CHROMIUM=/opt/pw-browsers/chromium node tests/facturacion.browser.mjs`: recorrido completo existente más separador al cargar, guardado sin Revisar/Confirmar, título y producto como filas en el historial, botón Agregar productos y dos ediciones (cantidad 3→2→3). Backend simulado; capturas revisadas a 1440.
- Sin SQL remoto ni datos reales.

---

# PDF real del cliente y WhatsApp · 2026-11-23

- `npm test`: 42 pruebas correctas. Nueva prueba instala todo el esquema y comprueba cuenta completa de 75 filas, PDF multipágina real y factura individual, lectura anónima de la misma copia binaria solo con token, revocación/caducidad, RLS/General y factura de otro cliente rechazada.
- `npm run typecheck` y `npm run build`: correctos. Trazado de paquete de la ruta de generación incluye ambas fuentes y logo.
- `node tests/facturacion.browser.mjs`: recorrido real de ficha/diálogo/API/generador PDF con backend simulado. Archivo application/pdf y cabecera %PDF-, no-store, mensaje WhatsApp con enlace al PDF, Web Share de archivo simulado, revocación con 404 tras confirmación y factura ajena denegada. Mantiene la regresión de contado/crédito/tabla/abonos/teclado y 1440/390.
- Verificación independiente con pdftotext recuperó último movimiento 074 y saldo 75; PDF renderizado revisado, sin recortar movimientos a la primera página. Datos exclusivamente sintéticos, archivos de prueba en /tmp.
- Sin envío real por WhatsApp, creación de archivos con datos reales ni SQL remoto. SQL 019 manual, sin claves de servicio, limpieza o reimportación.

---

# Tabla rápida, contado registrado y pendientes · 2026-11-23

- `npm test`: 41 pruebas correctas. Nuevas pruebas instalan SQL 018 sobre todas las migraciones: 15 líneas, contado sin crear clientes/ledger, factura y pago registrados, búsqueda por nombre/documento, crédito que exige cuenta, clasificación servicio/producto, cola idempotente, vinculación sin cambiar precio/deuda, stock solo según la factura y reversión agregada de salidas reales, insuficiencia/rollback, permisos, filas vacías/incompletas y decimales exactos.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/facturacion.browser.mjs`: recorrido actualizado con páginas, formularios, acciones y API reales y backend simulado. 15 filas ampliadas a 20, catálogo y precio editable, flechas arriba/abajo/izquierda/derecha, revisión sin escribir, contado pagado/registrado/PDF sin cuenta, productos pendientes y servicio fuera de cola, vínculo sin recobrar, alta de cliente de crédito/cargo/abono, filtros cerrados, permisos y 1440/390 en ambos temas.
- Capturas de hoja de contado revisadas; tabla con scroll interno y controles compactos. Se conservan pruebas SQL históricas de facturación/borradores, descuentos previos, precios, cobros, stock e idempotencia. El recorrido de navegador representa la nueva interfaz; no se mantuvieron pasos de alta individual/descuento o selección contado/crédito que fueron retirados.
- No se crearon facturas, clientes ni movimientos en Supabase remoto. SQL 018 manual después de 017, sin limpieza ni reimportación. Contado conserva todos sus comprobantes; no se borran documentos históricos.

---

# Zelle y Binance · 2026-11-23

- `npm test`: 37 pruebas correctas. Nueva prueba verifica ambos métodos en pago inicial, cobro de factura, abono de cuenta, pago/corrección de compra; métodos inválidos rechazados, reintentos sin duplicados, saldo/permisos conservados y reaplicación de 017 sin modificar pagos.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/facturacion.browser.mjs`: selecciona Zelle en pago inicial y Binance en abono de cuenta, con regresión de precios/productos/cuentas y 1440/390. `node tests/compras.browser.mjs`: registra pago con Zelle y corrige con Binance, con regresión de recepción/anulación y 1440/390. Componentes/API reales, backend simulado.
- SQL 017 amplía solo listas de métodos y CHECK de pagos de compra, conservando funciones instaladas y sus permisos. No se registró dinero ni se ejecutó SQL en producción.

---

# Precio unitario y productos desde venta · 2026-11-23

- `npm test`: 36 pruebas correctas. Dos nuevas verifican precio de inventario 60, cargo autorizado 70 × 3 = 210, catálogo/stock conservados, alta y emisión idempotentes, borrador con autorización conservada, decimales, permisos y bloqueo por stock insuficiente con control activo.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/facturacion.browser.mjs`: recorrido real de componentes/API con backend simulado. Además de la regresión completa, cambia precio/cantidad, selecciona de nuevo sin restablecer precio y crea un producto dentro del editor sin perder líneas ni emitir accidentalmente. Se confirma un cargo de 3 × 70 + 1 × 5 = 215 y precio_personalizado en la línea; 1440/390 y temas.
- No se ejecutó SQL 016 ni se crearon productos o ventas en Supabase remoto. Activación manual con SQL 016 una sola vez, sin repetir migraciones previas ni reimportar.

---

# Cuenta continua y eliminar notas · 2026-11-23

- `npm test`: 34 pruebas correctas. Dos nuevas instalan todo el esquema y verifican cuenta acumulada/comprobantes, asignación de abonos, hasta 84 decimales, idempotencia, saldo obsoleto, sobreabonos, cancelación sin doble reversión, rollback sin aplicaciones parciales ante incoherencia, paginación/filtros, eliminación de notas y permisos.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/facturacion.browser.mjs`: regresión completa de facturación y nuevo flujo cliente → historial con filtros cerrados → abono → cargo a crédito con cliente fijo → retorno a cuenta, en 1440/390 y temas. API/componentes reales, backend simulado.
- `node tests/notas.browser.mjs`: regresión de hoja/colores/stickers y eliminación con diálogo, cancelar y confirmar; comprueba que desaparece solo la nota elegida. Sesión/DB simuladas.
- Captura móvil de cuenta revisada. No se escribió en Supabase remoto. SQL 015 nuevo/manual, sin limpiar ni reimportar.

---

# Hoja de notas · 2026-11-23

- `npm test`: 32 pruebas correctas. Tres nuevas comprueban formato seguro, texto heredado, límites, estilos/stickers y RPC reales existentes sobre Postgres local: guardar/editar/reintentar sin duplicados y permisos administrativo/General/anon.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/notas.browser.mjs`: hoja y acción reales con sesión/DB simuladas; creación, selección de texto, color/resaltado/negrita, sticker, error que conserva campos, guardado/reapertura/edición, pegado HTML reducido a texto, denegación de General y 1440/390 en claro/oscuro. Captura móvil revisada.
- Sin SQL adicional ni cambios remotos en notas/datos. Guardado explícito en contenido mediante las RPC existentes; sin caché privada o autosave.

---

# Órdenes y abonos de proveedores · SQL 014 · 2026-11-23

- `npm test`: 29 pruebas correctas; dos nuevas instalan todas las migraciones y aplican 014 sobre orden/abono existentes. Edición exacta, stock por diferencia, costo anterior, abonos corregidos/anulados, totales de cuenta, auditoría, permisos, versiones, reintentos y rollback integral con movimiento posterior.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/compras.browser.mjs`: componentes y acciones reales con DB simulada, edición de orden/abono, error que conserva campos, anulación de abono/orden, regresión de recepción/producto/precio/pago, permisos y pantallas de 1440/390 px sin desbordamiento del documento.
- Ningún SQL, abono ni anulación se ejecutó sobre Supabase remoto. El propietario debe aplicar 014 una vez; no limpiar ni reimportar.

---

# Accesos de personal · 2026-11-23

- `npm test`: **27 pruebas aprobadas**. El recorrido nuevo sobre esquema completo verifica conversión de roles, perfil nuevo, sesión/portal real, catálogo con campos permitidos y precisión exacta, denegación de RPC de gestión/costos/cuentas/métricas, bloqueo con JWT existente, desactivación, protección del administrador, permisos de Storage, sesión deduplicada y paginación de 30 entradas. Incluye emisión/anulación administrativa sobre todas las migraciones actuales.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/accesos.browser.mjs`: proxy, acciones, layout y páginas reales con Auth/DB simulados. Login por usuario/correo, portales comprobados, general sin menú privado, URL de administración denegada, bloqueo de ventana abierta, administrador sigue trabajando, creación/rollback solo de identidad nueva, desactivación individual, registro y manifest/PNG 192/512 públicos. Capturas revisadas a 1440/390. Sin cuentas remotas ni credenciales reales en fixtures.
- `node tests/facturacion.browser.mjs` y `node tests/redisenio.browser.mjs`: regresión aprobada con backend simulado, incluido favicon nuevo, precios/facturas, cobros/anulación, temas, inventario, fotos y gráficos.
- Las pruebas históricas de dominios hasta SQL 012 conservan su versión para verificar sus cuatro roles originales. SQL 013 los reemplaza intencionadamente por dos; el nuevo recorrido de seguridad comprueba el esquema completo y que los perfiles anteriores no conservan gestión. No se cambia la lógica monetaria de las migraciones aplicadas.
- No se aplicó SQL remoto ni se crearon usuarios en el Supabase del negocio. No existe configuración administrativa en este entorno. La activación y el registro de la persona solicitada requieren SQL 013 y panel conectado, o creación manual en Authentication con asignación posterior.

---

# Stock opcional y rendimiento · 2026-11-22

- `npm test`: **25 pruebas aprobadas**. Dos recorridos nuevos verifican SQL 012 con existencia cero, control apagado/activado, reservas, cambio de modo entre emisión/anulación, facturas anteriores, reintentos, permisos y versión. Se comprueban precisión decimal, días Caracas, comparación al mismo día/hora, cero sin porcentaje inventado y exclusión de borradores/anuladas/presupuestos/historia anterior.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/facturacion.browser.mjs`: backend simulado, listado → Anular → diálogo, cancelar diálogo, motivo/reembolso y anulación confirmada; Configuración activa/desactiva el descuento y refleja el estado guardado; editor indica modo. Conserva recorrido de emisión/cobros/historia/impresión a 1440/390.
- `node tests/redisenio.browser.mjs`: backend simulado, favicon real, hero retirado y gráficos diarios/semanales con selección por teclado, temas y 1440/390 sin desbordamiento. Revisión visual de las capturas. No son cifras de producción.
- Los tests financieros anteriores activan el control explícitamente para seguir verificando descuentos y falta de stock. La limpieza v1 se prueba sobre su esquema soportado hasta 011; con tablas nuevas aborta, como fue diseñada. No se modificó ni repitió esa utilidad aplicada.
- El propietario confirma importación reciente terminada. No se limpió, reimportó, facturó ni aplicó SQL remoto desde este entorno; SQL 012 queda para aplicación manual y Vercel Ready para comprobación remota.

---

# Limpieza de pruebas autorizada · 2026-11-22

- `npm test`: **23 pruebas aprobadas**; incluye dos recorridos nuevos en PGlite real para los scripts manuales de limpieza/recuperación. Se prueban base con todas las migraciones y base sin 007/010, datos importados, factura/cobros, compras, revisiones con identidad, columnas generadas e importes exactos. La limpieza conserva Auth, Storage, perfiles, filtros, fotos y auditoría; las copias no son accesibles al rol autenticado.
- El destino se vacía y se reinicia la numeración de prueba. La recuperación devuelve filas/valores originales y el próximo número de factura; no sustituye una importación nueva. Fallos por FK ajena/tablas desconocidas/007 parcial no dejan borrado ni copia parcial. Repetir limpieza se rechaza. Instalar 007 después y cargar cuatro conjuntos recientes devuelve stock y deuda nuevos sin duplicar.
- `npm run typecheck` y `npm run build`: correctos. No cambia la interfaz ni se agregan operaciones de borrado a la aplicación.
- Las utilidades no se ejecutan automáticamente por despliegue. No se conectó ni limpió un Supabase remoto, no se exportaron datos comerciales y no se tocó el sistema anterior. El propietario ejecuta la utilidad completa en SQL Editor del destino nuevo. Copia de recuperación en la misma base, sin sustituir un respaldo externo.

---

# Verificación vigente · 2026-11-22

- `npm test`: 21 pruebas aprobadas. Incluye SQL 011 real sobre PGlite sin 007: actualización sobre un borrador existente sin cambiar importes, emisión directa atómica y reintentos, precio de catálogo, contado/crédito, cobros parciales/completos sin sobrepago, anulación y reembolso de todos los cobros, versión, saldo histórico separado con correcciones, total global de 35 facturas en dos páginas, búsqueda y límites de fechas Caracas. Cantidad de cuatro decimales × precio de 80 cobrada íntegramente. Conserva pruebas anteriores de compras/importaciones/permisos.
- `npm run typecheck` y `npm run build`: correctos.
- `node tests/facturacion.browser.mjs`: recorrido del código real con sesión/backend simulados; teclado, búsqueda por palabras, cliente nuevo sin perder líneas, precio automático, contado/crédito, borrador, emisión directa revisada, abonos consecutivos del mismo monto con claves distintas, historial anterior y enlace de exportación exclusivo del origen, impresión con HTML escapado, claro/oscuro a 1440/390 sin errores ni desbordamiento. Revisión visual de editor y documento.
- `node tests/redisenio.browser.mjs`: regresión de temas, métricas, navegación de inventario, fotos/Storage simulado, logo y nuevo editor a 1440/390, aprobada.
- No se utilizaron datos comerciales en fixtures ni se ejecutaron ventas/cobros/importaciones reales. No se verificó Supabase remoto ni un despliegue Vercel Ready. Las capturas de navegador son locales y sintéticas, no demostración de datos vigentes del negocio.

---

# Pruebas de la entrega 1

Ejecutadas el 2026-11-15, sin acceso a bases reales.

## Resultado

- `npm run typecheck`: correcto.
- `npm run build`: correcto; 14 rutas y proxy. Funciona la compilación sin variables del proyecto y el acceso muestra conexión pendiente.
- `npm test`: cinco pruebas correctas.

## Cobertura técnica

1. Instalación completa en PostgreSQL embebido PGlite con extensiones reales unaccent y pg_trgm.
2. Búsqueda sin tildes y palabras en distinto orden; existencia inicial de cinco unidades.
3. Reintento de ajuste con la misma clave sin doble movimiento.
4. Rol ventas sin campo costo; escritura de stock y consulta directa de tablas bloqueadas. Usuario sin sesión bloqueado.
5. Estado de cuenta con 1.051 movimientos: última página accesible y saldo final calculado con todo el historial.
6. Importación rechazada ante diferencias de saldo; carga correcta de muestra sintética; repetición sin duplicados; stock de apertura conservado y rechazo de una segunda carga distinta sobre destino con datos.
7. Validación de CSV, encabezados, comas entrecomilladas, referencias rotas, IDs repetidos, negativos y precisión decimal.

## Pendiente de verificar

- Instalación final en Supabase real, Auth, permisos de todas las rutas y acceso con usuarios nuevos.
- Navegación visual completa en PC y teléfono. El Chromium local no pudo arrancar por restricciones del entorno (`socket() failed: Operation not permitted`); no se afirma una revisión visual realizada.
- Despliegue Vercel y despliegue automático desde GitHub de la cuenta de destino.
- Conciliación y carga de datos reales: NO realizadas. 104 diferencias y precisión superior a cuatro decimales bloquean la carga.
- Concurrencia de ventas/recepciones y restauración de respaldo corresponden a los módulos pendientes; no hay pruebas ficticias que los declaren correctos.

Las pruebas de PGlite validan SQL real pero no reproducen todas las particularidades del entorno Supabase/PostgREST. Es obligatoria una prueba en el proyecto nuevo antes de operar.

## Continuación: compatibilidades verificadas

- `npm test`: 6 pruebas aprobadas (ninguna omitida), incluyendo la migración nueva después de la base en PGlite.
- `npm run typecheck` y `npm run build`: correctos.
- Alta, edición, eliminación repetida sin doble auditoría, pertenencia al producto y duplicados ignorando tildes.
- Rechazo de rangos invertidos y universales contradictorios; años desconocidos no implican coincidencia de año.
- Filtro conjunto: Toyota 2010–2015 y Ford 2020–2025 no debe producir una coincidencia Toyota 2022.
- Roles administrador/inventario autorizados; ventas/lectura pueden consultar y no escribir; anon, sin sesión y usuario inactivo bloqueados. Tabla privada inaccesible directamente.
- 1.051 compatibilidades: 36 páginas, última fila accesible.
- Pendiente: navegación autenticada y prueba en Supabase independiente. No se verificó conexión remota ni datos reales.

## Identidad, proveedores y reportes

- 8 pruebas aprobadas: migraciones completas, CRUD de proveedores, filtrado sin tildes/estado/moneda, errores de validación, auditoría, usuario inactivo y permisos por rol.
- 1.051 proveedores: última página accesible. Inventario completo de 1.051 productos recuperado mediante el mismo colector que usan los reportes; lectura sin campos de costo.
- Métricas con reservas, mínimos y cuentas decimales exactas; USD/VES/COP separadas. Sin cuentas confidenciales para inventario/lectura; sin proveedores para ventas/lectura.
- Exportación rechaza truncamiento, duplicación de páginas y cambios de total. Sigue siendo posible que cambios simultáneos que no alteren IDs/conteos cambien valores entre páginas: no es un cierre contable transaccional.
- Tipos y compilación correctos. Chromium local: inicio HTTP 200 y logo cargado, escritorio 1440×1000 y móvil 390×844 sin desbordamiento horizontal; PNG con canal alfa.
- Sin revisión autenticada de formularios/exportaciones contra Supabase remoto, ni importación de datos reales. La web publicada quedó bloqueada por la red local (CONNECT 403).

## Publicación de la migración exacta

- `npm test`: 10 pruebas aprobadas, ninguna omitida. Las pruebas de la base original se mantienen para verificar su comportamiento histórico; las nuevas pruebas ejecutan las cuatro migraciones.
- `npm run typecheck` y `npm run build`: correctos.
- Migración 004: numeric sin escala fija, saldos según la vista aprobada, preservación del campo original, conciliación exacta antes/después, rechazos transaccionales, permisos e idempotencia con detección de reutilización de huella para otro contenido.
- Prueba privada de carga completa en PGlite aislado con los cuatro CSV recibidos: registros originales preservados, todos los importes de movimientos iguales a los originales, stock por producto igual al CSV y todos los saldos de clientes iguales a la simulación. Reintento sin duplicados. Los datos e informes detallados se mantienen fuera de Git.
- No se ejecutaron escrituras en Supabase remoto. No se afirma un despliegue Vercel exitoso solo por publicar en GitHub.

## Regresión del formulario de importación

- `node tests/importador.browser.mjs`: Chromium sobre fixture aislado del componente con datos sintéticos y API simulada; nunca conecta a Supabase. Requiere Chromium en /usr/bin/chromium o indicar CHROMIUM_PATH.
- Antes del cambio falla la comprobación de archivos retenidos (esperado uno, recibido cero). Después: analizar y confirmar envían los cuatro CSV y la huella, Confirmar exige aceptación, cambiar un archivo invalida la simulación y un error HTTP 502 mantiene archivos y muestra un aviso legible.
- `npm test`: diez pruebas correctas; `npm run typecheck` y `npm run build`: correctos. No se modificaron SQL ni reglas de dinero.

## Catálogo organizado tras importar

- `npm test`: 11 pruebas correctas. 005 se prueba sobre productos existentes, además de inserciones posteriores. Clasificación por nombre aunque la etiqueta original sea una marca, filtros combinados, año no inferido, personalización/restablecimiento, originales conservados, auditoría y permisos por rol.
- Grupos sobre 1.051 productos y última página accesible; las métricas y exportación completa siguen recuperando todos los registros. Las sugerencias se almacenan para evitar recalcular reglas en cada página.
- `node tests/catalogo.browser.mjs`: escritorio 1440 y móvil 390 sin desbordamiento; cambiar a vehículo, elegir Fiesta, reflejar el filtro en el selector y conservarlo en el enlace de retorno. Se probó también el catálogo con RPC 005 ausente. Fixture sintético y sesión simulada, sin escrituras remotas.
- La prueba de navegador detectó que los selectores no actualizaban defaultValue al navegar con enlaces; solucionado remontando el formulario cuando cambian los filtros en URL.
- Prueba privada: aplicar 005 después de cargar los CSV en PGlite aislado conserva originales, stock y saldos; los grupos de categoría cubren todo el catálogo vigente.
- No se ha ejecutado SQL 005 en el Supabase remoto desde este entorno.

## Facturación inicial y simplificación del tablero

- Nueva prueba SQL con todas las migraciones: presupuestos/borradores sin stock/cuenta/pagos, cliente/conceptos congelados al emitir, descuentos/gratuidad autorizados, precios de catálogo para ventas, impuesto 0, total decimal exacto, pago parcial, stock menos reservas, variantes repetidas agregadas, reintento sin duplicados y versión optimista del borrador.
- Anulación con reembolso obligatorio si hubo pago; stock y cuenta neutralizados mediante reversiones, sin borrar originales. Dos ventas compiten por stock insuficiente: la segunda se rechaza sin cargo, número ni salida parcial. PGlite valida estos casos secuenciales; falta prueba de sesiones concurrentes en Supabase independiente.
- Listado con más de mil documentos y controles por rol/usuario activo. Funciones y tablas privadas inaccesibles a roles no autorizados.
- Origen de POST: validación estricta de protocolo y Host, sin confiar en X-Forwarded-Host; admite desarrollo con 127.0.0.1 normalizado por Next. Rechaza orígenes ajenos, protocolo/puerto distinto, ruta en Origin o ausencia de cabecera.
- `node tests/facturacion.browser.mjs`: código real de componentes, API y acciones con backend/sesión sintéticos. Menú sin Importación, búsqueda, producto+servicio, pago inicial, guardado/revisión de borrador antes de emisión, impresión con escape HTML y 1440/390 px sin desbordamiento ni errores JavaScript. Sin operaciones reales.
- `node tests/catalogo.browser.mjs`: además comprueba minimizar/mostrar categorías y filtros, persistencia al recargar y buscador visible.
- No se afirma validez fiscal ni prueba de cobros reales, ni se aplicó SQL 006 remotamente.
- Resultado de la entrega: `npm test` ejecutó 13 pruebas correctas, sin omisiones. Facturación y catálogo pasaron sus recorridos de navegador con backend simulado; tipos y compilación correctos.

## Actualización posterior del origen

- 14 pruebas correctas, sin omisiones, incluidas las regresiones de inventario, facturación y carga inicial.
- Nueva prueba SQL de actualización: primera carga y luego altas de productos/clientes/movimientos/notas; stock ajustado por diferencia, precisión completa, reintento sin duplicación, versiones y reversiones financieras sin alterar el original.
- Preservación de clasificación personalizada y campos locales no afectados, bloqueo de conflictos sobre el mismo dato, archivos incompletos/antiguos y estado local cambiado desde la simulación. Roles no autorizados bloqueados.
- `node tests/importador.browser.mjs`: primera carga y actualización, cuatro archivos conservados, revisión enviada al confirmar, conflictos sin botón de confirmación y errores HTTP legibles. API simulada, sin escrituras remotas.
- Importar archivos queda restaurado temporalmente para administrador; no se oculta automáticamente. No se aplicó SQL ni se cargaron los CSV nuevos en la base real desde este entorno.

## Rediseño visual y analítica · 2026-11-17

- `npm test`: 15 pruebas aprobadas, sin omitidas. Nueva prueba SQL instala todas las migraciones, verifica conjuntos completos de costo/precio, ceros explícitos, datos faltantes, stock negativo, margen negativo, porcentaje ponderado, clasificación de Ford/NPR, filtros conjuntos y roles activos/inactivos. Las ventas se delimitan a días de Caracas, excluyen presupuestos/anuladas/borradores e historial. Verifica ranking, ticket sin ventas y rango inválido; lectura no recibe datos financieros y ventas no recibe costos.
- `npm run typecheck` y `npm run build`: aprobados.
- `node tests/redisenio.browser.mjs`: pantallas reales con sesión y datos sintéticos; temas claro/oscuro persistentes, selector del gráfico, historial separado, recorrido marca → modelo → pieza, conservación de marca al buscar y atajos contado/crédito. Resumen, inventario, reportes y nueva factura a 1440 y 390 px sin desbordamiento; se comprueban errores de hidratación. Capturas locales en test-results, excluidas de git.
- `node tests/catalogo.browser.mjs`: filtros, plegado persistente, grupos, retorno a ficha, 1440/390 y disponibilidad del catálogo con SQL pendiente.
- `node tests/facturacion.browser.mjs`: recorrido de cliente, piezas y servicios, guardar/revisar antes de emitir, impresión con escape HTML y 1440/390 sin errores ni desbordamiento; API y DB simuladas.
- Revisión visual de capturas en ambos temas. No hay credenciales del Supabase remoto en el entorno: no se aplicó SQL 008 ni se verificaron cifras reales del negocio. PostgreSQL embebido y simulación de navegador no sustituyen la aceptación con la sesión real del propietario después de activar el SQL nuevo.

## Filtros visuales, fotos y fallo de gráficos · 2026-11-17

- `npm test`: 17 pruebas aprobadas. SQL 009 probado expresamente con SQL 008 instalado y SQL 007 ausente: gráficos disponibles sin `procedencia_actual`. La prueba completa conserva margen, fechas Caracas, roles y exclusión de movimientos originales revertidos.
- Fotos: simulación local de las tablas Storage y RLS, bucket privado, lectura de usuarios activos, subida solo de administrador bajo su carpeta, ausencia de acceso directo al esquema, restricción de metadatos a archivos existentes y rechazo de rutas inválidas. Prueba de firma de JPG/PNG/WebP y rechazo de SVG/HTML. No se subieron fotos a Storage remoto.
- `node tests/redisenio.browser.mjs`: filtros principales sin desplegables, opción Disponible aplicada con un clic y conservada en URL; subida mediante el endpoint real con Storage/sesión simulados, refresco y foto visible; claro/oscuro, panel, inventario y reportes a 1440/390. Logo sin teléfono en acceso y tablero; con movimiento reducido no se anima. Captura del acceso centrado revisada visualmente. Datos y foto de prueba sintéticos.
- `node tests/catalogo.browser.mjs`: categorías/modelos, regreso a ficha, filtros y plegado persistentes; sin desbordamiento 1440/390; catálogo sigue disponible si falta clasificación.
- `npm run typecheck` y `npm run build`: aprobados. El recorrido de facturación anterior también pasó con el logo nuevo. El endpoint de fotos rechazó origen ajeno (403), rol ventas (403) y contenido SVG presentado como PNG (400), sin guardar metadatos.
- La corrección de los gráficos y las fotos en producción requieren aplicar SQL 009 una vez. Publicar el código no ejecuta esa consulta en Supabase ni confirma una carga real.

## Referencias de vehículos generadas por IA · 2026-11-17

- `npm test`: 17 pruebas aprobadas; sin cambios en SQL o reglas financieras. `npm run typecheck` y `npm run build`: aprobados.
- Navegador (`node tests/redisenio.browser.mjs`): imagen generada de ejemplo para Ford disponible; subir foto propia la sustituye y desaparece la referencia IA de esa tarjeta. La navegación marca/modelo/pieza y el formulario de subida continúan funcionando con sesión/Storage simulados.
- Galería real con 20 tarjetas y 20 enlaces PNG; comprobadas todas las imágenes cargadas con dimensiones naturales válidas. Revisión visual de las veinte imágenes en captura de galería. Inventario sigue sin desbordamiento en 1440/390.
- Recursos estáticos servidos mediante Next/Image para tarjetas/galería. Se conservan originales PNG menores de 3 MB, sin edición posterior; no se escribieron imágenes ni datos en Supabase remoto. No se verificó la generación real de los vehículos asociados a las piezas: las imágenes están etiquetadas como referencias IA.

## Compras y recepciones · 2026-11-17

- `npm test`: 20 pruebas aprobadas. Las nuevas pruebas instalan todas las migraciones y registran recepciones sobre productos existentes y nuevos: 5×100 genera +5 y deuda 500; precio de venta existente preservado, nuevo en NULL, último costo actualizado y costo histórico de recepción intacto. El asignador de precio modifica solo la venta, conservando costo, stock y deuda.
- Factura real ejecutada en PostgreSQL embebido después de recibir: guardar no descuenta; emitir descuenta unidades una sola vez y mantiene la deuda del proveedor. La prueba no usa una base real.
- Reintentos de recepción/pago no duplican. Mismo ID con datos distintos, referencia de compra repetida, productos inválidos/duplicados, cantidades negativas, costo faltante y sobrepago se rechazan sin efectos parciales.
- Anulación revierte stock/deuda y restaura costo; repetición idempotente. Bloquea pagos y movimientos posteriores. Roles: administrador/inventario reciben y consultan, solo administrador paga/anula; ventas/lectura y anon sin acceso, sin acceso directo a tablas.
- Paginación real comprobada con 35 compras, 35 productos y 35 pagos. Las páginas finales contienen el resto y conservan los totales globales; búsqueda de productos no cambia la deuda global. Importes de más de cuatro decimales y pago exacto de una deuda derivada de 84 decimales, sin redondeo.
- `node tests/compras.browser.mjs`: pantallas, endpoints y acciones reales con DB/sesión simuladas. Seleccionar existente, recibir 5×100, revisar sin escribir, confirmar stock/deuda, abonar 200, crear producto nuevo con venta pendiente y asignar venta 150 sin cambiar costo 100 ni cinco unidades. Rechaza petición de origen ajeno y roles sin permisos; 1440/390 sin desbordamiento. Revisión visual de cuenta/comprobante móvil.
- `node tests/redisenio.browser.mjs`: recorrido visual anterior aprobado; galería y fotos sin la etiqueta Referencia IA, con fotos propias prioritarias y funcionalidades existentes conservadas.
- Tipos y compilación comprobados. No se aplicó SQL 010 ni se registraron operaciones reales en el Supabase remoto desde este entorno. Concurrencia y operación final deberán aceptarse también sobre el entorno real; la prueba embebida no sustituye esa comprobación.
