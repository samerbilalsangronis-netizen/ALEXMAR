-- ALEXMAR · SQL 028 + 029 en un solo bloque (ficha del cliente + ventas y tiendas).
-- Pégalo completo en Supabase > SQL Editor y pulsa Run una sola vez.

-- SQL 028 · Lápiz para corregir un abono directamente desde su fila en la hoja del cliente.
-- Aplicar una sola vez después de SQL 025. Solo agrega una consulta de lectura:
-- no crea tablas, no cambia ni borra datos.
-- Dada una fila verde (abono) de la hoja, devuelve el abono original al que pertenece
-- con su importe vigente, para abrir la misma ventana "Corregir abono" de siempre.
begin;
do $$begin
 if to_regprocedure('alexmar.movimientos_hoja(uuid)') is null then raise exception 'Aplica primero SQL 025 (cuenta general).';end if;
 if to_regprocedure('alexmar.estado_abono(text,uuid)') is null then raise exception 'Aplica primero SQL 021 (corregir abonos).';end if;
end $$;

create function public.abono_de_fila(p_cliente uuid,p_movimiento uuid) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
declare m alexmar.movimientos_cuenta;t text;ident uuid;pago uuid;
begin
 perform alexmar.exigir(array['administrador']);
 select * into m from alexmar.movimientos_cuenta where id=p_movimiento and cliente_id=p_cliente and activo and tipo='ABONO';
 if not found then return null;end if;
 -- Asiento creado directamente por un abono de cuenta o por su corrección.
 select 'cuenta',a.id into t,ident from alexmar.abonos_cuenta a cross join lateral jsonb_array_elements(a.aplicaciones) x
  where a.cliente_id=p_cliente and x->>'movimiento_id'=m.id::text limit 1;
 if t is null then
  select c.tipo,c.origen_id into t,ident from alexmar.correcciones_abono c cross join lateral jsonb_array_elements(c.aplicaciones) x
   where c.cliente_id=p_cliente and x->>'movimiento_id'=m.id::text order by c.orden desc limit 1;
 end if;
 -- Cobro aplicado a una carga: mismo documento, importe y momento (igual que la hoja, SQL 025).
 if t is null and m.venta_id is not null then
  select pv.id into pago from alexmar.pagos_venta pv
   where pv.venta_id=m.venta_id and pv.tipo='cobro' and pv.monto=m.monto and pv.creado=m.fecha order by pv.id limit 1;
  if pago is not null then
   select 'cuenta',a.id into t,ident from alexmar.abonos_cuenta a cross join lateral jsonb_array_elements(a.aplicaciones) x
    where a.cliente_id=p_cliente and x->>'pago_id'=pago::text limit 1;
   if t is null then
    select c.tipo,c.origen_id into t,ident from alexmar.correcciones_abono c cross join lateral jsonb_array_elements(c.aplicaciones) x
     where c.cliente_id=p_cliente and x->>'pago_id'=pago::text order by c.orden desc limit 1;
   end if;
   if t is null then t:='factura';ident:=pago;end if;
  end if;
 end if;
 if t is null then t:='historico';ident:=m.id;end if;
 return alexmar.estado_abono(t,ident);
end $$;
revoke all on function public.abono_de_fila(uuid,uuid) from public,anon;
grant execute on function public.abono_de_fila(uuid,uuid) to authenticated;
commit;

-- SQL 029 · Dos tiendas (Tovar y Pueblo Llano) y control diario de ventas.
-- Aplicar una sola vez después de SQL 028. Qué hace:
--  1. Cada venta, cobro, abono, pago a proveedor y movimiento de existencias guarda su tienda.
--     Todo lo que ya existe queda como Tovar.
--  2. El catálogo es uno solo; las existencias se cuentan por tienda. Pueblo Llano empieza en 0.
--  3. Nueva función para pasar mercancía de una tienda a la otra (no es venta).
--  4. Nueva consulta control_ventas: lo que entró (contado + abonos), lo que salió a crédito,
--     pagos a proveedores, cuadre por método y comparación entre tiendas.
-- No borra datos ni cambia importes.
begin;
do $$begin
 if to_regprocedure('public.abono_de_fila(uuid,uuid)') is null then raise exception 'Aplica primero SQL 028 (lápiz de abonos).';end if;
 if to_regprocedure('public.editar_factura_cuenta(jsonb)') is null then raise exception 'Aplica primero SQL 023.';end if;
end $$;

-- Tienda en la que trabaja quien hace la operación. La aplicación la envía en cada consulta
-- (encabezado x-tienda). Una función puede fijarla para su transacción con alexmar.tienda.
create function alexmar.tienda_valida(t text) returns text language sql immutable as $$
 select case when t in ('tovar','pueblo_llano') then t end $$;
create function alexmar.tienda_actual() returns text language plpgsql stable set search_path=pg_catalog,alexmar as $$
declare h text:=nullif(current_setting('request.headers',true),'');t text;
begin
 t:=alexmar.tienda_valida(nullif(current_setting('alexmar.tienda',true),''));
 if t is null and h is not null then
  begin t:=alexmar.tienda_valida(h::json->>'x-tienda');exception when others then t:=null;end;
 end if;
 return coalesce(t,'tovar');
end $$;
grant execute on function alexmar.tienda_valida(text),alexmar.tienda_actual() to authenticated;

-- Dinero y documentos: lo existente queda en Tovar; lo nuevo toma la tienda actual.
do $$declare t text;begin
 foreach t in array array['ventas','pagos_venta','abonos_cuenta','movimientos_cuenta','pagos_compra','compras'] loop
  execute format('alter table alexmar.%I add column tienda text not null default ''tovar'' check(tienda in (''tovar'',''pueblo_llano''))',t);
  execute format('alter table alexmar.%I alter column tienda set default alexmar.tienda_actual()',t);
 end loop;
end $$;

-- Existencias: cada movimiento pertenece a una tienda. Los que dependen de un documento
-- (venta, anulación, edición, compra) siguen la tienda de ese documento.
alter table alexmar.movimientos_stock add column tienda text;
update alexmar.movimientos_stock set tienda='tovar';
alter table alexmar.movimientos_stock alter column tienda set not null,
 add constraint movimientos_stock_tienda_check check(tienda in ('tovar','pueblo_llano'));
create index movimientos_stock_variante_tienda on alexmar.movimientos_stock(variante_id,tienda) include(cantidad);

create function alexmar.tienda_movimiento() returns trigger language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare ref text;
begin
 if new.tienda is not null then return new;end if;
 ref:=split_part(new.idempotencia,':',2);
 if new.compra_id is not null then
  select tienda into new.tienda from alexmar.compras where id=new.compra_id;
 elsif new.idempotencia ~ '^(venta|anulacion|edicion-venta):[0-9a-fA-F-]{36}' then
  select tienda into new.tienda from alexmar.ventas where id=ref::uuid;
 elsif new.idempotencia ~ '^pendiente-stock:[0-9a-fA-F-]{36}' then
  select v.tienda into new.tienda from alexmar.lineas_venta l join alexmar.ventas v on v.id=l.venta_id where l.id=ref::uuid;
 elsif new.idempotencia like 'sincronizacion:%' then
  new.tienda:='tovar'; -- la aplicación anterior solo llevaba Tovar
 end if;
 new.tienda:=coalesce(new.tienda,alexmar.tienda_actual());
 return new;
end $$;
create trigger asignar_tienda before insert on alexmar.movimientos_stock for each row execute function alexmar.tienda_movimiento();

-- Las consultas de existencias de cada función cuentan solo la tienda que corresponde.
-- Se cambia únicamente el texto indicado; si no aparece exacto, no se instala nada.
do $$
declare cambio text[];fn oid;def text;
begin
 foreach cambio slice 1 in array array[
  array['public','emitir_venta','from alexmar.movimientos_stock where variante_id=l.variante_id;','from alexmar.movimientos_stock where variante_id=l.variante_id and tienda=doc.tienda;'],
  array['public','editar_factura_cuenta','from alexmar.movimientos_stock m where m.variante_id=r.variante_id;','from alexmar.movimientos_stock m where m.variante_id=r.variante_id and m.tienda=doc.tienda;'],
  array['public','vincular_producto_pendiente','from alexmar.movimientos_stock where variante_id=p_variante;','from alexmar.movimientos_stock where variante_id=p_variante and tienda=doc.tienda;'],
  array['public','anular_compra','into fisico from alexmar.movimientos_stock where variante_id=l.variante_id;','into fisico from alexmar.movimientos_stock where variante_id=l.variante_id and tienda=doc.tienda;'],
  array['public','editar_compra','into fisico from alexmar.movimientos_stock where variante_id=l.variante_id;','into fisico from alexmar.movimientos_stock where variante_id=l.variante_id and tienda=doc.tienda;'],
  array['public','mover_existencia','into fisico from alexmar.movimientos_stock where variante_id=v;','into fisico from alexmar.movimientos_stock where variante_id=v and tienda=alexmar.tienda_actual();'],
  array['public','ajustar_stock','into s from alexmar.movimientos_stock where variante_id=v;','into s from alexmar.movimientos_stock where variante_id=v and tienda=alexmar.tienda_actual();'],
  array['alexmar','aplicar_origen','from alexmar.movimientos_stock where variante_id=v;','from alexmar.movimientos_stock where variante_id=v and tienda=''tovar'';'],
  array['alexmar','estado_origen','from alexmar.movimientos_stock where variante_id=v.id)','from alexmar.movimientos_stock where variante_id=v.id and tienda=''tovar'')'],
  array['public','kardex','where v.producto_id=p_id),','where v.producto_id=p_id and m.tienda=alexmar.tienda_actual()),'],
  array['public','ficha_producto','''fisico'',coalesce((select sum(cantidad) from alexmar.movimientos_stock where variante_id=v.id),0)::text',
   '''fisico'',coalesce((select sum(cantidad) from alexmar.movimientos_stock where variante_id=v.id and tienda=alexmar.tienda_actual()),0)::text,''tienda'',alexmar.tienda_actual(),''existencias'',(select jsonb_object_agg(t,coalesce((select sum(cantidad) from alexmar.movimientos_stock where variante_id=v.id and tienda=t),0)::text) from unnest(array[''tovar'',''pueblo_llano'']) t)']
 ] loop
  select p.oid into strict fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=cambio[1] and p.proname=cambio[2];
  def:=pg_get_functiondef(fn);
  if strpos(def,cambio[3])=0 then raise exception 'La función %.% cambió. Revisa antes de instalar.',cambio[1],cambio[2];end if;
  execute replace(def,cambio[3],cambio[4]);
 end loop;
end $$;

-- El catálogo muestra la existencia de la tienda actual (mismas columnas que antes).
create or replace view alexmar.catalogo_organizado as
with base as (
 select a.*,v.id variante_id,v.precio,v.costo,v.minimo,
 coalesce(c.categoria,a.categoria_sugerida) categoria_grupo,
 coalesce(c.vehiculos,a.vehiculos_sugeridos) vehiculos,
 (c.categoria is not null) clasificacion_manual,
 coalesce((select sum(cantidad) from alexmar.movimientos_stock where variante_id=v.id and tienda=alexmar.tienda_actual()),0) fisico,
 coalesce((select sum(cantidad) from alexmar.reservas where variante_id=v.id and estado='activa'),0) reservado,
 coalesce(b.texto,alexmar.texto_producto(a.id)) texto
 from alexmar.productos a join alexmar.variantes v on v.producto_id=a.id and v.nombre='Principal'
 left join alexmar.clasificaciones_catalogo c on c.id=a.id
 left join alexmar.busqueda_catalogo b on b.producto_id=a.id
) select base.*,fisico-reservado disponible from base;
revoke all on alexmar.catalogo_organizado from public,anon,authenticated;

-- Pasar mercancía de la tienda actual a la otra. No es venta: resta en una y suma en la otra.
create function public.pasar_mercancia(p jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare clave uuid:=nullif(p->>'clave','')::uuid;producto uuid:=nullif(p->>'id','')::uuid;
 origen text:=alexmar.tienda_actual();destino text:=alexmar.tienda_valida(p->>'destino');
 v uuid;n numeric;fisico numeric;nombre text;
begin
 perform alexmar.exigir(array['administrador','inventario']);
 if clave is null or producto is null then raise exception 'Identifica el producto y el traslado.';end if;
 if destino is null or destino=origen then raise exception 'Elige la otra tienda como destino.';end if;
 perform pg_advisory_xact_lock(hashtextextended(clave::text,834));
 if exists(select 1 from alexmar.movimientos_stock where idempotencia='traslado:'||clave||':salida') then return;end if;
 n:=alexmar.numero_migracion(p->>'cantidad');
 if n is null or n<=0 or n>=100000000 or n<>round(n,4) then raise exception 'Cantidad positiva con hasta cuatro decimales.';end if;
 select b.id into v from alexmar.variantes b join alexmar.productos a on a.id=b.producto_id where a.id=producto and a.activo and b.nombre='Principal' for update of b;
 if not found then raise exception 'Producto no encontrado o inactivo.';end if;
 select coalesce(sum(cantidad),0) into fisico from alexmar.movimientos_stock where variante_id=v and tienda=origen;
 if fisico<n then raise exception 'En esta tienda solo hay % unidades.',fisico::text;end if;
 nombre:=case destino when 'tovar' then 'Tovar' else 'Pueblo Llano' end;
 insert into alexmar.movimientos_stock(variante_id,cantidad,motivo,usuario_id,idempotencia,tienda,creado)
 values(v,-n,'Pasado a '||nombre,auth.uid(),'traslado:'||clave||':salida',origen,clock_timestamp()),
       (v,n,'Recibido de '||case origen when 'tovar' then 'Tovar' else 'Pueblo Llano' end,auth.uid(),'traslado:'||clave||':entrada',destino,clock_timestamp());
end $$;
revoke all on function public.pasar_mercancia(jsonb) from public,anon;
grant execute on function public.pasar_mercancia(jsonb) to authenticated;

-- Control de ventas por periodo: p = {desde, hasta, tienda ('' = las dos), q}.
-- Dinero que entró = cobros de facturas (contado, pago al llevar, abonos aplicados, correcciones)
--                  + abonos a deuda anterior sin factura. Lo que sale a crédito NO es ingreso.
create function public.control_ventas(p jsonb default '{}') returns jsonb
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
   coalesce((select sum(monto) from salidas_p s where s.tienda=x.tienda),0) proveedores
  from (values('tovar'),('pueblo_llano')) x(tienda)
 )
 select jsonb_build_object(
  'desde',desde,'hasta',hasta,'tienda',coalesce(t,''),
  'resumen',(select jsonb_build_object(
    'contado',coalesce(sum(contado),0)::text,'abonos',coalesce(sum(abonos),0)::text,
    'entro',coalesce(sum(contado+abonos),0)::text,'credito',coalesce(sum(credito),0)::text,
    'proveedores',coalesce(sum(proveedores),0)::text,'queda',coalesce(sum(contado+abonos-proveedores),0)::text,
    'ventas_contado',(select count(*) from ventas_p where condicion='contado' and (t is null or tienda=t)),
    'clientes_credito',(select count(distinct cliente_id) from ventas_p where condicion='credito' and (t is null or tienda=t)),
    'clientes_abono',(select count(distinct cliente_id) from dinero_p where clase='abono' and monto>0 and (t is null or tienda=t)),
    'por_cobrar',(select coalesce(sum(saldo),0) from saldos where saldo>0)::text)
   from por_tienda where t is null or tienda=t),
  'por_tienda',(select jsonb_agg(jsonb_build_object('tienda',tienda,'entro',(contado+abonos)::text,'contado',contado::text,'abonos',abonos::text,'credito',credito::text,'proveedores',proveedores::text) order by tienda desc) from por_tienda),
  'metodos',(select coalesce(jsonb_agg(jsonb_build_object('metodo',metodo,'entro',entro::text,'salio',salio::text) order by entro desc),'[]') from(
    select metodo,sum(entro) entro,sum(salio) salio from(
     select metodo,monto entro,0 salio from dinero_p where t is null or tienda=t
     union all select metodo,0,monto from salidas_p where t is null or tienda=t) m group by metodo) z),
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
revoke all on function public.control_ventas(jsonb) from public,anon;
grant execute on function public.control_ventas(jsonb) to authenticated;
commit;
