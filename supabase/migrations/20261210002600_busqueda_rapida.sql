-- SQL 026 · Búsqueda más rápida: el texto de búsqueda de cada producto se guarda preparado.
-- Aplicar una sola vez después de SQL 024. No cambia productos, precios ni existencias:
-- solo añade una tabla auxiliar que se mantiene sola y hace que los buscadores la usen.
-- Antes, cada letra escrita volvía a preparar (sin tildes, palabras unidas, etc.) el texto
-- de TODOS los productos; ahora se prepara una vez al guardar el producto.
begin;
do $$begin
 if to_regprocedure('alexmar.rango_texto(text,text)') is null then raise exception 'Aplica primero SQL 024 (búsqueda por aproximación).';end if;
end $$;

-- Texto completo de búsqueda de un producto (mismo contenido que catalogo_organizado.texto).
create function alexmar.texto_producto(p_id uuid) returns text
language sql stable set search_path=pg_catalog,alexmar,extensions as $$
 select alexmar.normalizar(a.nombre||' '||coalesce(a.descripcion,'')||' '||a.categoria||' '||a.compatibilidad||' '||a.marca||' '||a.referencia||' '||a.alias||' '||coalesce(c.categoria,a.categoria_sugerida)||' '||coalesce(array_to_string(c.vehiculos,' '),'')||' '||coalesce((select string_agg(x.marca||' '||x.modelo||' '||coalesce(x.anio_desde::text,''),' ') from alexmar.compatibilidades x where x.producto_id=a.id),''))
 from alexmar.productos a left join alexmar.clasificaciones_catalogo c on c.id=a.id where a.id=p_id
$$;
-- Texto donde se buscan los errores de escritura: palabras y también pares de palabras unidas.
create function alexmar.texto_aproximado(t text) returns text
language sql immutable set search_path=pg_catalog as $$
 select t||' '||regexp_replace(t,'(\S+) (\S+)','\1\2','g')||' '||regexp_replace(regexp_replace(t,'^\S+ ?',''),'(\S+) (\S+)','\1\2','g')
$$;

create table alexmar.busqueda_catalogo(
 producto_id uuid primary key references alexmar.productos(id) on delete cascade,
 texto text not null,      -- normalizado (igual que catalogo_organizado.texto)
 texto_b text not null,    -- texto_busqueda(texto): solo letras y números
 texto_aprox text not null -- texto_aproximado(texto_b)
);
alter table alexmar.busqueda_catalogo enable row level security;
revoke all on alexmar.busqueda_catalogo from public,anon,authenticated;

create function alexmar.preparar_busqueda(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar,extensions as $$
declare t text;b text;
begin
 t:=alexmar.texto_producto(p_id);
 if t is null then delete from alexmar.busqueda_catalogo where producto_id=p_id;return;end if;
 b:=alexmar.texto_busqueda(t);
 insert into alexmar.busqueda_catalogo values(p_id,t,b,alexmar.texto_aproximado(b))
 on conflict(producto_id) do update set texto=excluded.texto,texto_b=excluded.texto_b,texto_aprox=excluded.texto_aprox;
end $$;
create function alexmar.preparar_busqueda_disparador() returns trigger
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare n jsonb:=case when tg_op<>'DELETE' then to_jsonb(new) end;o jsonb:=case when tg_op<>'INSERT' then to_jsonb(old) end;
 campo text:=case when tg_table_name='compatibilidades' then 'producto_id' else 'id' end;
begin
 if n is not null then perform alexmar.preparar_busqueda((n->>campo)::uuid);end if;
 if o is not null and (n is null or o->>campo<>n->>campo) then perform alexmar.preparar_busqueda((o->>campo)::uuid);end if;
 return null;
end $$;
revoke all on function alexmar.texto_producto(uuid),alexmar.texto_aproximado(text),alexmar.preparar_busqueda(uuid),alexmar.preparar_busqueda_disparador() from public,anon,authenticated;
create trigger preparar_busqueda after insert or update on alexmar.productos
 for each row execute function alexmar.preparar_busqueda_disparador();
create trigger preparar_busqueda after insert or update or delete on alexmar.clasificaciones_catalogo
 for each row execute function alexmar.preparar_busqueda_disparador();
create trigger preparar_busqueda after insert or update or delete on alexmar.compatibilidades
 for each row execute function alexmar.preparar_busqueda_disparador();
-- Preparar los productos que ya existen.
insert into alexmar.busqueda_catalogo
select id,t,alexmar.texto_busqueda(t),alexmar.texto_aproximado(alexmar.texto_busqueda(t))
from (select a.id,alexmar.texto_producto(a.id) t from alexmar.productos a) x;

-- El catálogo toma el texto ya preparado (solo lo calcula si faltara).
create or replace view alexmar.catalogo_organizado as
with base as (
 select a.*,v.id variante_id,v.precio,v.costo,v.minimo,
 coalesce(c.categoria,a.categoria_sugerida) categoria_grupo,
 coalesce(c.vehiculos,a.vehiculos_sugeridos) vehiculos,
 (c.categoria is not null) clasificacion_manual,
 coalesce((select sum(cantidad) from alexmar.movimientos_stock where variante_id=v.id),0) fisico,
 coalesce((select sum(cantidad) from alexmar.reservas where variante_id=v.id and estado='activa'),0) reservado,
 coalesce(b.texto,alexmar.texto_producto(a.id)) texto
 from alexmar.productos a join alexmar.variantes v on v.producto_id=a.id and v.nombre='Principal'
 left join alexmar.clasificaciones_catalogo c on c.id=a.id
 left join alexmar.busqueda_catalogo b on b.producto_id=a.id
) select base.*,fisico-reservado disponible from base;
revoke all on alexmar.catalogo_organizado from public,anon,authenticated;

-- Rango con el texto ya preparado. ap = texto_aproximado(t); si llega nulo se calcula solo cuando hace falta.
-- Mismo criterio que SQL 024 (0 igual, 1 empieza, 2 inicio de palabra, 3 dentro, 4 aproximado, 9 nada).
create function alexmar.rango_texto(t text, q text, ap text) returns integer
language plpgsql immutable set search_path=pg_catalog,alexmar,extensions as $$
declare qc text;tc text;w text;dentro boolean:=true;inicio boolean:=true;
begin
 if coalesce(q,'')='' then return 2;end if;
 t:=coalesce(t,'');tc:=replace(t,' ','');qc:=replace(q,' ','');
 foreach w in array string_to_array(q,' ') loop
  if strpos(tc,w)=0 then dentro:=false;exit;end if;
 end loop;
 if not dentro and strpos(tc,qc)=0 then
  foreach w in array string_to_array(q,' ') loop
   if strpos(tc,w)=0 then
    if length(w)<4 then return 9;end if;
    if ap is null then ap:=alexmar.texto_aproximado(t);end if;
    if extensions.word_similarity(w,ap)<0.55 then return 9;end if;
   end if;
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
create or replace function alexmar.rango_texto(t text, q text) returns integer
language sql immutable set search_path=pg_catalog,alexmar as $$ select alexmar.rango_texto(t,q,null) $$;
revoke all on function alexmar.rango_texto(text,text,text) from public,anon,authenticated;

do $$declare f text;begin
 -- Inventario y demás filtros de productos: usar el texto preparado.
 f:=pg_get_functiondef('alexmar.filtrar_catalogo(jsonb)'::regprocedure);
 if strpos(f,$o$(coalesce(p->>'q','')='' or alexmar.rango_busqueda(a.texto,p->>'q')<9)$o$)=0 then raise exception 'Versión inesperada de filtrar_catalogo (¿falta SQL 024?).';end if;
 execute replace(f,$o$(coalesce(p->>'q','')='' or alexmar.rango_busqueda(a.texto,p->>'q')<9)$o$,
  $n$(coalesce(p->>'q','')='' or coalesce((select alexmar.rango_texto(b.texto_b,alexmar.texto_busqueda(left(p->>'q',200)),b.texto_aprox) from alexmar.busqueda_catalogo b where b.producto_id=a.id),alexmar.rango_busqueda(a.texto,p->>'q'))<9)$n$);

 -- Buscador de productos (ventas, compras, inventario).
 f:=pg_get_functiondef('public.buscar_productos(jsonb)'::regprocedure);
 if strpos(f,$o$alexmar.rango_texto(trim(regexp_replace(c.texto,'[^a-z0-9]+',' ','g')),qb) end rango_texto from alexmar.filtrar_catalogo(p-'q') c offset 0$o$)=0 then raise exception 'Versión inesperada de buscar_productos (¿falta SQL 024?).';end if;
 execute replace(f,$o$alexmar.rango_texto(trim(regexp_replace(c.texto,'[^a-z0-9]+',' ','g')),qb) end rango_texto from alexmar.filtrar_catalogo(p-'q') c offset 0$o$,
  $n$alexmar.rango_texto(coalesce(b.texto_b,alexmar.texto_busqueda(c.texto)),qb,b.texto_aprox) end rango_texto from alexmar.filtrar_catalogo(p-'q') c left join alexmar.busqueda_catalogo b on b.producto_id=c.id offset 0$n$);
end $$;
commit;
