-- Reversión r208: deja de anotar (quita los disparadores de denuncias y ocultaciones).
-- El registro ya escrito SE CONSERVA (son pruebas); no se borra ninguna tabla.
drop trigger if exists gyste_modlog_reports on public.gyste_reports;
drop trigger if exists gyste_modlog_hidden on public.gyste_hidden_posts;
