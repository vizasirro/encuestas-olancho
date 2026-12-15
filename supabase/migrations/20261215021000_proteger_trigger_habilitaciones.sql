-- La función es exclusiva del trigger; no debe exponerse como RPC.
revoke all on function public.encuestas_crear_habilitacion_designacion() from public, anon, authenticated;
