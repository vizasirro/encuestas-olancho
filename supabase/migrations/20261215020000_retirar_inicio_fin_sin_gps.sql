-- Se aplica después de publicar el cliente con GPS para cerrar las rutas heredadas.
drop function if exists public.iniciar_encuesta_asignada(bigint);
drop function if exists public.finalizar_encuesta(uuid);
