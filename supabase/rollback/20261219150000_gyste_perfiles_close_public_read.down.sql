-- Reversión de 20261219150000_gyste_perfiles_close_public_read.sql
-- Devuelve la regla a su estado anterior (lectura pública). Usar solo si algo dependiera de ella.
ALTER POLICY perfiles_lectura_publica ON public.perfiles
  TO anon, authenticated
  USING (true);
