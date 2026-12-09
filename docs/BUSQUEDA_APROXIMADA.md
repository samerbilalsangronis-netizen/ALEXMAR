# Búsqueda por aproximación mientras escribes · SQL 024

Todos los buscadores usan el mismo criterio y muestran primero lo más parecido desde las primeras letras. Al escribir «eco» ya aparecen arriba los productos o clientes con «Eco Sport», «Ecosport» o «Eco-Sport».

## Activación

Aplicar completo y una sola vez [SQL 024](../supabase/migrations/20261210002400_busqueda_aproximada.sql) en **Supabase nuevo → SQL Editor → New query → Run**. Requiere SQL 023. No hace falta volver a publicar la aplicación: el cambio está en la base de datos y funciona en cuanto termina el SQL. No modifica productos, clientes ni ventas.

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
