-- SQL 024 · Búsqueda por aproximación mientras se escribe, igual en todo el sistema.
-- Aplicar una sola vez después de SQL 023. No modifica migraciones anteriores.
begin;
do $$begin
 if to_regclass('alexmar.ediciones_factura') is null then raise exception 'Aplica primero SQL 023 (factura en lista y edición).';end if;
end $$;

-- Texto comparable: sin tildes, minúsculas y solo letras/números separados por un espacio
-- ("Eco-Sport", "ECO SPORT" y "eco sport" quedan iguales).
create function alexmar.texto_busqueda(t text) returns text
language sql immutable set search_path=pg_catalog,alexmar,extensions as $$
 select trim(regexp_replace(alexmar.normalizar(t),'[^a-z0-9]+',' ','g'))
$$;
-- Patrón que admite un espacio opcional entre letras: "ecosport" encuentra "eco sport" y al revés.
create function alexmar.patron_busqueda(w text) returns text
language sql immutable set search_path=pg_catalog as $$
 select regexp_replace(w,'(.)','\1 ?','g')
$$;

-- Parecido de una palabra con el texto, también uniendo cada par de palabras seguidas
-- ("ekosport" se parece a "eco sport").
create function alexmar.parecido_busqueda(w text,t text) returns real
language sql immutable set search_path=pg_catalog,alexmar,extensions as $$
 select extensions.word_similarity(w,t||' '||regexp_replace(t,'(\S+) (\S+)','\1\2','g')||' '||regexp_replace(regexp_replace(t,'^\S+ ?',''),'(\S+) (\S+)','\1\2','g'))
$$;

-- Rango común (menor = más parecido; 9 = no coincide):
-- 0 igual o empieza por la búsqueda completa · 1 empieza por lo escrito
-- 2 cada palabra escrita es el inicio de una palabra · 3 aparece dentro de una palabra
-- 4 aproximado por parecido (errores de escritura, palabras de 4+ letras).
-- Primero comparaciones simples (strpos sobre el texto sin espacios) y solo después expresiones regulares.
-- rango_texto recibe ambos textos ya preparados con texto_busqueda (se prepara una vez por consulta).
create function alexmar.rango_texto(t text, q text) returns integer
language plpgsql immutable set search_path=pg_catalog,alexmar,extensions as $$
declare qc text;tc text;w text;dentro boolean:=true;inicio boolean:=true;
begin
 if coalesce(q,'')='' then return 2;end if;
 t:=coalesce(t,'');tc:=replace(t,' ','');qc:=replace(q,' ','');
 foreach w in array string_to_array(q,' ') loop
  if strpos(tc,w)=0 then dentro:=false;exit;end if;
 end loop;
 if not dentro and strpos(tc,qc)=0 then
  -- Sin coincidencia literal: solo parecido, con palabras de 4 letras o más.
  foreach w in array string_to_array(q,' ') loop
   if strpos(tc,w)=0 and (length(w)<4 or alexmar.parecido_busqueda(w,t)<0.55) then return 9;end if;
  end loop;
  return 4;
 end if;
 if t=q or starts_with(t,q||' ') then return 0;end if;
 if starts_with(tc,qc) and t ~ ('^'||alexmar.patron_busqueda(qc)) then return 1;end if;
 if t ~ ('(^| )'||alexmar.patron_busqueda(qc)) then return 2;end if;
 if dentro then
  foreach w in array string_to_array(q,' ') loop
   if not t ~ ('(^| )'||alexmar.patron_busqueda(w)) then inicio:=false;exit;end if;
  end loop;
  if inicio then return 2;end if;
 end if;
 return 3;
end $$;
create or replace function alexmar.rango_busqueda(texto text, consulta text) returns integer
language sql immutable set search_path=pg_catalog,alexmar,extensions as $$
 select alexmar.rango_texto(alexmar.texto_busqueda(texto),alexmar.texto_busqueda(left(consulta,200)))
$$;
revoke all on function alexmar.rango_texto(text,text),alexmar.parecido_busqueda(text,text),alexmar.texto_busqueda(text),alexmar.patron_busqueda(text),alexmar.rango_busqueda(text,text) from public,anon,authenticated;

-- Aplicar el rango común en cada buscador, comprobando la versión instalada antes de cambiarla.
do $$declare f text;begin
 -- Productos: Inventario, Ventas, Compras, Reportes y Productos sin cargar.
 f:=pg_get_functiondef('alexmar.filtrar_catalogo(jsonb)'::regprocedure);
 if strpos(f,$o$(coalesce(p->>'q','')='' or not exists(select 1 from unnest(string_to_array(alexmar.normalizar(p->>'q'),' ')) palabra where strpos(a.texto,palabra)=0) or extensions.word_similarity(alexmar.normalizar(p->>'q'),a.texto)>0.45)$o$)=0 then raise exception 'Versión inesperada de filtrar_catalogo.';end if;
 f:=replace(f,$o$(coalesce(p->>'q','')='' or not exists(select 1 from unnest(string_to_array(alexmar.normalizar(p->>'q'),' ')) palabra where strpos(a.texto,palabra)=0) or extensions.word_similarity(alexmar.normalizar(p->>'q'),a.texto)>0.45)$o$,
  $n$(coalesce(p->>'q','')='' or alexmar.rango_busqueda(a.texto,p->>'q')<9)$n$);
 execute f;

 f:=pg_get_functiondef('public.buscar_productos(jsonb)'::regprocedure);
 if strpos(f,$o$case when q=alexmar.normalizar(referencia) and q<>'' then 0 when q=alexmar.normalizar(nombre) then 1 when not exists(select 1 from unnest(string_to_array(q,' ')) palabra where strpos(texto,palabra)=0) then 2 else 3 end rango$o$)=0
  or strpos(f,$o$'aproximado',rango=3$o$)=0 then raise exception 'Versión inesperada de buscar_productos.';end if;
 -- Referencia exacta primero; luego el nombre pesa más que el resto del texto.
 f:=replace(f,$o$case when q=alexmar.normalizar(referencia) and q<>'' then 0 when q=alexmar.normalizar(nombre) then 1 when not exists(select 1 from unnest(string_to_array(q,' ')) palabra where strpos(texto,palabra)=0) then 2 else 3 end rango$o$,
  $n$case when q='' then 2 when q=alexmar.normalizar(referencia) then 0 else 1+least(alexmar.rango_texto(alexmar.texto_busqueda(nombre),qb),rango_texto+1) end rango$n$);
 -- El parecido con todo el texto se calcula una sola vez por producto y filtra aquí.
 if strpos(f,'from alexmar.filtrar_catalogo(p) a')=0 then raise exception 'Versión inesperada de buscar_productos.';end if;
 f:=replace(f,'from alexmar.filtrar_catalogo(p) a',$n$from(select c.*,case when q='' then 2 else alexmar.rango_texto(trim(regexp_replace(c.texto,'[^a-z0-9]+',' ','g')),qb) end rango_texto from alexmar.filtrar_catalogo(p-'q') c offset 0) a where a.rango_texto<9$n$);
 -- Calcular la selección una vez; se usa para el orden, el total y las páginas.
 if strpos(f,'with seleccion as not materialized (')=0 then raise exception 'Versión inesperada de buscar_productos.';end if;
 f:=replace(f,'with seleccion as not materialized (','with seleccion as materialized (');
 if strpos(f,$o$q text:=alexmar.normalizar(p->>'q');$o$)=0 then raise exception 'Versión inesperada de buscar_productos.';end if;
 f:=replace(f,$o$q text:=alexmar.normalizar(p->>'q');$o$,$n$q text:=alexmar.normalizar(p->>'q');qb text:=alexmar.texto_busqueda(left(p->>'q',200));$n$);
 f:=replace(f,$o$'aproximado',rango=3$o$,$n$'aproximado',rango between 5 and 6$n$);
 execute f;

 -- Clientes y proveedores: el aviso de aproximación pasa al nuevo nivel 4.
 foreach f in array array['public.buscar_clientes(jsonb)','public.buscar_proveedores(jsonb)'] loop
  f:=pg_get_functiondef(f::regprocedure);
  if strpos(f,'rango=3 aproximado')=0 then raise exception 'Versión inesperada de un buscador de personas.';end if;
  execute replace(f,'rango=3 aproximado','rango=4 aproximado');
 end loop;

end $$;
-- buscar_ventas, catalogo_general y ficha_proveedor_compras (desde SQL 020) ya usan alexmar.rango_busqueda y quedan actualizados.
commit;
