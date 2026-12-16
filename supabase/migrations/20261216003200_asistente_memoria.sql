-- SQL 032 · Asistente Alex: memoria, aprender otros nombres y resumen del negocio.
-- Aplicar una sola vez después de SQL 031. Crea la memoria de Alex («Alex, recuerda que…»),
-- una función para que Alex aprenda cómo llamas a un producto (lo agrega a sus «otros nombres»)
-- y un resumen de solo lectura del negocio (deudas, más vendidos, ventas por mes).
-- No cambia precios, existencias, ventas ni cuentas.
begin;
do $$begin
 if to_regprocedure('public.control_ventas(jsonb)') is null then raise exception 'Aplica primero SQL 029 y 030.';end if;
 if to_regprocedure('alexmar.recordar_nombre_vinculado()') is null then raise exception 'Aplica primero SQL 031 (otro nombre).';end if;
end $$;

create table alexmar.asistente_memoria(
 id uuid primary key,
 texto text not null check(length(trim(texto)) between 3 and 300),
 usuario_id uuid not null references auth.users,
 creado timestamptz not null default clock_timestamp(),
 borrado timestamptz,borrado_por uuid references auth.users
);
create index asistente_memoria_activa on alexmar.asistente_memoria(creado) where borrado is null;
alter table alexmar.asistente_memoria enable row level security;
revoke all on alexmar.asistente_memoria from public,anon,authenticated;
create trigger auditar after insert or update or delete on alexmar.asistente_memoria for each row execute function alexmar.auditar();

-- Lo que Alex recuerda (lo más reciente primero).
create function public.asistente_memoria() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
begin
 perform alexmar.exigir(array['administrador','ventas']);
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'texto',texto,'creado',creado) order by creado desc),'[]')
  from (select * from alexmar.asistente_memoria where borrado is null order by creado desc limit 100) m);
end $$;

-- «Alex, recuerda que…». El id evita guardarlo dos veces.
create function public.asistente_recordar(p jsonb) returns uuid
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare ident uuid:=nullif(p->>'id','')::uuid;t text:=regexp_replace(trim(coalesce(p->>'texto','')),'\s+',' ','g');
begin
 perform alexmar.exigir(array['administrador']);
 if ident is null then raise exception 'Identifica el recuerdo.';end if;
 if length(t) not between 3 and 300 then raise exception 'Lo que Alex debe recordar debe tener de 3 a 300 caracteres.';end if;
 perform pg_advisory_xact_lock(hashtextextended('asistente_memoria',832));
 if exists(select 1 from alexmar.asistente_memoria where id=ident) then return ident;end if;
 if (select count(*) from alexmar.asistente_memoria where borrado is null)>=100 then
  raise exception 'Alex ya recuerda 100 cosas. Borra alguna antes de agregar otra.';end if;
 insert into alexmar.asistente_memoria(id,texto,usuario_id) values(ident,t,auth.uid());
 return ident;
end $$;

-- Olvidar: queda marcado, no se borra.
create function public.asistente_olvidar(p_id uuid) returns void
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
begin
 perform alexmar.exigir(array['administrador']);
 update alexmar.asistente_memoria set borrado=clock_timestamp(),borrado_por=auth.uid() where id=p_id and borrado is null;
 if not found then raise exception 'Ese recuerdo no existe o ya se borró.';end if;
end $$;

-- Cuando corriges el producto en la tarjeta de Alex, lo que dijiste se suma a los «otros nombres».
create function public.asistente_aprender_nombre(p_variante uuid,p_nombre text) returns boolean
language plpgsql security definer set search_path=pg_catalog,alexmar as $$
declare escrito text:=regexp_replace(trim(coalesce(p_nombre,'')),'\s+',' ','g');producto uuid;actual text;
begin
 perform alexmar.exigir(array['administrador']);
 if length(escrito) not between 3 and 80 then return false;end if;
 select producto_id into producto from alexmar.variantes where id=p_variante;
 if producto is null then raise exception 'Producto no encontrado.';end if;
 select alexmar.normalizar(nombre||' '||alias) into actual from alexmar.productos where id=producto;
 if strpos(' '||actual||' ',' '||alexmar.normalizar(escrito)||' ')>0 then return false;end if;
 update alexmar.productos set alias=left(trim(alias||case when trim(alias)='' then '' else ', ' end||escrito),2000) where id=producto;
 return true;
end $$;

-- Resumen de solo lectura para que Alex responda con los números del negocio.
create function public.asistente_resumen() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,alexmar as $$
declare hoy date:=(now() at time zone 'America/Caracas')::date;r jsonb;
begin
 perform alexmar.exigir(array['administrador','ventas']);
 with saldos as(
  select cliente_id,sum(case tipo when 'CARGO' then monto when 'ABONO' then -monto else 0 end) saldo
  from alexmar.movimientos_cuenta where activo and moneda='USD' group by cliente_id
 ),
 vendidos as(
  select l.descripcion,sum(l.cantidad) cantidad,sum(l.importe) importe,count(distinct v.id) ventas
  from alexmar.ventas v join alexmar.lineas_venta l on l.venta_id=v.id
  where v.estado='confirmada' and v.emitido>=(hoy-30)::timestamp at time zone 'America/Caracas'
  group by l.descripcion
 ),
 meses as(
  select to_char(v.emitido at time zone 'America/Caracas','YYYY-MM') mes,v.tienda,v.condicion,sum(v.total) total,count(*) ventas
  from alexmar.ventas v
  where v.estado='confirmada' and v.emitido>=(date_trunc('month',hoy)-interval '5 months')::timestamp at time zone 'America/Caracas'
  group by 1,2,3
 )
 select jsonb_build_object(
  'fecha',hoy,
  'por_cobrar',(select coalesce(sum(saldo),0) from saldos where saldo>0)::text,
  'clientes_que_deben',(select count(*) from saldos where saldo>0.005),
  'mas_deben',(select coalesce(jsonb_agg(jsonb_build_object('cliente',c.nombre,'debe',round(s.saldo,2)::text) order by s.saldo desc),'[]')
    from (select * from saldos where saldo>0.005 order by saldo desc limit 15) s join alexmar.clientes c on c.id=s.cliente_id),
  'mas_vendidos_30_dias',(select coalesce(jsonb_agg(jsonb_build_object('producto',descripcion,'cantidad',trim(to_char(cantidad,'FM999999990.##')),'importe',round(importe,2)::text,'ventas',ventas) order by importe desc),'[]')
    from (select * from vendidos order by importe desc limit 20) x),
  'ventas_por_mes',(select coalesce(jsonb_agg(jsonb_build_object('mes',mes,'tienda',tienda,'condicion',condicion,'total',round(total,2)::text,'ventas',ventas) order by mes,tienda,condicion),'[]') from meses)
 ) into r;
 return r;
end $$;

revoke all on function public.asistente_memoria(),public.asistente_recordar(jsonb),public.asistente_olvidar(uuid),
 public.asistente_aprender_nombre(uuid,text),public.asistente_resumen() from public,anon;
grant execute on function public.asistente_memoria(),public.asistente_recordar(jsonb),public.asistente_olvidar(uuid),
 public.asistente_aprender_nombre(uuid,text),public.asistente_resumen() to authenticated;
commit;
