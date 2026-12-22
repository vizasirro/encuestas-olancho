create schema if not exists encuestas_privado;
revoke all on schema encuestas_privado from public, anon, authenticated;
create table encuestas_privado.geocercas_auditoria (
 id bigint generated always as identity primary key,
 establecimiento_codigo text not null,
 usuario_id uuid not null,
 usuario_nombre text,
 rol text not null,
 fecha timestamptz not null default now(),
 anterior jsonb not null,
 nuevo jsonb not null
);
alter table encuestas_privado.geocercas_auditoria enable row level security;
revoke all on encuestas_privado.geocercas_auditoria from public, anon, authenticated;
create index geocercas_auditoria_codigo_fecha on encuestas_privado.geocercas_auditoria(establecimiento_codigo, id desc);
create function encuestas_privado.puede_georreferenciar(p public.perfiles,c public.catalogo_establecimientos_encuestas)
returns boolean language sql stable set search_path='' as $$
select coalesce(p.activo and c.activo and case p.rol
 when 'ADMIN_GENERAL' then true
 when 'ADMIN_ENCUESTAS' then true
 when 'JEFE_ENCUESTADORES' then true
 when 'CONSULTA_ECOR' then c.ecor=p.alcance_ecor
 when 'CONSULTA_MUNICIPAL' then c.municipio=p.alcance_municipio
 when 'CONSULTA_ESTABLECIMIENTO' then c.codigo=p.alcance_establecimiento_codigo
 when 'DIRECTOR_HOSPITALARIO' then c.hospital and case when p.alcance_establecimiento_codigo is not null then c.codigo=p.alcance_establecimiento_codigo else c.nombre=p.alcance_hospital_nombre end
 else false end,false);
$$;
revoke all on function encuestas_privado.puede_georreferenciar(public.perfiles,public.catalogo_establecimientos_encuestas) from public, anon, authenticated;
create or replace function public.configurar_geocerca_establecimiento(p_codigo text,p_latitud double precision,p_longitud double precision,p_radio_m integer)
returns void language plpgsql security definer set search_path='' as $$
declare p public.perfiles; c public.catalogo_establecimientos_encuestas; v_radio integer;
begin
 if auth.uid() is null then raise exception 'Autenticación requerida'; end if;
 select * into p from public.perfiles where id=auth.uid() and activo;
 select * into c from public.catalogo_establecimientos_encuestas where codigo=p_codigo and activo for update;
 if not encuestas_privado.puede_georreferenciar(p,c) then raise exception 'No tiene permiso para georreferenciar este establecimiento'; end if;
 if p_latitud is null or p_longitud is null or p_latitud not between -90 and 90 or p_longitud not between -180 and 180 or (p_latitud=0 and p_longitud=0) then raise exception 'Coordenadas no válidas'; end if;
 v_radio:=case when p.rol='ADMIN_GENERAL' then p_radio_m else c.radio_autorizado_m end;
 if v_radio is null or v_radio not between 25 and 1000 then raise exception 'Radio no válido'; end if;
 if (c.latitud,c.longitud,c.radio_autorizado_m) is not distinct from (p_latitud,p_longitud,v_radio) then return; end if;
 update public.catalogo_establecimientos_encuestas set latitud=p_latitud,longitud=p_longitud,radio_autorizado_m=v_radio where id=c.id;
 insert into encuestas_privado.geocercas_auditoria(establecimiento_codigo,usuario_id,usuario_nombre,rol,anterior,nuevo)
 values(c.codigo,p.id,p.nombre,p.rol,jsonb_build_object('latitud',c.latitud,'longitud',c.longitud,'radio',c.radio_autorizado_m),jsonb_build_object('latitud',p_latitud,'longitud',p_longitud,'radio',v_radio));
end;$$;
revoke all on function public.configurar_geocerca_establecimiento(text,double precision,double precision,integer) from public, anon;
grant execute on function public.configurar_geocerca_establecimiento(text,double precision,double precision,integer) to authenticated;
create function public.obtener_establecimientos_georreferenciables()
returns table(codigo text,nombre text,ecor text,municipio text,hospital boolean,latitud double precision,longitud double precision,radio_autorizado_m integer,actualizado_at timestamptz,actualizado_por text)
language sql stable security definer set search_path='' as $$
select c.codigo,c.nombre,c.ecor,c.municipio,c.hospital,c.latitud,c.longitud,c.radio_autorizado_m,a.fecha,a.usuario_nombre
from public.perfiles p join public.catalogo_establecimientos_encuestas c on encuestas_privado.puede_georreferenciar(p,c)
left join lateral(select x.fecha,x.usuario_nombre from encuestas_privado.geocercas_auditoria x where x.establecimiento_codigo=c.codigo order by x.id desc limit 1) a on true
where auth.uid() is not null and p.id=auth.uid()
order by c.municipio,c.nombre;
$$;
revoke all on function public.obtener_establecimientos_georreferenciables() from public, anon;
grant execute on function public.obtener_establecimientos_georreferenciables() to authenticated;
create or replace function public.encuestas_exigir_geocerca_al_iniciar()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.designacion_id is not null and not exists(select 1 from public.catalogo_establecimientos_encuestas c where c.codigo=new.establecimiento_codigo and c.activo and c.latitud is not null and c.longitud is not null) then
 raise exception 'El establecimiento no tiene coordenadas oficiales. Solicite a un usuario autorizado que lo georreferencie antes de iniciar.';
 end if;
 return new;
end;$$;
