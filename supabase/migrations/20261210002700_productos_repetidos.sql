-- SQL 027 · Productos repetidos: encontrar parecidos y papelera recuperable.
-- Aplicar una sola vez después de SQL 026. No borra productos ni toca facturas, compras
-- o cuentas de clientes: un producto "en la papelera" solo queda inactivo (activo=false)
-- y se puede restaurar. Sus existencias quedan guardadas tal cual.
begin;
do $$begin
 if to_regclass('alexmar.busqueda_catalogo') is null then raise exception 'Aplica primero SQL 026 (búsqueda más rápida).';end if;
end $$;

-- Pares que el propietario marcó como "no son repetidos" (a < b).
create table alexmar.repetidos_descartados(
 a uuid not null references alexmar.productos(id),
 b uuid not null references alexmar.productos(id),
 usuario_id uuid references auth.users,
 creado timestamptz not null default clock_timestamp(),
 primary key(a,b),check(a<b)
);
-- Quién envió o restauró cada producto de la papelera y por qué.
create table alexmar.papelera_productos(
 id bigint generated always as identity primary key,
 producto_id uuid not null references alexmar.productos(id),
 accion text not null check(accion in ('enviar','restaurar')),
 motivo text not null default '',
 usuario_id uuid references auth.users,
 creado timestamptz not null default clock_timestamp()
);
create index papelera_productos_producto on alexmar.papelera_productos(producto_id,creado desc);
do $$declare t text;begin foreach t in array array['repetidos_descartados','papelera_productos'] loop
 execute format('alter table alexmar.%I enable row level security',t);
 execute format('revoke all on alexmar.%I from public,anon,authenticated',t);
 execute format('create trigger auditar after insert or update or delete on alexmar.%I for each row execute function alexmar.auditar()',t);
end loop;end $$;

-- Nombre o referencia preparados para comparar: sin tildes, solo letras y números.
create function alexmar.clave_comparar(t text) returns text
language sql immutable set search_path=pg_catalog,alexmar as $$ select alexmar.texto_busqueda(alexmar.normalizar(t)) $$;
revoke all on function alexmar.clave_comparar(text) from public,anon,authenticated;

-- Grupos de posibles repetidos entre los productos activos.
-- p.umbral: parecido mínimo del nombre (0,40 a 0,95; por defecto 0,6).
-- Devuelve los pares parecidos y los datos de cada producto que aparece en ellos.
create function public.productos_repetidos(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar,extensions as $$
declare u numeric:=coalesce(nullif(p->>'umbral','')::numeric,0.6);r jsonb;
begin
 perform alexmar.exigir(array['administrador']);
 if u<0.4 or u>0.95 then raise exception 'El parecido debe estar entre 0,40 y 0,95.';end if;
 with base as materialized(
  select a.id,alexmar.clave_comparar(a.nombre) n,replace(alexmar.clave_comparar(a.nombre),' ','') nj,
   replace(alexmar.clave_comparar(a.referencia),' ','') ref
  from alexmar.productos a where a.activo
 ),comparados as(
  select x.id a,y.id b,(x.ref<>'' and length(x.ref)>=3 and x.ref=y.ref) misma_ref,(x.nj=y.nj) mismo,
   greatest(extensions.similarity(x.n,y.n),extensions.similarity(x.nj,y.nj)) sim
  from base x join base y on x.id<y.id
  where x.n<>'' and y.n<>''
 ),pares as materialized(
  select a,b,
   case when misma_ref then 'Misma referencia' when mismo then 'Mismo nombre' else 'Nombre parecido' end motivo,
   round(case when misma_ref or mismo then 1 else sim end::numeric,2) parecido
  from comparados c
  where (misma_ref or mismo or sim>=u)
   and not exists(select 1 from alexmar.repetidos_descartados d where d.a=c.a and d.b=c.b)
  order by 4 desc,1,2 limit 3000
 ),ids as(select a id from pares union select b from pares)
 select jsonb_build_object(
  'umbral',u,
  'pares',coalesce((select jsonb_agg(jsonb_build_object('a',a,'b',b,'motivo',motivo,'parecido',parecido) order by parecido desc,a,b) from pares),'[]'),
  'productos',coalesce((select jsonb_agg(jsonb_build_object(
    'id',c.id,'nombre',c.nombre,'referencia',c.referencia,'marca',c.marca,'categoria',c.categoria_grupo,
    'precio',c.precio,'fisico',c.fisico,'disponible',c.disponible,'creado',c.creado,
    'ventas',(select count(distinct l.venta_id) from alexmar.lineas_venta l join alexmar.ventas v on v.id=l.venta_id where l.variante_id=c.variante_id and v.estado<>'anulada'),
    'compras',(select count(*) from alexmar.lineas_compra l where l.variante_id=c.variante_id)
   ) order by c.nombre,c.id) from alexmar.catalogo_organizado c where c.id in(select id from ids)),'[]')
 ) into r;
 return r;
end $$;

-- Marcar (o desmarcar) dos productos como "no son repetidos".
create function public.descartar_repetidos(p jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare x uuid:=(p->>'a')::uuid;y uuid:=(p->>'b')::uuid;pa uuid;pb uuid;
begin
 perform alexmar.exigir(array['administrador']);
 if x is null or y is null or x=y then raise exception 'Indica dos productos distintos.';end if;
 pa:=least(x,y);pb:=greatest(x,y);
 if coalesce((p->>'deshacer')::boolean,false) then
  delete from alexmar.repetidos_descartados d where d.a=pa and d.b=pb;
 else
  if (select count(*) from alexmar.productos where id in(pa,pb))<>2 then raise exception 'Producto no encontrado.';end if;
  insert into alexmar.repetidos_descartados(a,b,usuario_id) values(pa,pb,auth.uid()) on conflict do nothing;
 end if;
end $$;

-- Enviar a la papelera (enviar=true) o restaurar (enviar=false). Nunca borra.
create function public.papelera_producto(p jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare i uuid:=(p->>'id')::uuid;enviar boolean:=coalesce((p->>'enviar')::boolean,true);act boolean;
begin
 perform alexmar.exigir(array['administrador']);
 select activo into act from alexmar.productos where id=i for update;
 if not found then raise exception 'Producto no encontrado.';end if;
 if enviar then
  if not act then return;end if;
  if exists(select 1 from alexmar.reservas r join alexmar.variantes v on v.id=r.variante_id where v.producto_id=i and r.estado='activa') then
   raise exception 'Este producto está apartado en una factura sin terminar. Termina o anula esa factura primero.';
  end if;
  update alexmar.productos set activo=false where id=i;
 else
  if act then return;end if;
  update alexmar.productos set activo=true where id=i;
 end if;
 insert into alexmar.papelera_productos(producto_id,accion,motivo,usuario_id)
 values(i,case when enviar then 'enviar' else 'restaurar' end,left(coalesce(p->>'motivo',''),500),auth.uid());
end $$;

-- Lista de la papelera (productos inactivos), con paginación real.
create function public.papelera_productos(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
declare tam integer:=least(greatest(coalesce(nullif(p->>'tam','')::integer,50),1),100);
 pag integer:=greatest(coalesce(nullif(p->>'pagina','')::integer,1),1);r jsonb;
begin
 perform alexmar.exigir(array['administrador']);
 with filas as(
  select c.id,c.nombre,c.referencia,c.marca,c.precio,c.fisico,
   (select max(x.creado) from alexmar.papelera_productos x where x.producto_id=c.id and x.accion='enviar') enviado,
   (select x.motivo from alexmar.papelera_productos x where x.producto_id=c.id and x.accion='enviar' order by x.creado desc limit 1) motivo
  from alexmar.catalogo_organizado c where not c.activo
 ),pagina as(select * from filas order by enviado desc nulls last,nombre,id offset (pag-1)*tam limit tam+1)
 select jsonb_build_object(
  'total',(select count(*) from alexmar.productos where not activo),
  'pagina',pag,
  'hay_mas',(select count(*) from pagina)>tam,
  'filas',coalesce((select jsonb_agg(to_jsonb(x) order by x.enviado desc nulls last,x.nombre,x.id)
    from (select * from pagina order by enviado desc nulls last,nombre,id limit tam) x),'[]')
 ) into r;
 return r;
end $$;

do $$declare f record;begin for f in select p.oid::regprocedure nombre from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname=any(array['productos_repetidos','descartar_repetidos','papelera_producto','papelera_productos']) loop
 execute format('revoke all on function %s from public,anon',f.nombre);
 execute format('grant execute on function %s to authenticated',f.nombre);
end loop;end $$;
commit;
