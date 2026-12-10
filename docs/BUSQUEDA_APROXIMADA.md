# Búsqueda por aproximación mientras escribes · SQL 024

Todos los buscadores usan el mismo criterio y muestran primero lo más parecido desde las primeras letras. Al escribir «eco» ya aparecen arriba los productos o clientes con «Eco Sport», «Ecosport» o «Eco-Sport».

## Activación

En **Supabase nuevo → SQL Editor → New query**, pegar completo y pulsar **Run**, en este orden:

1. [SQL 024](../supabase/migrations/20261210002400_busqueda_aproximada.sql) (requiere SQL 023). Si responde que algo «already exists», ya estaba aplicado: pasar al 2.
2. [SQL 026](../supabase/migrations/20261210002600_busqueda_rapida.sql) (requiere 024): guarda preparado el texto de búsqueda de cada producto para que no se recalcule en cada letra.

No modifican productos, clientes ni ventas.

## Velocidad (2026-12-10)

La búsqueda se sentía lenta por dos motivos:

- **Página**: cada letra escrita en Inventario recargaba la página en el servidor y verificaba el usuario cuatro veces (diseño, página y cada consulta: getUser, mi_perfil y registrar_ingreso). Ahora `sesion()` se comparte en la misma carga (React `cache`) y las fotos de vehículos se piden a la vez que los productos. Los buscadores de vender y compras piden usuario, permiso y resultados a la vez y solo responden si la verificación pasa.
- **Base de datos**: el texto de cada producto (sin tildes, compatibilidades, palabras unidas) se recalculaba para todo el inventario en cada búsqueda. SQL 026 lo guarda en `alexmar.busqueda_catalogo`, actualizado por disparadores en productos, clasificaciones y compatibilidades.

## Dónde aplica

- Productos: Inventario, buscador de productos al vender o agregar productos a un cliente, Compras/recepciones, Reportes y Productos sin cargar.
- Clientes, Proveedores, Ventas (por cliente, documento, teléfono o producto vendido), compras de un proveedor y Consulta general.

## Cómo ordena

1. Igual a lo escrito, o empieza por todo lo escrito.
2. Cada palabra escrita es el inicio de una palabra del producto o cliente («eco» → «Eco Sport», «Ecosport», «Econoline»).
3. Lo escrito aparece dentro de una palabra («eco» → «Decorativa»): al final de la lista.
4. Parecido aproximado por errores de escritura en palabras de 4 letras o más («ekosport», «bombiyo», «silverao», «filtor»). Se marca como aproximado.

Mayúsculas, tildes, guiones y espacios no importan: «ecosport», «eco sport» y «Eco-Sport» encuentran lo mismo. Palabras muy cortas con error («eko») no se adivinan, para no llenar la lista de resultados sin relación. La referencia exacta de un producto sigue apareciendo primero.

La pantalla ya buscaba mientras se escribe (sin Enter); este cambio mejora qué aparece y en qué orden.

## Verificación

`tests/busqueda-aproximada.test.ts` instala todas las migraciones y prueba cada nivel, espacios/guiones opcionales, errores de escritura, productos, clientes, proveedores, ventas y permisos. Con 1.000 productos sintéticos la búsqueda de productos tarda lo mismo o menos que antes (la selección se calcula una vez en lugar de tres).
