-- Reversión de r221. Cierra el acceso y conserva los datos: la app sigue funcionando con la copia de cada teléfono.
begin;
revoke all on public.gyste_page_follows from authenticated;
commit;
