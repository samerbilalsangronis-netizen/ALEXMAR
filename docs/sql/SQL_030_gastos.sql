-- ALEXMAR · SQL 030: gastos del negocio. Pégalo completo en Supabase > SQL Editor y pulsa Run una sola vez.

-- SQL 030 · Gastos del negocio (pan para la merienda, limpieza, transporte…).
-- Aplicar una sola vez después de SQL 029. Crea la tabla de gastos (cada gasto con su tienda),
-- las funciones para registrar y quitar gastos, y suma los gastos como salida de dinero
-- en el control de Ventas. No cambia ni borra datos existentes.
begin;
do $$begin
 if to_regprocedure('public.control_ventas(jsonb)') is null then raise exception 'Aplica primero SQL 029 (ventas y tiendas).';end if;
end $$;

create table alexmar.gastos(
 id uuid primary key,
 monto numeric not null check(monto>0 and monto<10000000000000000),
 concepto text not null check(length(trim(concepto)) between 2 and 200),
 metodo text not null check(metodo in ('Efectivo','Transferencia','Pago móvil','Tarjeta','Zelle','Binance','Otro')),
 tienda text not null default alexmar.tienda_actual() check(tienda in ('tovar','pueblo_llano')),
 firma text not null,
 usuario_id uuid not null references auth.users,
 creado timestamptz not null default clock_timestamp(),
 anulado timestamptz,anulado_por uuid references auth.users
);
create index gastos_fecha on alexmar.gastos(creado desc);
alter table alexmar.gastos enable row level security;
revoke all on alexmar.gastos from public,anon,authenticated;
create trigger auditar after insert or update or delete on alexmar.gastos for each row execute function alexmar.auditar();

create function public.registrar_gasto(p jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare ident uuid:=nullif(p->>'id','')::uuid;firma text:=encode(sha256(convert_to(p::text,'UTF8')),'hex');anterior alexmar.gastos;
begin
 perform alexmar.exigir(array['administrador','ventas']);
 if ident is null or octet_length(p::text)>5000 then raise exception 'Identifica el gasto.';end if;
 perform pg_advisory_xact_lock(hashtextextended(ident::text,835));
 select * into anterior from alexmar.gastos where id=ident;
 if found then if anterior.firma<>firma then raise exception 'Este gasto ya se registró con otros datos.';end if;return ident;end if;
 if coalesce(p->>'monto','') !~ '^[0-9]{1,16}(\.[0-9]{1,84})?$' or (p->>'monto')::numeric<=0 then raise exception 'Indica cuánto se gastó.';end if;
 if length(trim(coalesce(p->>'concepto',''))) not between 2 and 200 then raise exception 'Escribe en qué se gastó (de 2 a 200 caracteres).';end if;
 if coalesce(p->>'metodo','') not in ('Efectivo','Transferencia','Pago móvil','Tarjeta','Zelle','Binance','Otro') then raise exception 'Selecciona con qué se pagó.';end if;
 insert into alexmar.gastos(id,monto,concepto,metodo,firma,usuario_id)
 values(ident,(p->>'monto')::numeric,trim(p->>'concepto'),p->>'metodo',firma,auth.uid());
 return ident;
end $$;

-- Quitar un gasto registrado por error: queda marcado, no se borra.
create function public.quitar_gasto(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
begin
 perform alexmar.exigir(array['administrador']);
 update alexmar.gastos set anulado=clock_timestamp(),anulado_por=auth.uid() where id=p_id and anulado is null;
 if not found then raise exception 'Gasto no encontrado o ya quitado.';end if;
end $$;
revoke all on function public.registrar_gasto(jsonb),public.quitar_gasto(uuid) from public,anon;
grant execute on function public.registrar_gasto(jsonb),public.quitar_gasto(uuid) to authenticated;

-- Control de ventas con gastos como salida de dinero.
create or replace function public.control_ventas(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
declare desde date;hasta date;t text:=alexmar.tienda_valida(nullif(p->>'tienda',''));
 q text:=alexmar.normalizar(coalesce(p->>'q',''));r jsonb;
begin
 perform alexmar.exigir(array['administrador','ventas']);
 desde:=coalesce(nullif(p->>'desde','')::date,(now() at time zone 'America/Caracas')::date);
 hasta:=coalesce(nullif(p->>'hasta','')::date,desde);
 if hasta<desde or hasta-desde>400 then raise exception 'Revisa el periodo.';end if;
 if length(q)>100 then raise exception 'Búsqueda demasiado larga.';end if;
 with
 abono_pago as(
  select a.id grupo,(x->>'pago_id')::uuid pago from alexmar.abonos_cuenta a cross join lateral jsonb_array_elements(a.aplicaciones) x where x ? 'pago_id'
  union all
  select c.id,(x->>'pago_id')::uuid from alexmar.correcciones_abono c cross join lateral jsonb_array_elements(c.aplicaciones) x where x ? 'pago_id'
 ),
 dinero as(
  select pv.creado fecha,pv.tienda,pv.monto,pv.metodo,v.cliente_id,
   case when v.condicion='contado' and ap.grupo is null then 'contado' else 'abono' end clase,
   coalesce(ap.grupo,pv.id) grupo
  from alexmar.pagos_venta pv join alexmar.ventas v on v.id=pv.venta_id left join abono_pago ap on ap.pago=pv.id
  union all
  select m.fecha,m.tienda,case when m.tipo='ABONO' then m.monto else -m.monto end,
   coalesce(a.metodo,c.metodo,'Otro'),m.cliente_id,'abono',
   coalesce(a.id,c.id,m.id)
  from alexmar.movimientos_cuenta m
  left join alexmar.abonos_cuenta a on m.origen='abono_cuenta' and a.id=nullif(m.datos_originales->>'abono_cuenta_id','')::uuid
  left join alexmar.correcciones_abono c on m.origen='correccion_abono' and c.id=nullif(m.datos_originales->>'correccion_id','')::uuid
  where m.venta_id is null and m.moneda='USD' and m.origen in('abono_cuenta','correccion_abono') and m.tipo in('ABONO','CARGO')
 ),
 dinero_p as(select * from dinero where (fecha at time zone 'America/Caracas')::date between desde and hasta),
 salidas_p as(
  select pc.creado fecha,pc.tienda,pc.monto,pc.metodo,pr.nombre proveedor,co.numero
  from alexmar.pagos_compra pc join alexmar.compras co on co.id=pc.compra_id left join alexmar.proveedores pr on pr.id=co.proveedor_id
  where (pc.creado at time zone 'America/Caracas')::date between desde and hasta
 ),
 gastos_p as(
  select g.id,g.creado fecha,g.tienda,g.monto,g.metodo,g.concepto,coalesce(pf.nombre,'') usuario
  from alexmar.gastos g left join alexmar.perfiles pf on pf.id=g.usuario_id
  where g.anulado is null and (g.creado at time zone 'America/Caracas')::date between desde and hasta
 ),
 ventas_p as(
  select v.* from alexmar.ventas v where v.estado='confirmada' and (v.emitido at time zone 'America/Caracas')::date between desde and hasta
 ),
 saldos as(
  select cliente_id,sum(case tipo when 'CARGO' then monto when 'ABONO' then -monto else 0 end) saldo
  from alexmar.movimientos_cuenta where activo and moneda='USD' group by cliente_id
 ),
 detalle as(
  select v.id,string_agg(l.descripcion||case when l.cantidad<>1 then ' ×'||trim(to_char(l.cantidad,'FM999999990.####')) else '' end,' · ' order by l.orden) productos
  from ventas_p v join alexmar.lineas_venta l on l.venta_id=v.id group by v.id
 ),
 por_tienda as(
  select x.tienda,
   coalesce((select sum(monto) from dinero_p d where d.tienda=x.tienda and clase='contado'),0) contado,
   coalesce((select sum(monto) from dinero_p d where d.tienda=x.tienda and clase='abono'),0) abonos,
   coalesce((select sum(total) from ventas_p v where v.tienda=x.tienda and condicion='credito'),0) credito,
   coalesce((select sum(monto) from salidas_p s where s.tienda=x.tienda),0) proveedores,
   coalesce((select sum(monto) from gastos_p g where g.tienda=x.tienda),0) gastos
  from (values('tovar'),('pueblo_llano')) x(tienda)
 )
 select jsonb_build_object(
  'desde',desde,'hasta',hasta,'tienda',coalesce(t,''),
  'resumen',(select jsonb_build_object(
    'contado',coalesce(sum(contado),0)::text,'abonos',coalesce(sum(abonos),0)::text,
    'entro',coalesce(sum(contado+abonos),0)::text,'credito',coalesce(sum(credito),0)::text,
    'proveedores',coalesce(sum(proveedores),0)::text,'gastos',coalesce(sum(gastos),0)::text,
    'queda',coalesce(sum(contado+abonos-proveedores-gastos),0)::text,
    'ventas_contado',(select count(*) from ventas_p where condicion='contado' and (t is null or tienda=t)),
    'clientes_credito',(select count(distinct cliente_id) from ventas_p where condicion='credito' and (t is null or tienda=t)),
    'clientes_abono',(select count(distinct cliente_id) from dinero_p where clase='abono' and monto>0 and (t is null or tienda=t)),
    'por_cobrar',(select coalesce(sum(saldo),0) from saldos where saldo>0)::text)
   from por_tienda where t is null or tienda=t),
  'por_tienda',(select jsonb_agg(jsonb_build_object('tienda',tienda,'entro',(contado+abonos)::text,'contado',contado::text,'abonos',abonos::text,'credito',credito::text,'proveedores',proveedores::text,'gastos',gastos::text) order by tienda desc) from por_tienda),
  'metodos',(select coalesce(jsonb_agg(jsonb_build_object('metodo',metodo,'entro',entro::text,'salio',salio::text) order by entro desc),'[]') from(
    select metodo,sum(entro) entro,sum(salio) salio from(
     select metodo,monto entro,0 salio from dinero_p where t is null or tienda=t
     union all select metodo,0,monto from salidas_p where t is null or tienda=t
     union all select metodo,0,monto from gastos_p where t is null or tienda=t) m group by metodo) z),
  'contado',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'numero',v.numero,'fecha',v.emitido,'tienda',v.tienda,'total',v.total::text,'metodo',v.metodo_pago,
     'productos',coalesce(d.productos,''),'cliente',v.cliente_snapshot->>'nombre') order by v.emitido desc),'[]')
   from(select * from ventas_p where condicion='contado' and (t is null or tienda=t) order by emitido desc limit 300) v left join detalle d on d.id=v.id),
  'credito',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'fecha',v.emitido,'tienda',v.tienda,'total',v.total::text,'pagado',v.abono::text,
     'productos',coalesce(d.productos,''),'cliente_id',v.cliente_id,'cliente',coalesce(c.nombre,v.cliente_snapshot->>'nombre'),'debe',coalesce(s.saldo,0)::text) order by v.emitido desc),'[]')
   from(select * from ventas_p where condicion='credito' and (t is null or tienda=t) order by emitido desc limit 300) v
   left join detalle d on d.id=v.id left join alexmar.clientes c on c.id=v.cliente_id left join saldos s on s.cliente_id=v.cliente_id),
  'abonos',(select coalesce(jsonb_agg(jsonb_build_object('fecha',g.fecha,'tienda',g.tienda,'monto',g.monto::text,'metodo',g.metodo,'cliente_id',g.cliente_id,'cliente',c.nombre,'debe',coalesce(s.saldo,0)::text) order by fecha desc),'[]')
   from(select grupo,min(fecha) fecha,min(tienda) tienda,sum(monto) monto,min(metodo) metodo,min(cliente_id::text)::uuid cliente_id from dinero_p where clase='abono' and (t is null or tienda=t) group by grupo having sum(monto)<>0 order by min(fecha) desc limit 300) g
   left join alexmar.clientes c on c.id=g.cliente_id left join saldos s on s.cliente_id=g.cliente_id),
  'proveedores',(select coalesce(jsonb_agg(jsonb_build_object('fecha',fecha,'tienda',tienda,'monto',monto::text,'metodo',metodo,'proveedor',coalesce(proveedor,'Proveedor'),'numero',numero) order by fecha desc),'[]')
   from salidas_p where t is null or tienda=t),
  'gastos',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'fecha',fecha,'tienda',tienda,'monto',monto::text,'metodo',metodo,'concepto',concepto,'usuario',usuario) order by fecha desc),'[]')
   from(select * from gastos_p where t is null or tienda=t order by fecha desc limit 300) g),
  'busqueda',case when q='' then null else (select coalesce(jsonb_agg(to_jsonb(b) order by b.fecha desc),'[]') from(
    select v.id venta_id,v.numero,v.emitido fecha,v.tienda,v.condicion,coalesce(c.nombre,v.cliente_snapshot->>'nombre') cliente,
     l.descripcion,l.cantidad::text cantidad,l.precio::text precio,l.importe::text importe
    from alexmar.lineas_venta l join alexmar.ventas v on v.id=l.venta_id left join alexmar.clientes c on c.id=v.cliente_id
    where v.estado='confirmada' and (t is null or v.tienda=t)
     and not exists(select 1 from unnest(string_to_array(q,' ')) w where w<>'' and strpos(alexmar.normalizar(l.descripcion||' '||coalesce(c.nombre,v.cliente_snapshot->>'nombre','')),w)=0)
    order by v.emitido desc limit 100) b) end
 ) into r;
 return r;
end $$;
commit;
