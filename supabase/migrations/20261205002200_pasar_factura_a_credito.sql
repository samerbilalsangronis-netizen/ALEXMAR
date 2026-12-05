-- 022 · Cambiar una factura de contado a crédito sin volver a emitir ni mover stock.
begin;
do $$begin if to_regclass('alexmar.correcciones_abono') is null then raise exception 'Aplica primero SQL 021.';end if;end $$;
create table alexmar.conversiones_credito(
 id uuid primary key,venta_id uuid not null unique references alexmar.ventas,
 cliente_id uuid not null references alexmar.clientes,cliente_anterior uuid references alexmar.clientes,
 factura_original jsonb not null,pagos_revertidos uuid[] not null,
 cobro_registrado numeric not null,abono_real numeric not null,
 motivo text not null check(length(trim(motivo)) between 5 and 1000),firma text not null,
 usuario_id uuid not null references auth.users,creado timestamptz not null default clock_timestamp()
);
alter table alexmar.conversiones_credito enable row level security;
revoke all on alexmar.conversiones_credito from public,anon,authenticated;
create trigger auditar after insert on alexmar.conversiones_credito for each row execute function alexmar.auditar();
create function public.pasar_factura_a_credito(p jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare clave uuid:=(p->>'clave')::uuid;ident uuid:=(p->>'id')::uuid;destino uuid:=nullif(p->>'cliente_id','')::uuid;
 doc alexmar.ventas;anterior alexmar.conversiones_credito;firma text:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 pagado numeric;real numeric;neto numeric;grupo record;pagos uuid[];etiqueta text;snapshot jsonb;viejo_saldo numeric;nuevo_saldo numeric;
begin
 perform alexmar.exigir(array['administrador']);
 if ident is null or clave is null or octet_length(p::text)>10000 then raise exception 'Identifica la factura y el cambio.';end if;
 perform pg_advisory_xact_lock(7061511);perform pg_advisory_xact_lock(hashtextextended(clave::text,832));
 select * into anterior from alexmar.conversiones_credito where id=clave;
 if found then if anterior.firma<>firma then raise exception 'Este cambio ya se guardó con otros datos.';end if;return anterior.cliente_id;end if;
 select * into doc from alexmar.ventas where id=ident for update;
 if not found then raise exception 'Factura no encontrada.';end if;
 if doc.estado<>'confirmada' or doc.condicion<>'contado' or exists(select 1 from alexmar.conversiones_credito where venta_id=ident) then raise exception 'Solo se puede pasar una factura vigente de contado a crédito una vez.';end if;
 if doc.version is distinct from (p->>'version')::integer then raise exception 'La factura cambió. Recarga y revisa antes de continuar.';end if;
 if doc.total<=0 then raise exception 'La factura no tiene un importe pendiente para pasar a crédito.';end if;
 if length(trim(coalesce(p->>'motivo',''))) not between 5 and 1000 then raise exception 'Escribe un motivo de 5 a 1000 caracteres.';end if;
 if p->>'confirmado' is distinct from 'true' then raise exception 'Confirma que el cobro marcado se registró por error y revisa el abono real.';end if;
 if coalesce(p->>'abono_real','') !~ '^[0-9]{1,16}(\.[0-9]{1,84})?$' then raise exception 'Indica el abono recibido realmente, o 0 si no pagó.';end if;
 real:=(p->>'abono_real')::numeric;
 if real>=doc.total or real>=10000000000000000 then raise exception 'El abono real debe ser menor al total para que quede saldo a crédito.';end if;
 if real>0 and coalesce(p->>'metodo_real','') not in ('Efectivo','Transferencia','Pago móvil','Tarjeta','Zelle','Binance','Otro') then raise exception 'Selecciona el método del abono real.';end if;
 select coalesce(sum(monto),0),coalesce(array_agg(id) filter(where tipo='cobro'),'{}'::uuid[]) into pagado,pagos from alexmar.pagos_venta where venta_id=ident;
 if pagado<>doc.total or exists(select 1 from alexmar.pagos_venta where venta_id=ident group by metodo having sum(monto)<0) then raise exception 'Los cobros de la factura requieren conciliación. No se guardó ningún cambio.';end if;
 if exists(select 1 from alexmar.abonos_cuenta a cross join lateral jsonb_array_elements(a.aplicaciones) x where x->>'venta_id'=ident::text) then raise exception 'Esta factura tiene aplicaciones de abonos de cuenta. Revisa esos abonos antes del cambio.';end if;
 -- Antes de crear nada, comprobar el saldo de la cuenta anterior para esta factura.
 if doc.cliente_id is not null then
  select coalesce(sum(case tipo when 'CARGO' then monto when 'ABONO' then -monto else 0 end),0) into neto from alexmar.movimientos_cuenta where venta_id=ident and cliente_id=doc.cliente_id and activo;
  if neto<>0 then raise exception 'La cuenta anterior no concilia esta venta de contado. Revisa su historial.';end if;
 end if;
 if destino is null then
  if jsonb_typeof(p->'cliente') is distinct from 'object' or length(trim(coalesce(p->'cliente'->>'nombre',''))) not between 2 and 200
   or length(coalesce(p->'cliente'->>'documento',''))>100 or length(coalesce(p->'cliente'->>'telefono',''))>100 or length(coalesce(p->'cliente'->>'direccion',''))>1000 then raise exception 'Completa nombre y datos válidos del nuevo cliente.';end if;
  destino:=gen_random_uuid();
  insert into alexmar.clientes(id,nombre,documento,telefono,direccion) values(destino,trim(p->'cliente'->>'nombre'),trim(coalesce(p->'cliente'->>'documento','')),trim(coalesce(p->'cliente'->>'telefono','')),trim(coalesce(p->'cliente'->>'direccion','')));
 end if;
 perform id from alexmar.clientes where id in(destino,doc.cliente_id) order by id for update;
 select jsonb_build_object('nombre',nombre,'documento',documento,'telefono',telefono,'direccion',direccion) into snapshot from alexmar.clientes where id=destino and activo;
 if snapshot is null then raise exception 'Selecciona un cliente activo.';end if;
 select coalesce(sum(case tipo when 'CARGO' then monto when 'ABONO' then -monto else 0 end),0) into viejo_saldo from alexmar.movimientos_cuenta where cliente_id=destino and activo and moneda='USD';
 etiqueta:='V-'||lpad(doc.numero::text,greatest(6,length(doc.numero::text)),'0');
 -- Compensar el cobro equivocado en su método anterior; conservar cada pago original.
 for grupo in select metodo,sum(monto) monto from alexmar.pagos_venta where venta_id=ident group by metodo having sum(monto)>0 loop
  insert into alexmar.pagos_venta(venta_id,tipo,monto,metodo,usuario_id,creado) values(ident,'reversion',-grupo.monto,grupo.metodo,auth.uid(),clock_timestamp());
 end loop;
 if doc.cliente_id is not null then
  insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,moneda,monto,venta_id,origen,datos_originales)
  values(doc.cliente_id,'CARGO',clock_timestamp(),'Reversión del cobro marcado al pasar '||etiqueta||' a crédito','USD',pagado,ident,'correccion_abono',jsonb_build_object('conversion_credito',clave));
  if doc.cliente_id<>destino then
   insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,moneda,monto,venta_id,origen,datos_originales)
   values(doc.cliente_id,'ABONO',clock_timestamp(),'Traslado del cargo '||etiqueta||' a otra cuenta a crédito','USD',doc.total,ident,'traslado_cargo_credito',jsonb_build_object('conversion_credito',clave));
  end if;
 end if;
 if doc.cliente_id is distinct from destino then
  insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,moneda,monto,venta_id,origen,datos_originales)
  values(destino,'CARGO',clock_timestamp(),'Factura '||etiqueta||' · Contado corregido a crédito','USD',doc.total,ident,'conversion_credito',jsonb_build_object('conversion_credito',clave));
 end if;
 update alexmar.ventas set cliente_id=destino,cliente_snapshot=snapshot,condicion='credito',abono=real,metodo_pago=case when real>0 then p->>'metodo_real' else null end,
 version=version+1,firma=encode(sha256(convert_to(coalesce(doc.firma,'')||':credito:'||clave::text,'UTF8')),'hex') where id=ident;
 if real>0 then perform public.cobrar_factura(jsonb_build_object('id',ident,'idempotencia',gen_random_uuid(),'monto',real::text,'metodo',p->>'metodo_real'));end if;
 select coalesce(sum(case tipo when 'CARGO' then monto when 'ABONO' then -monto else 0 end),0) into nuevo_saldo from alexmar.movimientos_cuenta where cliente_id=destino and activo and moneda='USD';
 if nuevo_saldo<>viejo_saldo+doc.total-real then raise exception 'El cambio no concilia el saldo del cliente. No se guardó ningún cambio.';end if;
 if (select coalesce(sum(monto),0) from alexmar.pagos_venta where venta_id=ident)<>real then raise exception 'Los cobros no concilian. No se guardó ningún cambio.';end if;
 insert into alexmar.conversiones_credito(id,venta_id,cliente_id,cliente_anterior,factura_original,pagos_revertidos,cobro_registrado,abono_real,motivo,firma,usuario_id)
 values(clave,ident,destino,doc.cliente_id,to_jsonb(doc),pagos,pagado,real,trim(p->>'motivo'),firma,auth.uid());
 return destino;
end $$;
-- El editor de abonos no debe volver a revertir los cobros que ya se compensaron aquí.
do $$declare f text;begin
 f:=pg_get_functiondef('alexmar.estado_abono(text,uuid)'::regprocedure);
 if strpos(f,'select coalesce(jsonb_agg(x')=0 then raise exception 'Versión inesperada de estado_abono.';end if;
 f:=replace(f,'select coalesce(jsonb_agg(x',$patch$if t='factura' and exists(select 1 from alexmar.conversiones_credito c where ident=any(c.pagos_revertidos)) then apps:='[]';edita:=false;motivo:='El cobro se revirtió al pasar la factura a crédito.';end if;
 select coalesce(jsonb_agg(x$patch$);
 execute f;
 -- Mostrar compensación de cargo en cargos netos, no como dinero recibido.
 f:=pg_get_functiondef('public.estado_cliente(uuid,date,date,integer,text)'::regprocedure);
 if strpos(f,'false) ajuste_abono,datos_originales')=0 then raise exception 'Versión inesperada de estado_cliente.';end if;
 f:=replace(f,'false) ajuste_abono,datos_originales','false) ajuste_abono,coalesce(origen=''traslado_cargo_credito'',false) ajuste_cargo,datos_originales');
 f:=replace(f,$old$tipo='CARGO' and not ajuste_abono$old$,$new$(tipo='CARGO' and not ajuste_abono) or ajuste_cargo$new$);
 f:=replace(f,$old$tipo='ABONO' or ajuste_abono$old$,$new$(tipo='ABONO' and not ajuste_cargo) or ajuste_abono$new$);
 execute f;
 f:=pg_get_functiondef('public.metricas_generales()'::regprocedure);
 if strpos(f,$old$m.tipo='CARGO' and coalesce(m.origen,'')<>'correccion_abono'$old$)=0 then raise exception 'Versión inesperada de metricas_generales.';end if;
 f:=replace(f,$old$sum(m.monto) filter(where m.tipo='CARGO' and coalesce(m.origen,'')<>'correccion_abono')$old$,$new$sum(case when m.tipo='CARGO' and coalesce(m.origen,'')<>'correccion_abono' then m.monto when m.tipo='ABONO' and m.origen='traslado_cargo_credito' then -m.monto else 0 end)$new$);
 f:=replace(f,$old$when m.tipo='ABONO' then m.monto$old$,$new$when m.tipo='ABONO' and coalesce(m.origen,'')<>'traslado_cargo_credito' then m.monto$new$);
 execute f;
 f:=pg_get_functiondef('public.ficha_venta(uuid)'::regprocedure);
 if strpos(f,'''subtotal'',v.subtotal::text')=0 then raise exception 'Versión inesperada de ficha_venta.';end if;
 f:=replace(f,'''subtotal'',v.subtotal::text',$patch$'conversion_credito',(select jsonb_build_object('creado',c.creado,'motivo',c.motivo,'cobro_registrado',c.cobro_registrado::text,'abono_real',c.abono_real::text,'usuario',p.nombre) from alexmar.conversiones_credito c join alexmar.perfiles p on p.id=c.usuario_id where c.venta_id=v.id),'subtotal',v.subtotal::text$patch$);
 execute f;
end $$;
revoke all on function public.pasar_factura_a_credito(jsonb) from public,anon;
grant execute on function public.pasar_factura_a_credito(jsonb) to authenticated;
commit;
