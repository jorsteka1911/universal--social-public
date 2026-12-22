-- Reversión r210: deja de aceptar etiquetas y visualizaciones nuevas. Conserva todos los datos (no se borra ninguna tabla).
revoke insert on public.gyste_post_labels from authenticated;
revoke execute on function public.gyste_register_view_v1(uuid) from authenticated;
