-- SQL 023 · Productos de la factura en lista, separadores y edición sin reemitir.
-- Aplicar una sola vez después de SQL 022. No modifica migraciones anteriores.
begin;
do $$begin
 if to_regprocedure('public.pasar_factura_a_credito(jsonb)') is null then raise exception 'Aplica primero SQL 022 (pasar factura a crédito).';end if;
 if to_regprocedure('public.emitir_factura_rapida(jsonb)') is null then raise exception 'Aplica primero SQL 018 (facturación rápida).';end if;
end $$;

-- Separador: título opcional bajo el cual se agrupa cada línea dentro de la misma factura.
alter table alexmar.lineas_venta add column seccion text check(seccion is null or length(seccion) between 1 and 120);

-- Registro privado de cada edición: líneas y total anteriores y nuevos, responsable e idempotencia.
create table alexmar.ediciones_factura(
 id uuid primary key,venta_id uuid not null references alexmar.ventas,firma text not null,
 version_anterior integer not null,total_anterior numeric not null,total_nuevo numeric not null,
 lineas_anteriores jsonb not null,lineas_nuevas jsonb not null,
 usuario_id uuid not null references auth.users,creado timestamptz not null default clock_timestamp()
);
create index ediciones_factura_venta on alexmar.ediciones_factura(venta_id,creado);
alter table alexmar.ediciones_factura enable row level security;
revoke all on alexmar.ediciones_factura from public,anon,authenticated;
create trigger auditar after insert on alexmar.ediciones_factura for each row execute function alexmar.auditar();

-- La carga rápida guarda también el separador de cada línea, en la misma transacción.
create or replace function public.emitir_factura_rapida(p jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare ident uuid;l jsonb;n integer:=0;
begin
 perform alexmar.exigir(array['administrador']);
 if coalesce((p->>'descuento')::numeric,0)<>0 or coalesce((p->>'permite_gratis')::boolean,false) or coalesce(p->>'observaciones','')<>'' then raise exception 'La carga rápida no utiliza descuentos, autorizaciones gratuitas ni observaciones.';end if;
 if jsonb_typeof(p->'lineas')='array' then
  for l in select value from jsonb_array_elements(p->'lineas') loop
   if length(trim(coalesce(l->>'seccion','')))>120 then raise exception 'El título del separador admite hasta 120 caracteres.';end if;
  end loop;
 end if;
 ident:=public.emitir_factura(p);
 -- guardar_venta numera las líneas 1..n en el orden recibido.
 for l in select value from jsonb_array_elements(p->'lineas') loop
  n:=n+1;
  update alexmar.lineas_venta set seccion=nullif(trim(coalesce(l->>'seccion','')),'')
  where venta_id=ident and orden=n and seccion is distinct from nullif(trim(coalesce(l->>'seccion','')),'');
 end loop;
 return ident;
end $$;

-- Salidas de stock atribuidas a una venta: emisión, vínculo de pendientes y ediciones.
create function alexmar.salida_neta_venta(p_venta uuid,p_variante uuid) returns numeric
language sql stable security definer set search_path=pg_catalog,alexmar as $$
 select coalesce(sum(m.cantidad),0) from alexmar.movimientos_stock m
 where m.variante_id=p_variante and (m.idempotencia='venta:'||p_venta||':'||p_variante
  or m.idempotencia like 'edicion-venta:'||p_venta||':%'
  or m.idempotencia in(select 'pendiente-stock:'||l.id from alexmar.lineas_venta l where l.venta_id=p_venta))
$$;
revoke all on function alexmar.salida_neta_venta(uuid,uuid) from public,anon,authenticated;

-- Anular devuelve la salida neta realmente registrada, incluidas las ediciones posteriores.
create or replace function public.anular_venta(p_id uuid,p_motivo text,p_reembolso boolean default false) returns void language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare doc alexmar.ventas;etiqueta text;pagado numeric;
begin
 perform alexmar.exigir(array['administrador']);
 select * into doc from alexmar.ventas where id=p_id for update;
 if not found then raise exception 'Venta no encontrada.';end if;
 if doc.estado='anulada' then return;end if;
 if length(trim(coalesce(p_motivo,'')))<5 then raise exception 'Indica un motivo de al menos cinco caracteres.';end if;
 if doc.estado='confirmada' then
  select coalesce(sum(monto),0) into pagado from alexmar.pagos_venta where venta_id=p_id;
  if pagado>0 and not coalesce(p_reembolso,false) then raise exception 'Confirma que has revertido el cobro o entregado el reembolso.';end if;
  etiqueta:='V-'||lpad(doc.numero::text,greatest(6,length(doc.numero::text)),'0');
  if doc.descontar_stock then
   perform v.id from alexmar.variantes v where v.id in(
    select m.variante_id from alexmar.movimientos_stock m where m.idempotencia like 'venta:'||p_id||':%' or m.idempotencia like 'edicion-venta:'||p_id||':%'
     or m.idempotencia in(select 'pendiente-stock:'||l.id from alexmar.lineas_venta l where l.venta_id=p_id)
   ) order by v.id for update;
   insert into alexmar.movimientos_stock(variante_id,cantidad,motivo,usuario_id,idempotencia)
   select s.variante_id,-s.neto,'Anulación '||etiqueta||': '||p_motivo,auth.uid(),'anulacion:'||p_id||':'||s.variante_id
   from(select m.variante_id,sum(m.cantidad) neto from alexmar.movimientos_stock m
    where m.idempotencia like 'venta:'||p_id||':%' or m.idempotencia like 'edicion-venta:'||p_id||':%'
     or m.idempotencia in(select 'pendiente-stock:'||l.id from alexmar.lineas_venta l where l.venta_id=p_id)
    group by m.variante_id having sum(m.cantidad)<0)s;
  end if;
  if doc.cliente_id is not null then
  insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,moneda,monto,venta_id)
  values(doc.cliente_id,'ABONO',now(),'Anulación factura '||etiqueta||': '||p_motivo,'USD',doc.total,p_id);
  end if;
  if pagado>0 then
   if doc.cliente_id is not null then
   insert into alexmar.movimientos_cuenta(cliente_id,tipo,fecha,descripcion,moneda,monto,venta_id)
   values(doc.cliente_id,'CARGO',now(),'Reversión cobros '||etiqueta,'USD',pagado,p_id);
   end if;
   insert into alexmar.pagos_venta(venta_id,tipo,monto,metodo,usuario_id) values(p_id,'reversion',-pagado,'Otro',auth.uid());
  end if;
 end if;
 update alexmar.ventas set estado='anulada',motivo_anulacion=p_motivo,anulado=now(),version=version+1 where id=p_id;
end $$;

-- Líneas de las facturas visibles en la página del historial del cliente.
create function public.lineas_cuenta_cliente(p_cliente uuid,p_movimientos uuid[]) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
begin
 perform alexmar.exigir(array['administrador']);
 if coalesce(array_length(p_movimientos,1),0)>100 then raise exception 'Consulta como máximo 100 movimientos.';end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
  'movimiento_id',m.id,'venta_id',v.id,'numero',v.numero,'version',v.version,'estado',v.estado,'total',v.total::text,
  'editable',v.estado='confirmada' and v.condicion='credito' and v.cliente_id=p_cliente,
  'lineas',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'variante_id',l.variante_id,'descripcion',l.descripcion,
    'cantidad',l.cantidad::text,'precio',l.precio::text,'importe',l.importe::text,'seccion',l.seccion,'clase_linea',l.clase_linea,
    'fija',exists(select 1 from alexmar.altas_pendientes a where a.id=l.id) or exists(select 1 from alexmar.productos_sin_cargar q where q.linea_id=l.id and q.estado='resuelto'))
   order by l.orden) from alexmar.lineas_venta l where l.venta_id=v.id),'[]'::jsonb)) order by m.fecha,m.id)
  from alexmar.movimientos_cuenta m join alexmar.ventas v on v.id=m.venta_id
  where m.cliente_id=p_cliente and m.id=any(p_movimientos) and m.tipo='CARGO' and m.activo and m.descripcion like 'Factura %'),'[]'::jsonb);
end $$;

-- Editar productos de una factura a crédito ya cargada, sin anular ni reemitir.
create function public.editar_factura_cuenta(p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare ident uuid:=nullif(p->>'id','')::uuid;clave uuid:=nullif(p->>'clave','')::uuid;
 firma text:=encode(sha256(convert_to(p::text,'UTF8')),'hex');anterior alexmar.ediciones_factura;doc alexmar.ventas;
 l jsonb;vieja alexmar.lineas_venta;variante alexmar.variantes;x_cantidad numeric;x_precio numeric;sub numeric:=0;pagado numeric;
 n integer:=0;ids uuid[]:='{}';x_linea uuid;x_clase text;x_seccion text;x_descripcion text;antes jsonb;etiqueta text;
 cargo_id uuid;cargos integer;saldo_antes numeric;saldo_despues numeric;r record;deseado numeric;aplicado numeric;fisico numeric;reservado numeric;
begin
 perform alexmar.exigir(array['administrador']);
 if ident is null or clave is null or octet_length(p::text)>200000 then raise exception 'Identifica la factura y el cambio.';end if;
 perform pg_advisory_xact_lock(7061511);perform pg_advisory_xact_lock(hashtextextended(clave::text,833));
 select * into anterior from alexmar.ediciones_factura e where e.id=clave;
 if found then
  if anterior.firma<>firma or anterior.venta_id<>ident then raise exception 'Este cambio ya se guardó con otros datos.';end if;
  return jsonb_build_object('id',ident,'total',anterior.total_nuevo::text);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(ident::text,817));
 select * into doc from alexmar.ventas v where v.id=ident for update;
 if not found then raise exception 'Factura no encontrada.';end if;
 if doc.estado<>'confirmada' or doc.condicion<>'credito' or doc.cliente_id is null then raise exception 'Solo se editan facturas vigentes cargadas a la cuenta de un cliente.';end if;
 if doc.version is distinct from nullif(p->>'version','')::integer then raise exception 'La factura cambió mientras editabas. Recarga y vuelve a intentarlo.';end if;
 if jsonb_typeof(p->'lineas') is distinct from 'array' or jsonb_array_length(p->'lineas') not between 1 and 200 then raise exception 'La factura debe conservar entre 1 y 200 productos. Para quitarla completa, anúlala.';end if;
 perform c.id from alexmar.clientes c where c.id=doc.cliente_id for update;
 etiqueta:='V-'||lpad(doc.numero::text,greatest(6,length(doc.numero::text)),'0');
 select coalesce(jsonb_agg(to_jsonb(x)-'importe' order by x.orden),'[]') into antes from alexmar.lineas_venta x where x.venta_id=ident;
 -- Revisión íntegra antes de escribir.
 for l in select value from jsonb_array_elements(p->'lineas') loop
  n:=n+1;
  if length(trim(coalesce(l->>'seccion','')))>120 then raise exception 'Fila %: el separador admite hasta 120 caracteres.',n;end if;
  if length(trim(coalesce(l->>'descripcion','')))>500 then raise exception 'Fila %: nombre demasiado largo.',n;end if;
  x_cantidad:=alexmar.numero_migracion(l->>'cantidad');x_precio:=alexmar.numero_migracion(l->>'precio');
  if x_cantidad is null or x_cantidad<=0 or x_cantidad>=100000000 or x_cantidad<>round(x_cantidad,4) then raise exception 'Fila %: cantidad positiva, menor a 100 millones y hasta cuatro decimales.',n;end if;
  if x_precio is null or x_precio<0 or x_precio>=10000000000000000 or (x_precio=0 and not doc.permite_gratis) then raise exception 'Fila %: indica un precio positivo.',n;end if;
  x_linea:=nullif(l->>'id','')::uuid;
  if x_linea is not null then
   select * into vieja from alexmar.lineas_venta x where x.id=x_linea and x.venta_id=ident;
   if not found then raise exception 'Fila %: el producto ya no pertenece a esta factura. Recarga.',n;end if;
   if x_linea=any(ids) then raise exception 'Fila %: producto repetido.',n;end if;
   ids:=ids||x_linea;
   if nullif(l->>'variante_id','') is not null and (l->>'variante_id')::uuid is distinct from vieja.variante_id then raise exception 'Fila %: para cambiar el producto del inventario, quita la fila y agrega el producto nuevo.',n;end if;
   if vieja.variante_id is null and trim(coalesce(l->>'descripcion',''))='' then raise exception 'Fila %: escribe el nombre del producto o servicio.',n;end if;
  elsif nullif(l->>'variante_id','') is not null then
   perform v.id from alexmar.variantes v join alexmar.productos a on a.id=v.producto_id where v.id=(l->>'variante_id')::uuid and a.activo;
   if not found then raise exception 'Fila %: producto inexistente o inactivo.',n;end if;
  elsif trim(coalesce(l->>'descripcion',''))='' then raise exception 'Fila %: escribe el nombre del producto o servicio.',n;
  end if;
  sub:=sub+x_cantidad*x_precio;
 end loop;
 if doc.descuento>sub then raise exception 'El descuento de la factura supera el nuevo subtotal.';end if;
 select coalesce(sum(g.monto),0) into pagado from alexmar.pagos_venta g where g.venta_id=ident;
 if sub-doc.descuento<greatest(pagado,doc.abono) then raise exception 'Esta factura ya tiene pagos por % USD; el nuevo total no puede quedar por debajo. Corrige primero el abono.',greatest(pagado,doc.abono)::text;end if;
 -- Filas quitadas: no se pueden quitar las ya completadas en inventario.
 for vieja in select * from alexmar.lineas_venta x where x.venta_id=ident and not(x.id=any(ids)) loop
  if exists(select 1 from alexmar.altas_pendientes a where a.id=vieja.id) or exists(select 1 from alexmar.productos_sin_cargar q where q.linea_id=vieja.id and q.estado='resuelto') then
   raise exception '«%» ya se completó en el inventario y no se puede quitar. Corrige su cantidad o precio, o anula la factura.',vieja.descripcion;
  end if;
  delete from alexmar.productos_sin_cargar q where q.linea_id=vieja.id;
  delete from alexmar.lineas_venta x where x.id=vieja.id;
 end loop;
 update alexmar.lineas_venta x set orden=x.orden+100000 where x.venta_id=ident;
 n:=0;
 for l in select value from jsonb_array_elements(p->'lineas') loop
  n:=n+1;
  x_cantidad:=alexmar.numero_migracion(l->>'cantidad');x_precio:=alexmar.numero_migracion(l->>'precio');
  x_seccion:=nullif(trim(coalesce(l->>'seccion','')),'');x_linea:=nullif(l->>'id','')::uuid;
  if x_linea is not null then
   select * into strict vieja from alexmar.lineas_venta x where x.id=x_linea;
   x_clase:=vieja.clase_linea;
   if vieja.variante_id is null and not exists(select 1 from alexmar.productos_sin_cargar q where q.linea_id=vieja.id and q.estado='resuelto') then
    x_clase:=case when l->>'clase_linea'='servicio' then 'servicio' when l->>'clase_linea' in('producto','producto_pendiente') then 'producto_pendiente' else vieja.clase_linea end;
   end if;
   update alexmar.lineas_venta x set orden=n,cantidad=x_cantidad,precio=x_precio,seccion=x_seccion,clase_linea=x_clase,
    descripcion=case when vieja.variante_id is null then trim(l->>'descripcion') else vieja.descripcion end,
    precio_personalizado=case when vieja.variante_id is null then vieja.precio_personalizado else x_precio is distinct from (select v.precio from alexmar.variantes v where v.id=vieja.variante_id) end
   where x.id=x_linea;
   if x_clase='producto_pendiente' then
    insert into alexmar.productos_sin_cargar as q(linea_id,venta_id) values(x_linea,ident) on conflict(linea_id) do update set estado='pendiente' where q.estado='anulado';
   elsif x_clase='servicio' then delete from alexmar.productos_sin_cargar q where q.linea_id=x_linea and q.estado<>'resuelto';
   end if;
  else
   x_linea:=gen_random_uuid();
   if nullif(l->>'variante_id','') is not null then
    select * into strict variante from alexmar.variantes v where v.id=(l->>'variante_id')::uuid;
    select a.nombre||case when variante.nombre<>'Principal' then ' · '||variante.nombre else '' end into strict x_descripcion from alexmar.productos a where a.id=variante.producto_id;
    x_clase:='producto';
   else
    x_descripcion:=trim(l->>'descripcion');
    x_clase:=case when l->>'clase_linea'='servicio' then 'servicio' else 'producto_pendiente' end;
   end if;
   insert into alexmar.lineas_venta(id,venta_id,orden,variante_id,descripcion,cantidad,precio,precio_personalizado,clase_linea,seccion)
   values(x_linea,ident,n,nullif(l->>'variante_id','')::uuid,x_descripcion,x_cantidad,x_precio,
    case when nullif(l->>'variante_id','') is null then false else x_precio is distinct from variante.precio end,x_clase,x_seccion);
   if x_clase='producto_pendiente' then insert into alexmar.productos_sin_cargar(linea_id,venta_id) values(x_linea,ident);end if;
  end if;
 end loop;
 -- Stock: llevar la salida neta de esta venta exactamente a las cantidades nuevas.
 if doc.descontar_stock then
  for r in select y.variante_id from(
    select x.variante_id from alexmar.lineas_venta x where x.venta_id=ident and x.variante_id is not null
    union select m.variante_id from alexmar.movimientos_stock m where m.idempotencia like 'venta:'||ident||':%' or m.idempotencia like 'edicion-venta:'||ident||':%'
     or m.idempotencia in(select 'pendiente-stock:'||x.id from alexmar.lineas_venta x where x.venta_id=ident))y order by y.variante_id loop
   perform v.id from alexmar.variantes v where v.id=r.variante_id for update;
   select -coalesce(sum(x.cantidad),0) into deseado from alexmar.lineas_venta x where x.venta_id=ident and x.variante_id=r.variante_id;
   aplicado:=alexmar.salida_neta_venta(ident,r.variante_id);
   if deseado<>aplicado then
    if deseado<aplicado then
     select coalesce(sum(m.cantidad),0) into fisico from alexmar.movimientos_stock m where m.variante_id=r.variante_id;
     select coalesce(sum(s.cantidad),0) into reservado from alexmar.reservas s where s.variante_id=r.variante_id and s.estado='activa';
     if fisico-reservado<aplicado-deseado then raise exception 'Existencia disponible insuficiente para aumentar «%».',(select x.descripcion from alexmar.lineas_venta x where x.venta_id=ident and x.variante_id=r.variante_id order by x.orden limit 1);end if;
    end if;
    insert into alexmar.movimientos_stock(variante_id,cantidad,motivo,usuario_id,idempotencia)
    values(r.variante_id,deseado-aplicado,'Edición factura '||etiqueta,auth.uid(),'edicion-venta:'||ident||':'||clave||':'||r.variante_id);
   end if;
  end loop;
 end if;
 -- Cuenta: el cargo de la factura refleja el total nuevo.
 select count(*),(array_agg(m.id))[1] into cargos,cargo_id from alexmar.movimientos_cuenta m
 where m.venta_id=ident and m.cliente_id=doc.cliente_id and m.tipo='CARGO' and m.activo and m.descripcion like 'Factura %' and coalesce(m.origen,'') not in('correccion_abono','traslado_cargo_credito');
 if cargos<>1 then raise exception 'El cargo de esta factura en la cuenta requiere revisión. No se guardó ningún cambio.';end if;
 select coalesce(sum(case m.tipo when 'CARGO' then m.monto when 'ABONO' then -m.monto else 0 end),0) into saldo_antes from alexmar.movimientos_cuenta m where m.cliente_id=doc.cliente_id and m.activo and m.moneda='USD';
 update alexmar.movimientos_cuenta m set monto=sub-doc.descuento where m.id=cargo_id;
 update alexmar.ventas v set subtotal=sub,total=sub-doc.descuento,version=v.version+1,
  firma=encode(sha256(convert_to(coalesce(doc.firma,'')||':edicion:'||clave::text,'UTF8')),'hex') where v.id=ident;
 select coalesce(sum(case m.tipo when 'CARGO' then m.monto when 'ABONO' then -m.monto else 0 end),0) into saldo_despues from alexmar.movimientos_cuenta m where m.cliente_id=doc.cliente_id and m.activo and m.moneda='USD';
 if saldo_despues<>saldo_antes+(sub-doc.descuento)-doc.total then raise exception 'La edición no concilia el saldo del cliente. No se guardó ningún cambio.';end if;
 insert into alexmar.ediciones_factura(id,venta_id,firma,version_anterior,total_anterior,total_nuevo,lineas_anteriores,lineas_nuevas,usuario_id)
 values(clave,ident,firma,doc.version,doc.total,sub-doc.descuento,antes,
  (select coalesce(jsonb_agg(to_jsonb(x)-'importe' order by x.orden),'[]') from alexmar.lineas_venta x where x.venta_id=ident),auth.uid());
 return jsonb_build_object('id',ident,'total',(sub-doc.descuento)::text);
end $$;

-- La ficha de la factura muestra también los separadores.
do $$declare f text;begin
 f:=pg_get_functiondef('public.ficha_venta(uuid)'::regprocedure);
 if strpos(f,'''clase_linea'',l.clase_linea,')=0 then raise exception 'Versión inesperada de ficha_venta.';end if;
 f:=replace(f,'''clase_linea'',l.clase_linea,','''clase_linea'',l.clase_linea,''seccion'',l.seccion,');
 execute f;
end $$;

revoke all on function public.lineas_cuenta_cliente(uuid,uuid[]),public.editar_factura_cuenta(jsonb) from public,anon;
grant execute on function public.lineas_cuenta_cliente(uuid,uuid[]),public.editar_factura_cuenta(jsonb) to authenticated;
commit;
