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
