-- APLICADA el 19/12/2026 con autorización expresa del propietario.
-- Tabla antigua public.perfiles (id, nombre, correo): 0 filas, sin uso en la app,
-- sin funciones, vistas, disparadores ni claves foráneas que dependan de ella.
-- Antes: perfiles_lectura_publica FOR SELECT TO anon, authenticated USING (true)
--        (cualquiera, incluso sin cuenta, podía leer nombre y correo).
-- Ahora: solo una persona con sesión puede leer SU propia fila.
-- No destructivo: no borra filas ni columnas.
-- Probado con ROLLBACK: anon ve 0 filas; A ve solo su fila; A no ve ni modifica la de B;
-- sin restos de prueba (filas_total=0).
ALTER POLICY perfiles_lectura_publica ON public.perfiles
  TO authenticated
  USING ((select auth.uid()) = id);
