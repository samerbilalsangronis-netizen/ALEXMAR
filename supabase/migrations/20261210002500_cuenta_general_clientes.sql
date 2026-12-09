-- SQL 025 · Hoja del cliente como cuenta general y "Limpiar cuenta".
-- Aplicar una sola vez después de SQL 023 (024 es independiente). No borra ni mueve datos:
-- 1) Cada abono se muestra en una sola fila por el monto recibido, aunque por dentro se aplique
--    a varias facturas. Los asientos originales no cambian; solo se agrupan al mostrarlos.
-- 2) Con saldo 0 se puede limpiar la cuenta: la hoja empieza en blanco y lo anterior queda en
--    bloques del historial, que se pueden enviar a la papelera y restaurar. Nada se borra.
begin;
do $$begin
 if to_regprocedure('public.lineas_cuenta_cliente(uuid,uuid[])') is null then raise exception 'Aplica primero SQL 023 (factura en lista).';end if;
 if strpos(pg_get_functiondef('public.estado_cliente(uuid,date,date,integer,text)'::regprocedure),'ajuste_cargo')=0 then raise exception 'Aplica primero SQL 022 (pasar factura a crédito).';end if;
end $$;

-- Movimientos vigentes del cliente con cada abono reunido en una fila.
-- Un abono de cuenta (o su corrección) genera un asiento por cada factura a la que se aplicó;
-- aquí se juntan por el registro del abono. Los demás movimientos pasan sin cambios.
create function alexmar.movimientos_hoja(p_cliente uuid) returns setof alexmar.movimientos_cuenta
language sql stable security definer set search_path=pg_catalog,alexmar as $$
 with base as(select * from alexmar.movimientos_cuenta where cliente_id=p_cliente and activo),
 apps as(
  select 'a:'||a.id grupo,x app,a.metodo,a.referencia,'Abono'::text etiqueta
  from alexmar.abonos_cuenta a cross join lateral jsonb_array_elements(a.aplicaciones) x where a.cliente_id=p_cliente
  union all
  select 'c:'||c.id,x,c.metodo,c.referencia,'Abono corregido'
  from alexmar.correcciones_abono c cross join lateral jsonb_array_elements(c.aplicaciones) x where c.cliente_id=p_cliente
 ),
 enlaces as(
  select (app->>'movimiento_id')::uuid mov,grupo,metodo,referencia,etiqueta from apps where app ? 'movimiento_id'
  union all
  -- cobrar_factura no guarda el pago en el asiento: mismo documento, importe y momento de la transacción.
  select m.id,ap.grupo,ap.metodo,ap.referencia,ap.etiqueta from apps ap
  join alexmar.pagos_venta pv on pv.id=(ap.app->>'pago_id')::uuid and pv.tipo='cobro'
  join base m on m.venta_id=pv.venta_id and m.tipo='ABONO' and m.origen is null and m.monto=pv.monto and m.fecha=pv.creado and m.descripcion like 'Cobro factura %'
  where ap.app ? 'pago_id'
 ),
 claves as(
  select m.*,coalesce(e.grupo,
    case when m.origen='correccion_abono' and m.tipo='CARGO' and m.datos_originales->>'paso'='reversion' and m.datos_originales ? 'correccion_id'
     then 'r:'||(m.datos_originales->>'correccion_id') end,
    m.id::text) grupo,e.metodo,e.referencia,e.etiqueta
  from base m left join lateral(select * from enlaces e where e.mov=m.id limit 1) e on true
 ),
 agrupado as(
  select c.*,sum(c.monto) over(partition by c.grupo) total,count(*) over(partition by c.grupo) partes,
   row_number() over(partition by c.grupo order by c.fecha,c.id) rn
  from claves c
 )
 select (jsonb_populate_record(null::alexmar.movimientos_cuenta,
  case when a.partes=1 and a.etiqueta is null then to_jsonb(a)
  else to_jsonb(a)||jsonb_build_object('monto',a.total,
   'venta_id',case when a.etiqueta is null then a.venta_id end,
   'descripcion',case when a.etiqueta is null then a.descripcion
    else a.etiqueta||' · '||a.metodo||case when coalesce(a.referencia,'')<>'' then ' · '||a.referencia else '' end end) end)).*
 from agrupado a where a.rn=1
$$;
revoke all on function alexmar.movimientos_hoja(uuid) from public,anon,authenticated;

-- Cada limpieza cierra un bloque del historial. La papelera solo lo oculta.
create table alexmar.cortes_cuenta(
 id uuid primary key,cliente_id uuid not null references alexmar.clientes,
 hasta timestamptz not null,cargos numeric not null,abonos numeric not null,movimientos integer not null,
 firma text not null,usuario_id uuid not null references auth.users,creado timestamptz not null default clock_timestamp(),
 papelera timestamptz,papelera_usuario uuid references auth.users,
 unique(cliente_id,hasta)
);
alter table alexmar.cortes_cuenta enable row level security;
revoke all on alexmar.cortes_cuenta from public,anon,authenticated;
create trigger auditar after insert or update on alexmar.cortes_cuenta for each row execute function alexmar.auditar();

-- Hoja de un bloque: el actual (p_corte nulo, después de la última limpieza) o uno anterior.
-- El saldo de cada fila sigue siendo el acumulado real de toda la cuenta.
create function alexmar.hoja_cuenta(p_id uuid,p_desde date,p_hasta date,p_pagina integer,p_moneda text,p_corte uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
declare r jsonb;n integer:=greatest(1,coalesce(p_pagina,1));inicio timestamptz;fin timestamptz;
begin
 perform alexmar.exigir(array['administrador','ventas']);
 if p_desde>p_hasta then raise exception 'El inicio debe ser anterior al final.';end if;
 if p_corte is null then
  select max(hasta) into inicio from alexmar.cortes_cuenta where cliente_id=p_id;
 else
  select hasta into fin from alexmar.cortes_cuenta where id=p_corte and cliente_id=p_id;
  if fin is null then raise exception 'Historial no encontrado.';end if;
  select max(hasta) into inicio from alexmar.cortes_cuenta where cliente_id=p_id and hasta<fin;
 end if;
 with t as(select id,fecha,case when venta_id is not null and tipo='CARGO' and descripcion like 'Factura %' then descripcion||coalesce((select ' · '||string_agg(l.descripcion||' ('||l.cantidad::text||' × '||l.precio::text||' USD)','; ' order by l.orden) from alexmar.lineas_venta l where l.venta_id=m.venta_id),'') else descripcion end descripcion,
   tipo,monto::text importe,coalesce(origen='correccion_abono',false) ajuste_abono,coalesce(origen='traslado_cargo_credito',false) ajuste_cargo,
   datos_originales->>'cantidad' cantidad,datos_originales->>'precio_unitario' precio_unitario,
   case when tipo='CARGO' then monto when tipo='ABONO' then -monto else 0 end firmado,
   (inicio is null or fecha>inicio) and (fin is null or fecha<=fin) bloque
  from alexmar.movimientos_hoja(p_id) m where moneda=p_moneda),
 acumulados as(select *,sum(firmado) over(order by fecha,id)::text saldo from t),
 filtrados as(select * from acumulados where bloque and (p_desde is null or (fecha at time zone 'America/Caracas')::date>=p_desde) and (p_hasta is null or (fecha at time zone 'America/Caracas')::date<=p_hasta)),
 pg as(select * from filtrados order by fecha,id limit 30 offset (n-1)*30)
 select jsonb_build_object('cliente',(select to_jsonb(c) from alexmar.clientes c where id=p_id),'moneda',p_moneda,
  'anterior',coalesce((select sum(firmado) from t where (inicio is not null and fecha<=inicio) or (p_desde is not null and bloque and (fecha at time zone 'America/Caracas')::date<p_desde)),0)::text,
  'final',coalesce((select sum(firmado) from t where (p_hasta is null or (fecha at time zone 'America/Caracas')::date<=p_hasta) and (fin is null or fecha<=fin)),0)::text,
  'cargos',coalesce((select sum(firmado) from filtrados where (tipo='CARGO' and not ajuste_abono) or ajuste_cargo),0)::text,
  'abonos',coalesce((select -sum(firmado) from filtrados where (tipo='ABONO' and not ajuste_cargo) or ajuste_abono),0)::text,
  'filas',coalesce((select jsonb_agg(to_jsonb(pg)-'bloque' order by pg.fecha,pg.id) from pg),'[]'),
  'total',(select count(*) from filtrados),'pagina',n,'paginas',greatest(1,ceil((select count(*) from filtrados)/30.0)),
  'inicio',inicio,'fin',fin,'corte',p_corte) into r;
 return r;
end $$;
revoke all on function alexmar.hoja_cuenta(uuid,date,date,integer,text,uuid) from public,anon,authenticated;

-- La hoja principal (pantalla, CSV y PDF) muestra el bloque actual. Misma firma y permisos.
create or replace function public.estado_cliente(p_id uuid,p_desde date default null,p_hasta date default null,p_pagina integer default 1,p_moneda text default 'USD') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
begin
 return alexmar.hoja_cuenta(p_id,p_desde,p_hasta,p_pagina,p_moneda,null);
end $$;

create function public.estado_corte_cliente(p_id uuid,p_corte uuid,p_pagina integer default 1,p_moneda text default 'USD') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
begin
 return alexmar.hoja_cuenta(p_id,null,null,p_pagina,p_moneda,p_corte);
end $$;

-- Limpiar: solo con saldo 0 en todas las monedas y con movimientos nuevos desde la última limpieza.
create function public.limpiar_cuenta_cliente(p jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare ident uuid:=nullif(p->>'id','')::uuid;cliente uuid:=nullif(p->>'cliente_id','')::uuid;
 firma text:=encode(sha256(convert_to(p::text,'UTF8')),'hex');anterior alexmar.cortes_cuenta;
 inicio timestamptz;fin timestamptz;cantidad integer;hoja jsonb;
begin
 perform alexmar.exigir(array['administrador']);
 if ident is null or cliente is null or octet_length(p::text)>2000 then raise exception 'Identifica el cliente y la limpieza.';end if;
 perform pg_advisory_xact_lock(7061511);
 select * into anterior from alexmar.cortes_cuenta where id=ident;
 if found then
  if anterior.firma<>firma then raise exception 'Esta limpieza ya se registró con otros datos.';end if;
  return ident;
 end if;
 if (p->>'confirmado') is distinct from 'true' then raise exception 'Confirma que quieres limpiar la cuenta.';end if;
 perform id from alexmar.clientes where id=cliente for update;
 if not found then raise exception 'Cliente inexistente.';end if;
 if exists(select 1 from alexmar.movimientos_cuenta where cliente_id=cliente and activo group by moneda
  having sum(case tipo when 'CARGO' then monto when 'ABONO' then -monto else 0 end)<>0) then
  raise exception 'Solo puedes limpiar la cuenta cuando el saldo está en 0.';
 end if;
 select max(hasta) into inicio from alexmar.cortes_cuenta where cliente_id=cliente;
 select count(*),max(fecha) into cantidad,fin from alexmar.movimientos_cuenta where cliente_id=cliente and activo and (inicio is null or fecha>inicio);
 if cantidad=0 then raise exception 'La cuenta ya está limpia.';end if;
 fin:=greatest(fin,clock_timestamp());
 insert into alexmar.cortes_cuenta(id,cliente_id,hasta,cargos,abonos,movimientos,firma,usuario_id)
 values(ident,cliente,fin,0,0,cantidad,firma,auth.uid());
 hoja:=alexmar.hoja_cuenta(cliente,null,null,1,'USD',ident);
 update alexmar.cortes_cuenta set cargos=(hoja->>'cargos')::numeric,abonos=(hoja->>'abonos')::numeric where id=ident;
 return ident;
end $$;

-- Enviar a la papelera o restaurar un bloque del historial. Nunca borra.
create function public.papelera_corte_cliente(p_id uuid,p_papelera boolean) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
begin
 perform alexmar.exigir(array['administrador']);
 update alexmar.cortes_cuenta set papelera=case when p_papelera then clock_timestamp() end,
  papelera_usuario=case when p_papelera then auth.uid() end
 where id=p_id;
 if not found then raise exception 'Historial no encontrado.';end if;
end $$;

create function public.cortes_cliente(p_cliente uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
begin
 perform alexmar.exigir(array['administrador','ventas']);
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'hasta',c.hasta,
   'desde',(select max(x.hasta) from alexmar.cortes_cuenta x where x.cliente_id=c.cliente_id and x.hasta<c.hasta),
   'cargos',c.cargos::text,'abonos',c.abonos::text,'movimientos',c.movimientos,'papelera',c.papelera,'creado',c.creado) order by c.hasta desc)
  from alexmar.cortes_cuenta c where c.cliente_id=p_cliente),'[]'::jsonb);
end $$;

revoke all on function public.estado_corte_cliente(uuid,uuid,integer,text),public.limpiar_cuenta_cliente(jsonb),
 public.papelera_corte_cliente(uuid,boolean),public.cortes_cliente(uuid) from public,anon;
grant execute on function public.estado_corte_cliente(uuid,uuid,integer,text),public.limpiar_cuenta_cliente(jsonb),
 public.papelera_corte_cliente(uuid,boolean),public.cortes_cliente(uuid) to authenticated;
commit;
