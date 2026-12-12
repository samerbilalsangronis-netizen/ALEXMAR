-- SQL 031 · Productos por revisar: al unir un producto vendido con otro nombre, se recuerda ese nombre.
-- Aplicar una sola vez después de SQL 030. Cuando una venta tenía un producto que no estaba en el
-- inventario y luego se une con un producto existente, el nombre escrito en la venta se agrega a los
-- «otros nombres» (alias) de ese producto, para que el buscador lo encuentre la próxima vez.
-- No cambia precios, existencias ni ventas.
begin;
do $$begin
 if to_regprocedure('public.registrar_gasto(jsonb)') is null then raise exception 'Aplica primero SQL 030 (gastos del negocio).';end if;
end $$;

create function alexmar.recordar_nombre_vinculado() returns trigger
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare escrito text;producto uuid;actual text;
begin
 if new.estado<>'resuelto' or old.estado='resuelto' or new.variante_id is null then return new;end if;
 select trim(descripcion) into escrito from alexmar.lineas_venta where id=new.linea_id;
 select producto_id into producto from alexmar.variantes where id=new.variante_id;
 if coalesce(escrito,'')='' or producto is null then return new;end if;
 select alexmar.normalizar(nombre||' '||alias) into actual from alexmar.productos where id=producto;
 -- Solo si ese nombre no está ya en el nombre u otros nombres del producto.
 if strpos(' '||actual||' ',' '||alexmar.normalizar(escrito)||' ')=0 then
  update alexmar.productos set alias=left(trim(alias||case when trim(alias)='' then '' else ', ' end||escrito),2000) where id=producto;
 end if;
 return new;
end $$;
revoke all on function alexmar.recordar_nombre_vinculado() from public,anon,authenticated;
create trigger recordar_nombre after update on alexmar.productos_sin_cargar for each row execute function alexmar.recordar_nombre_vinculado();
commit;
