-- Reversión de las preferencias de avisos (deja de filtrar; conserva la tabla con las elecciones guardadas).
begin;
drop trigger if exists gyste_notice_prefs_filter_v1 on public.gyste_notifications;
drop function if exists gyste_private.notice_prefs_filter_v1();
commit;
