-- Ninguna encuesta nueva puede iniciar hasta que el Administrador General configure
-- las coordenadas del establecimiento. Las sesiones antiguas pueden finalizar.
create or replace function public.encuestas_exigir_geocerca_al_iniciar()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
begin
  if new.designacion_id is not null and not exists(
    select 1
    from public.catalogo_establecimientos_encuestas c
    where c.codigo=new.establecimiento_codigo
      and c.latitud is not null
      and c.longitud is not null
  ) then
    raise exception 'La geocerca del establecimiento aún no ha sido configurada por el Administrador General.';
  end if;
  return new;
end;
$$;

drop trigger if exists encuestas_exigir_geocerca_al_iniciar on public.encuestas_sesiones;
create trigger encuestas_exigir_geocerca_al_iniciar
before insert on public.encuestas_sesiones
for each row execute function public.encuestas_exigir_geocerca_al_iniciar();

revoke all on function public.encuestas_exigir_geocerca_al_iniciar() from public, anon, authenticated;
