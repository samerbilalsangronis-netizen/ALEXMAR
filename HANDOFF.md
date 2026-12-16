# HANDOFF · ALEXMAR

## Cambio de sección más rápido · 2026-12-16

El propietario notó hasta 8 s al pasar de una sección a otra. Cada página repetía la verificación: el proxy hacía `getUser` + `mi_perfil` y luego `sesion()` en el diseño volvía a hacer `getUser` + `mi_perfil` (+ `registrar_ingreso`), todo en serie antes de los datos de la página. Medido con un Supabase simulado: /panel pasó de 8 a 6 consultas (5 si el proyecto usa claves de firma asimétricas, porque `getClaims` verifica sin red).

- `src/proxy.ts`: `getClaims` en vez de `getUser`; borra siempre la cabecera interna `x-alexmar-perfil-verificado` que llegue del navegador y, si `mi_perfil` aprueba, la pone con el perfil comprobado.
- `src/lib/supabase.ts` `sesion()`: usa esa cabecera; si falta (p. ej. /api/acceso/estado), vuelve a `getClaims` + `mi_perfil`. `registrar_ingreso` sigue igual.
- `src/app/(privado)/loading.tsx`: «Cargando…» inmediato al tocar el menú (antes la pantalla quedaba quieta).

Sin SQL. Pendiente: confirmar región de Supabase; si no es Washington (iad1, la región actual de las funciones de Vercel), poner la misma región en Vercel.

## Solo Rendimiento en el menú · 2026-12-14

El propietario pidió «de momento» dejar solo Rendimiento. Se quitó Reportes del menú y el acceso «03 / Reportes» del panel. La página /reportes y su API siguen en el código (para volver a mostrarla basta reponer la línea en `src/components/navegacion.tsx`). Sin SQL.

## Eliminar productos pendientes de precio · 2026-12-14

Pedido: botón para eliminar productos desde «Pendientes de precio» (Inventario con precio=sin). Sin SQL nuevo: reutiliza `papelera_producto` de SQL 027 (activo=false, recuperable en Productos repetidos → Papelera; motivo «Eliminado desde Inventario»). Solo administrador: la página pasa la acción `eliminarDesdeLista` a `ResultadosInventario`, que muestra «Eliminar» con confirmación en línea en las tarjetas sin precio y quita la tarjeta al confirmar. Verificación: 81 pruebas, typecheck, build y `tests/catalogo.browser.mjs` (ahora acepta CHROMIUM; caso administrador con cancelar/eliminar a 1440/390).

## Estado actual (leer primero) · 2026-12-11

- **Base y despliegue:** Next.js 16 + Supabase nuevo + Vercel. SQL **001–029 aplicados** (030 nuevo, de la venta con varios productos y gastos; confirmar con el propietario): el propietario ejecutó la consulta de solo lectura `VERIFICAR_SQL_INSTALADOS.sql` (001–027 SÍ) y luego aplicó 028+029. SQL nuevo va en `supabase/migrations` con el número siguiente (031); el propietario prefiere un solo SQL combinado por entrega.
- **Accesos:** administrador = todo; General (`lectura`) solo `/consulta`. Rol verificado en proxy, servidor y DB.
- **Dos tiendas:** Tovar y Pueblo Llano, mismo catálogo y precios, existencias separadas; tienda elegida en cookie `alexmar_tienda` (encabezado `x-tienda`). Traspasos con «Pasar a …» no cuentan como venta.
- **Ventas:** control diario de ingresos (contado + abonos = dinero que entró; crédito va a la cuenta del cliente sin ser ingreso). Editor único: carga rápida de 15 filas.
- **Clientes:** una cuenta general por cliente, historial con pestañas, «Limpiar cuenta» por bloques, PDF/WhatsApp.
- **Inventario:** filtros en barra compacta; el buscador pide solo la lista (`/api/inventario/productos`); ficha con un botón «Cambiar existencia»; productos repetidos y papelera.
- **Estilos:** `src/app/globals.css` solo importa `src/app/estilos/NN-*.css` en orden; el orden importa (cada archivo puede ajustar a los anteriores). Estilos nuevos: en el archivo de su pantalla o en uno nuevo al final. `25-estilo-compacto.css` (estilo compacto elegido por el propietario) va último y ajusta tamaños y colores de todos los anteriores.
- **Pruebas:** `npm test`, `npm run typecheck`, `npm run build`. Navegador: `CHROMIUM=/ruta node tests/X.browser.mjs`. `accesos.browser.mjs` y `redisenio.browser.mjs` ya fallaban en main (simulaciones desactualizadas).
- **Pendiente con el propietario:** (1) conciliación de abonos del corte del sistema anterior: se le pidió confirmar si los saldos cuadran; (2) él revisa si unir Rendimiento y Reportes (Reportes aún dice que compras/proveedores «no están disponibles», texto viejo); (3) «Importar archivos» quedó al final de Configuración.
- **Historial:** entregas hasta el 2026-11-26 en [docs/historial](docs/historial/HANDOFF_hasta_2026-11-26.md). Decisiones vigentes en DECISIONES.md.

## Asistente por voz «Alex» (parte 1 de 2) · 2026-12-12

- Menú «Asistente Alex» (`/asistente`, solo administración y ventas). Botón «Hablar» (dictado del navegador, es-VE) y botón «Escuchar «Alex» siempre» (escucha continua mientras la pantalla esté abierta; se reenciende sola y pide mantener la pantalla encendida). También se puede escribir la orden.
- `POST /api/asistente` entiende la frase y busca cliente/producto con `buscar_clientes`/`buscar_productos`. No guarda nada. Con `ANTHROPIC_API_KEY` en Vercel usa Claude (`claude-haiku-5-5`, herramienta «orden», 12 s de espera); sin clave o si falla usa reglas sencillas (`src/lib/asistente.ts`, «modo de prueba»).
- Órdenes: «precio» (muestra y dice el precio) y «cargar» (tarjeta para elegir cliente y producto, cantidad, precio y nota; «Confirmar y cargar» usa `/api/facturacion/rapida` a crédito, abono 0). La nota («Lo llevó su hija») va como separador de la línea en la hoja del cliente. Con «Alex» siempre activo: «Alex, confirma» / «Alex, cancela».
- 2026-12-12 (ajuste tras la primera prueba): nueva orden «cuenta» («la cuenta de Armando Rujano», «cuánto debe…»): lee el saldo con `estado_cliente` (solo lectura) y enlaza a la hoja. Precios dichos de más formas («dame el precio…», «… cuánto cuesta»). Si el dictado cambia una palabra y no hay resultados, se busca de nuevo quitando una palabra cada vez (`busquedasRespaldo`) y se avisa «los más parecidos».
- 2026-12-14: Anthropic no acepta cuentas de Venezuela. El asistente ahora usa Google Gemini si existe `GEMINI_API_KEY` en Vercel (modelo `gemini-3.5-flash-lite` (si Google lo retira, prueba `gemini-3.1-flash-lite` y `gemini-3.6-flash`), se puede cambiar con `GEMINI_MODEL`; respuesta JSON con esquema). Orden de preferencia: Gemini, luego `ANTHROPIC_API_KEY`, luego modo de prueba.
- 2026-12-14 (tras probar con Gemini): nueva orden «inventario» («qué bombillos tengo», «cuántos filtros quedan»): lista hasta 30 productos con existencia y precio (solo lectura). Búsqueda prueba también en singular. Si la IA falla se muestra «usé el modo sencillo» con el motivo (p. ej. «Gemini respondió 400: …») y queda en los registros de Vercel como `[asistente]`. Si la IA dice «desconocido» pero las reglas sencillas entienden, se usan las reglas.
- 2026-12-14: más órdenes. «abono» (cliente, monto, método; usa `/api/clientes/abonar` con el saldo leído como `saldo_esperado`), «venta» de contado (producto, cantidad, método; `/api/facturacion/rapida` contado cobrada completa), «gasto» (monto, concepto, método; acción `registrarGasto`). Las tres muestran tarjeta y guardan solo al confirmar, con una clave por tarjeta para no duplicar. «hora» (hora de Venezuela) y «clima» de la tienda elegida (MET Norway `api.met.no`, gratis también comercial, cita «Datos: MET Norway»). Montos dictados: «1.500» = 1500, «35,50» = 35.50.
- «me repites», «repítelo», «otra vez»: vuelve a decir la última respuesta sin llamar a la IA.
- Preguntas generales («de qué color es la bandera»): con IA, orden «general» con una respuesta corta (máx. 400 caracteres) que se muestra y se dice; aviso «puede equivocarse». Nunca guarda nada ni inventa datos de la tienda. Sin IA no existe.
- Sin SQL. Pendiente parte 2: app Android con palabra de activación para escuchar con la app cerrada (Redmi Note 8 fijo).

- 2026-12-16: «Modo práctica» en /asistente (casilla, se recuerda en el navegador con alexmar_alex_practica). Alex interpreta y busca datos reales, pero al confirmar no llama a ninguna API de guardado ni a registrarGasto.
- 2026-12-16: con una tarjeta abierta, Alex acepta correcciones cortas («por Binance», «mejor 150», «que sean 3») con correccionOrden en vez de empezar otra orden; «confirma»/«cancela» funcionan también escritos o con el botón Hablar.
- 2026-12-16 (SQL 032): Alex conversa (la pantalla manda los últimos 12 turnos; respuestas largas si se pide explicar o debatir), recuerda («Alex, recuerda que…» → asistente_recordar, con tarjeta; lista «Lo que Alex recuerda» con Borrar), responde con los números del negocio (acción «negocio»: control_ventas de hoy, 7 días, este mes y mes anterior + asistente_resumen, segunda llamada a la IA solo con esos datos) y aprende otro nombre del producto si se corrige en la tarjeta (asistente_aprender_nombre → alias). Si Gemini da 503/500/429 prueba el siguiente modelo. Sin SQL 032 todo sigue funcionando, sin memoria ni resumen.

## Enviar una nota por WhatsApp como imagen · 2026-12-12

- Cada tarjeta de Notas tiene «Enviar como imagen». La nota se dibuja en el navegador (`src/components/compartir-nota.tsx`, cálculo de líneas en `src/lib/nota-imagen.ts`) como PNG de 1080 px de ancho con logo, fecha, título, colores, resaltados y stickers. No pasa por el servidor ni guarda nada; no lleva SQL.
- Vista previa en un cuadro. En móviles con «compartir archivos» (Android/Chrome) aparece «Enviar por WhatsApp» y abre la lista de apps; donde no se puede (computadora), «Descargar imagen». Notas largas se reparten en varias imágenes de 32 líneas.
- Pruebas: `tests/nota-imagen.test.ts` y `tests/notas.browser.mjs` (vista previa, ancho 1080, descarga). Pendiente probar el botón de compartir en un Android real.

## Ventas: balance del día a la derecha · 2026-12-14

Pedido: en el recuadro verde «Dinero que entró» (izquierda) mostrar a la derecha el total de ingresos y egresos del día. Se añadió `.ventas-balance` (Ingresos = `resumen.entro`, Egresos = proveedores + gastos, Queda = `resumen.queda`), sigue el periodo D/S/M/A y la tienda elegidos. En móvil va debajo, a todo el ancho. Solo pantalla, sin SQL.

## Vender lo que no está en el inventario y revisarlo después · 2026-12-12

Pedido: si se vende algo que no está en el inventario (ej. «Milan»), la venta debe registrarse igual y el producto quedar en una sección para revisar: agregarlo como nuevo o unirlo con el producto que ya existe con otro nombre, para que la próxima vez el buscador lo encuentre. (Descartado: el alta directa desde «Vender» del primer intento de PR 14.)
- «Vender» termina con «Vender «…» aunque no esté en el inventario» → `/facturacion/nueva?nombre=…`: fila 1 con ese nombre y sin producto (línea `producto_pendiente`, cola `productos_sin_cargar`).
- «Productos sin cargar» pasa a llamarse «Productos por revisar» (`/inventario/pendientes`), con dos opciones por tarjeta: «Ya lo tengo con otro nombre: unir» (`vincular_producto_pendiente`) y «Es nuevo: agregarlo al inventario» (`registrar_producto_pendiente`). Ventas muestra un enlace al administrador cuando hay pendientes.
- SQL 031 NUEVO después de 030 (`20261212003100_recordar_otro_nombre.sql`, copia en `docs/sql/SQL_031_otro_nombre.sql`): disparador en `productos_sin_cargar` que, al resolverse, agrega el nombre escrito en la venta al `alias` del producto si aún no está (el disparador de SQL 026 actualiza la búsqueda).

## Buscador de Ventas para vender · 2026-12-11

Problema del propietario: escribió «goma de puerta» en el buscador de Ventas para vender y se abrió la factura vieja V-000040 (con productos que no eligió). Ese buscador era el de ventas anteriores y cada resultado enlazaba a su factura; no se creó nada. Cambio: arriba de Ventas hay un buscador grande «Vender: escribe el producto» (`src/components/vender-rapido.tsx`, usa `/api/facturacion/buscar?tipo=productos`, muestra existencias de la tienda actual) que abre `/facturacion/nueva?producto=<id>` con ese producto en la fila 1 para seguir agregando. «Buscar en ventas anteriores» queda plegado debajo; sus resultados ya no son enlaces completos, solo un pequeño «Ver factura». Estilos en `estilos/24-vender-rapido.css`. Sin SQL.

## Estilo compacto y líneas más visibles · 2026-12-11

Pedido: «mucho espacio que se podría aprovechar» y en el tema claro las líneas y separadores casi no se ven. Se mostraron dos propuestas (capturas antes/después) y el propietario eligió la B (la más compacta). Todo va en un archivo nuevo, `src/app/estilos/25-estilo-compacto.css`, importado al final: no se tocaron los demás archivos (evita choques con otros trabajos). Tema claro: bordes `#aab3bf`, fondo `#e6e9ee`, texto y gris más oscuros; tema oscuro: bordes algo más claros. Botones y campos de 34 px (antes 44–46), paneles y tarjetas con menos relleno y esquinas de 6 px, tablas con encabezado marcado y filas alternas, menú lateral de 184 px, catálogo con tarjetas pequeñas (5 por fila a 1440 px, 2 por fila en teléfono). En teléfono el logo es más pequeño y la franja superior queda en una sola línea.

Verificación: npm test, typecheck, build y `catalogo.browser.mjs` pasan; capturas a 1440/390 de Rendimiento, Inventario, Registrar venta y Reportes sin desbordamiento. `redisenio.browser.mjs` sigue fallando igual que en main (Buscar cliente en /facturacion/nueva).

## Venta con varios productos y gastos del negocio · 2026-12-11

Pedido: al vender, Samer sentía que tras elegir un producto «se lanzaba la factura» y no podía sumar varios (antena Milan + goma de pedal + antena PSTEL); quiere que funcione como la hoja del cliente: se carga y queda registrada. Además: una sección de gastos del negocio (ej. pan para la merienda) como salida de dinero.

Cambios: el editor rápido ya no tiene paso «Revisar venta»; el botón dice «Registrar venta (N productos)» y guarda directo, igual que «Agregar a la cuenta». Datos del comprobante plegados. En móvil (≤760 px) cada fila es una tarjeta (producto; cantidad, precio y quitar; total) sin desplazamiento lateral y solo se ve una fila vacía (aparece la siguiente al llenar). SQL 030 NUEVO después de 029: tabla `gastos` (tienda, método, concepto; quitar = marca `anulado`), `registrar_gasto(p)` (admin/ventas, idempotente), `quitar_gasto(id)` (admin) y `control_ventas` con `gastos` (lista, resumen, por tienda, métodos y «queda en caja»). Ventas: tarjeta «Salió dinero», sección «Gastos del negocio» con «Registrar gasto».

Verificación: 73 pruebas (gastos en `tests/ventas-tiendas.test.ts`), typecheck, build y `facturacion.browser.mjs` (varios productos en 390 px, gasto registrar/quitar). Pendiente: el propietario aplica 030.
## Estilos por pantalla y notas internas más cortas · 2026-12-11

`globals.css` (4.595 líneas) se partió en 22 archivos `src/app/estilos/NN-nombre.css` en el MISMO orden original, importados con `@import`: el CSS compilado es idéntico salvo espacios (comprobado comparando el build antes/después). No se reordenaron ni fusionaron reglas repetidas para no cambiar nada visible. Las pruebas de navegador copian `src/app/estilos` a su app de prueba y aceptan `CHROMIUM`. HANDOFF se acortó: lo anterior al 2026-11-26 está en docs/historial sin cambios.

## Sin avisos de «activar SQL» (001–029) · 2026-12-11

El propietario ejecutó `VERIFICAR_SQL_INSTALADOS.sql` (consulta de solo lectura; copia en la carpeta del proyecto) y confirmó 001–027 instalados. Se quitaron las pantallas `ActivarFacturacion`, `ActivarRapida`, `ActivarCompras` y el `Activar` de repetidos, los avisos de SQL 005/008/009/012/013/014 y los mensajes «Aplica el SQL 0xx» de las API y acciones: ahora cualquier error de la base se muestra tal cual en vez de disfrazarse de falta de instalación. `facturacion/nueva` y la cuenta del cliente ya no consultan `configuracion_facturacion` solo para comprobar la versión. Tras unir PR 8 (Samer aplicó 028+029) también se quitaron los avisos de 028 (abonos desde la hoja) y 029 (Ventas). Se mantienen: `version_accesos === 13` (seguridad) y la herramienta de importación. Prueba eliminada: catálogo «sin SQL 005». `tests/accesos.browser.mjs` ya fallaba en main («Export sesion doesn't exist»), igual que `redisenio`.

## Un solo botón «Cambiar existencia» en la ficha de producto · 2026-12-11

Pedido del propietario: unir «Mover existencia» y «Ajustar existencia por conteo». `MoverExistencia` muestra un único botón que abre un diálogo con cuatro opciones: Agregar, Retirar, Ajustar por conteo (usa la acción `ajustarStock` de siempre, en la tienda actual) y Pasar a la otra tienda. Se quitó el panel plegable de conteo de la ficha. Sin SQL. Prueba en `tests/facturacion.browser.mjs`.

## Menú sin «Importar archivos» y buscador del inventario solo con la lista · 2026-12-11

Pedido del propietario tras la revisión general: retirar «Importar archivos» del menú (ya no se usa a diario) y dejarlo como enlace al final de Configuración (la ruta /migracion sigue existiendo); también se quitó del panel «Todo a un paso». Inventario: al escribir en el buscador ya no se vuelve a armar la pantalla en el servidor. `FormularioVivo` acepta `soloLista` (aquí `["q"]`): si solo cambió ese campo, actualiza la URL con `history.replaceState`; `ResultadosInventario` (cliente) pide `GET /api/inventario/productos` (solo administrador, verificación en paralelo, filtros en `lib/lista-inventario.ts`), muestra la lista al momento y luego hace `router.refresh()` en segundo plano para poner al día menús, conteos, chips y enlaces sin parpadeo. Cualquier otro filtro sigue navegando como antes. Prueba: `tests/catalogo.browser.mjs` (comprueba que se usa la API y que los enlaces conservan la búsqueda). Sin SQL.
## Dos tiendas y Ventas como control diario · 2026-12-11

Pedido del propietario: Ventas no sirve para su negocio a crédito (se contaba doble: la venta a crédito y luego el pago). Quiere Ventas como control: por día ver lo vendido de contado, lo que salió a crédito a cada cliente (baja del inventario pero NO es ingreso), los abonos recibidos y lo que resta; botones D/S/M/A; buscador por producto o cliente sin salir de Ventas; pagos a proveedores como salida. Además tiene dos negocios, Tovar y Pueblo Llano: al entrar se elige la tienda; catálogo y precios únicos, existencias separadas por tienda (lo actual = Tovar; Pueblo Llano empieza en 0).

SQL 029 NUEVO después de 028: columna `tienda` ('tovar'|'pueblo_llano', existentes = tovar) en ventas, pagos_venta, abonos_cuenta, movimientos_cuenta, pagos_compra, compras y movimientos_stock. `alexmar.tienda_actual()` lee el encabezado `x-tienda` que envía `src/lib/supabase.ts` desde la cookie `alexmar_tienda` (o `alexmar.tienda` de la transacción). Los movimientos de stock ligados a un documento toman la tienda del documento (disparador `asignar_tienda`: venta/anulación/edición/pendiente → venta; compra → compra; sincronización → Tovar). Las lecturas de stock de emitir_venta, editar_factura_cuenta, vincular_producto_pendiente, anular/editar_compra, mover_existencia, ajustar_stock, kardex, ficha_producto (devuelve `tienda` y `existencias`) y la vista `catalogo_organizado` cuentan solo su tienda (parche por texto exacto vía `pg_get_functiondef`; si el texto no coincide, no instala nada). Nuevas: `pasar_mercancia(p)` (traslado, no es venta) y `control_ventas(p)` (dinero que entró = cobros de facturas + abonos a deuda sin factura; crédito aparte; por tienda; métodos; proveedores; búsqueda en todas las fechas). `metricas_generales` sigue sumando ambas tiendas.

Interfaz: selector de tienda en la franja superior (y ventana obligatoria si no hay cookie); `/facturacion` reescrita como control diario; `/facturacion/nueva` solo usa el editor rápido (se retiró EditorVenta de borradores y `tabla-facturas.tsx`); ficha de producto con existencia por tienda, conteo por tienda y botón «Pasar a …».

Verificación: 73 pruebas (nueva `tests/ventas-tiendas.test.ts`), typecheck, build; facturacion, compras, notas, catalogo y repetidos `.browser.mjs` correctos con CHROMIUM=/opt/pw-browsers/chromium (los browser tests fijan la cookie de tienda). `accesos` y `redisenio` ya fallaban en main. Pendiente: el propietario aplica 028+029 (un solo bloque).

## Ficha del cliente ordenada y factura general única · 2026-12-11

Pedido del propietario: la ficha tenía tres historiales (completo, anterior, facturas), filtros, panel de abonos y muchos botones. Pidió: un solo historial con pestañas; quitar «Editar abonos» y poner un lápiz al pasar el mouse junto a cada abono o producto; y que un cliente a crédito tenga UNA sola factura general (no factura 1, 2, 3 del mismo cliente), generada con un botón pequeño de impresora arriba a la derecha que ofrezca WhatsApp y PDF.

Interfaz: cabecera con «Agregar productos», «Registrar abono» y botón impresora (sin «Editar abonos» ni selector «Cuenta completa / Una factura registrada»). Historial en un solo panel con pestañas «Cuenta actual» y «Cuentas anteriores (n)» (antes «Historial anterior»; papelera dentro) y «Filtrar» plegado (fechas, moneda, CSV). Se quitó «Historial de facturas del cliente» y el panel `?vista=abonos` (`panel-abonos-cliente.tsx` eliminado). Lápiz (`.lapiz-fila`, visible al pasar el mouse; en táctil siempre visible tenue): en cada producto abre la edición de su carga; en cada abono abre «Corregir abono» (`lapiz-abono.tsx` → `/api/clientes/abonos/fila`). La hoja y el PDF no muestran números internos V-… (`descripcionHoja`). PDF titulado «FACTURA», archivo `factura-alexmar-<id>.pdf`.

Decisión: las ventas internas por carga se conservan (inventario, edición, Facturación general); solo dejan de mostrarse como facturas separadas en la ficha del cliente. Fusionarlas en la base no fue necesario.

SQL 028 NUEVO después de 025 (y 021): `public.abono_de_fila(cliente, movimiento)` solo lectura (admin); devuelve `estado_abono` del abono original de una fila verde (abono de cuenta, corrección, cobro de factura o histórico). Sin 028 el lápiz de abonos muestra el aviso para aplicarlo; el resto funciona.

Verificación: 71 pruebas (2 nuevas en tests/cuenta-general.test.ts), typecheck, build y `CHROMIUM=/opt/pw-browsers/chromium node tests/facturacion.browser.mjs` correcto (se actualizó su simulación: faltaba `cortes_cliente` desde 025 y las filas de la hoja). Pendiente: el propietario aplica 028.

## Productos repetidos y papelera · 2026-12-10

Pedido: «siento que tengo productos repetidos… revisa el inventario, busca similitudes y dame la opción de eliminar productos». Se ofreció también unir existencias; el propietario eligió **solo papelera** (sin mover stock entre productos). Sin acceso a los datos reales: se construyó la herramienta, no se revisó su inventario desde desarrollo.

SQL 027 NUEVO después de 026: `productos_repetidos(p)` (admin) compara los productos activos por nombre sin tildes/símbolos (pg_trgm, con y sin espacios) y por referencia igual (3+ caracteres); devuelve pares (motivo, parecido) y datos de cada producto (precio, stock, ventas no anuladas, compras). Umbral 0,40–0,95, por defecto 0,6; máximo 3.000 pares. `descartar_repetidos` guarda «no son repetidos» (tabla `repetidos_descartados`, a<b). `papelera_producto` pone activo=false/true (nunca borra; rechaza productos con reserva activa) y registra quién/por qué en `papelera_productos`. `papelera_productos(p)` lista inactivos con paginación real (hay_mas). Facturas, compras, existencias y cuentas no cambian.

Interfaz: Inventario → «Productos repetidos» (solo administrador): grupos (unión de pares en `src/lib/repetidos.ts`), nivel Muy parecidos/Parecidos/Algo parecidos, botón Papelera por producto, «No son repetidos» por grupo y pestaña Papelera con Restaurar. Sin 027 muestra el aviso para activarlo.

Verificación: 69 pruebas (nueva `tests/productos-repetidos.test.ts`), typecheck y build; `CHROMIUM=/opt/pw-browsers/chromium node tests/repetidos.browser.mjs` correcto (1440/390). Medición PGlite 1.008 productos: ~4 s (comparación de todos contra todos; Postgres real debería ser bastante más rápido). Si el inventario crece mucho, considerar precalcular la clave de nombre con índice de trigramas. Pendiente: el propietario aplica 027 en SQL Editor.

## Búsqueda más rápida · 2026-12-10

Pedido: «revisa por qué está como lento el sistema de búsqueda». Causas: (1) en Inventario cada letra recarga la página y `sesion()` se ejecutaba 4 veces (layout, página y cada `consultar`), cada una con getUser + mi_perfil + registrar_ingreso, más fotos en serie; (2) en DB `catalogo_organizado.texto` y el texto de 024 se recalculaban para todos los productos en cada búsqueda. Cambios: `sesion` con React `cache`, fotos en paralelo, APIs de búsqueda de facturación/compras con verificación y búsqueda en paralelo (sin devolver datos si falla); SQL 026 NUEVO tras 024: tabla `busqueda_catalogo` (texto, texto_b, texto_aprox) con disparadores, vista usando el texto guardado y `rango_texto(t,q,ap)`. Medición PGlite 1.000 productos: buscar_productos «eco» 51→35 ms, «ekosport» 101→67 ms; grupos_inventario 162–225→101–114 ms (5.000: 2×). Pendiente: el propietario aplica 024 y 026.

## Búsqueda por aproximación · 2026-12-10

Pedido: buscar por aproximación en todas las secciones; al escribir «eco» deben aparecer ya los resultados más parecidos a «eco sport». La interfaz ya buscaba mientras se escribe (FormularioVivo 220 ms, sugerencias 140 ms); el problema era el criterio en DB: clientes/proveedores no unían palabras («ecospor» no hallaba «Eco Sport»), productos no toleraba espacios en errores («ekosport»), y el orden no priorizaba inicio de palabra.

SQL 024 NUEVO después de 023, sin cambios de datos ni de frontend: `texto_busqueda`, `patron_busqueda` (espacio opcional entre letras), `parecido_busqueda` (pg_trgm sobre texto y pares de palabras unidas), `rango_texto` y `rango_busqueda` redefinida (0 exacto, 1 empieza, 2 inicio de palabra, 3 dentro de palabra, 4 aproximado con palabras de 4+ letras y similitud ≥0,55, 9 nada). Parches verificados: filtrar_catalogo, buscar_productos (rango del texto una vez por producto, consulta normalizada una vez, selección materializada; aproximado = rango 5–6), buscar_clientes/proveedores (aproximado = 4). buscar_ventas, catalogo_general y ficha_proveedor_compras ya usaban rango_busqueda.

Verificación: 59 pruebas (nueva `tests/busqueda-aproximada.test.ts`), typecheck y build. Medición PGlite con 1.000 productos: 80–150 ms por búsqueda frente a 90–120 ms antes (sin la materialización llegaba a 750 ms). Sin SQL remoto. Pendiente: el propietario aplica 024; Supabase real puede diferir en tiempos, revisar si el inventario crece mucho (posible índice o columna precalculada).
## Hoja del cliente como cuenta general y «Limpiar cuenta» · 2026-12-10

Pedido del propietario: cada carga aparecía como factura aparte y un abono grande se veía partido («Cobro factura V-…» + «Abono de cuenta»). Quiere una sola cuenta: productos y abonos en una lista, abonos en verde, total = cargos − abonos. Además, con la cuenta pagada, un botón para dejar la hoja en blanco conservando el historial abajo, con papelera. Confirmó ambas cosas antes de editar. Decisión: las facturas siguen existiendo por dentro (inventario, Facturación, comprobantes); no se fusionan en una factura única.

SQL 025 NUEVO después de 023 (independiente de 024): `alexmar.movimientos_hoja` agrupa al mostrar los asientos de un mismo abono de cuenta o corrección (enlace por `aplicaciones`; cobros por venta+importe+momento) en una fila «Abono · método»; no modifica asientos. `alexmar.hoja_cuenta` = lógica vigente de `estado_cliente` (022) + bloque por cortes; `estado_cliente` (misma firma) muestra el bloque actual y `final` sigue siendo el saldo real total. Tabla `cortes_cuenta`; `limpiar_cuenta_cliente` (admin, saldo 0 en todas las monedas, idempotente), `papelera_corte_cliente` (oculta/restaura, nunca borra), `cortes_cliente`, `estado_corte_cliente`. Pruebas en tests/cuenta-general.test.ts.

Interfaz: productos en filas planas con fecha y saldo acumulado, «Editar» en la primera fila de cada carga, abonos en verde (pantalla, PDF e impresión), «Limpiar cuenta» solo con saldo 0, sección «Historial anterior» con Ver / Enviar a papelera / Restaurar. Sin 025 la hoja funciona sin limpieza. PDF: cada producto en su propia fila (aplanarCuenta) y abonos en una fila verde. CSV: abonos en una fila; cada carga sigue en una fila con sus productos en la descripción.

Pendiente: el propietario aplica 025 en SQL Editor y recarga el despliegue.

## Catálogo: filtros en una barra compacta · 2026-12-09

Pedido del propietario: los bloques «Categorías y vehículos» y «Filtros personalizados» ocupaban mucho alto y obligaban a deslizar para ver los primeros productos. Ahora el buscador y los filtros comparten un solo panel: botones pequeños (Vehículo, Pieza, Disponibilidad, Precio, Ordenar, Más filtros, Explorar con fotos, Guardadas) que abren menús flotantes encima de los resultados, sin empujarlos. Los filtros aplicados se ven como chips en línea con «Limpiar». Orden=relevancia y estado=activos ya no aparecen como chips porque son los valores por defecto. En el teléfono la barra se desliza de lado y cada menú sale desde abajo. El explorador con fotos y la subida de fotos de vehículo siguen dentro de «Explorar con fotos». Sin SQL nuevo.

Componente nuevo `src/components/menu-barra.tsx` (cierra al elegir, al pulsar fuera o con Escape; un menú a la vez). `FormularioVivo` ignora ahora los campos de archivo para que subir una foto no dispare una búsqueda.

Verificación: 57 pruebas, typecheck y build correctos; `tests/catalogo.browser.mjs` actualizado y aprobado (primer producto visible sin desplazarse, menú, chip, Limpiar, Escape, grupos por vehículo, 1440/390 sin desbordamiento). La parte de inventario de `tests/redisenio.browser.mjs` está adaptada y aprueba; ese archivo ya fallaba antes de este cambio en `/facturacion/nueva` (simulación sin SQL 018), sin relación con el catálogo.

## Factura en lista, separadores y edición directa · 2026-12-09

Pedido del propietario: en la cuenta del cliente la factura se veía como párrafo; quiere lista de productos, botón **Agregar productos**, separadores dentro de la misma factura (ej. «Cargo 1722», «Tritón»), cargar sin confirmaciones y poder editar después. Decisiones confirmadas por el propietario: separador = fila-título dentro de una factura (no grupos de cuenta independientes); guardado = un solo botón directo.

SQL 023 NUEVO después de 022: columna `lineas_venta.seccion`; `emitir_factura_rapida` la conserva; `lineas_cuenta_cliente` (admin) devuelve líneas de las facturas visibles; `editar_factura_cuenta` (admin, crédito vigente, versión, idempotencia por clave, registro privado `ediciones_factura`) reemplaza líneas de la MISMA venta, ajusta el CARGO 'Factura …' al total nuevo, ajusta stock por diferencia neta (claves `edicion-venta:`), sincroniza Productos sin cargar y verifica saldo. Rechaza total < pagado/abono inicial, stock insuficiente, quitar líneas ya completadas en inventario y cargos no conciliables. `anular_venta` redefinida para devolver la salida neta (emisión + vínculo de pendientes + ediciones). `ficha_venta` añade `seccion` por parche verificado; la factura impresa muestra títulos.

Interfaz: historial con fila de factura + filas por producto + títulos con subtotal + enlace Editar; editor de edición con filas existentes, nombre fijo para productos del inventario, «Fija» para líneas completadas, agregar producto/separador. Carga desde la cuenta sin revisión («Agregar a la cuenta»); contado conserva revisión. Sin 023 se mantiene la descripción anterior y no aparecen separadores/Editar. Ver docs/FACTURA_LISTA_EDITAR.md.

Verificación: 57 pruebas (nueva `tests/lineas-factura.test.ts`), typecheck y build correctos; `CHROMIUM=/opt/pw-browsers/chromium node tests/facturacion.browser.mjs` correcto con separador, guardado directo, lista en historial y dos ediciones. La prueba de navegador acepta ahora la variable CHROMIUM (por defecto /usr/bin/chromium). No se ejecutó SQL remoto ni se tocaron datos reales.

Pendiente: el propietario aplica solo 023 en SQL Editor y recarga el despliegue Listo. El PDF de estado de cuenta (documento_cuenta_pdf) sigue mostrando la descripción en una línea; no se modificó en esta entrega. La conciliación del corte sigue sin resolver.

## Pasar una factura de contado a crédito · 2026-12-05

El propietario pidió pasar una factura guardada de contado a la cuenta de un cliente nuevo porque no recibió pago. Identificación de factura y nombre están en el chat; NO copiar datos reales a repositorio/fixtures/docs. Se verificó el enlace con el cliente HTTP habitual y se denegó en proxy (403 antes de cargar), sin sesión/credenciales Supabase ni herramientas de escritorio controlable disponibles. No se leyó ni modificó el documento real. El código permite concretar la operación desde la sesión del propietario.

SQL 022 NUEVO después de 021: RPC administrativa pasar_factura_a_credito(jsonb), snapshot original privado, lista de pagos compensados, motivo/actor/idempotencia. Conserva venta/número/fecha/líneas/importes/stock/reservas/pendientes. Crea cliente junto con conversión o selecciona existente; compensa cobro por cada método previo y registra solo abono real, cero por defecto. Cuenta anterior, si cambia, queda compensada para ese documento sin afectar otras deudas. Validaciones de versión, estado, saldo, confirmación, abono real, cliente activo; rollback íntegro y reintentos sin duplicar. Cambia firma para impedir reemisión accidental con el contenido anterior. Los cobros compensados quedan no editables en el editor de abonos de 021; nuevos cobros reales continúan gestionables.

Ficha de factura: Pasar a crédito para admin/confirmada/contado, nuevo cliente o búsqueda de existente, abono real, motivo y revisar/confirmar. Después muestra el cambio y enlace a cuenta. No requiere reingresar los productos. La venta sigue en los reportes como venta a crédito; cobros/saldo sí cambian. No confundir con anular el documento. Ver docs/PASAR_FACTURA_CREDITO.md.

Verificación: 55 pruebas SQL/lógica correctas, tipos/build y navegador con componentes/endpoints reales y DB simulada. Casos: contado con/sin cuenta, destino igual/diferente, correcciones previas, pagos por método, abono real, integridad del documento/stock, anulaciones posteriores, bloqueo de doble reversión, versiones/idempotencia/permisos/rollback. Navegador verifica convertir la venta existente, saldo/enlace a cliente y rol General denegado. Corregida espera del test de pendientes: esperar también la cantidad de tarjetas renderizadas antes de editar la siguiente, no solo el archivo mock actualizado.

Código publicable bajo autorización vigente. El propietario debe aplicar solo 022 si 021 ya está instalado, recargar despliegue Listo y confirmar la conversión real desde su factura. No se creó el cliente real desde desarrollo. No limpiar, reimportar ni modificar origen. El corte/conciliación anterior no queda resuelto por esta entrega. Un push no confirma Vercel Ready.
