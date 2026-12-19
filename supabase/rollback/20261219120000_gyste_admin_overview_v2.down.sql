-- Reversión sin borrar: retira el acceso a la v2 (el panel vuelve a la v1 automáticamente).
revoke execute on function public.gyste_admin_account_overview_v2() from authenticated;
revoke execute on function gyste_private.admin_account_overview_v2() from authenticated;
-- Para restaurar el search_path anterior de las funciones de historias:
-- alter function public.gyste_story_visible(uuid) reset search_path;
-- alter function public.gyste_story_visible_for(public.gyste_stories, uuid) reset search_path;
