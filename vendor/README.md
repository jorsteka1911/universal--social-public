# Bibliotecas servidas por GYSTE

Copias exactas (versión fija) de bibliotecas de terceros, servidas desde el mismo dominio de GYSTE
para no depender de un CDN externo al abrir la aplicación (conexiones lentas o bloqueadas, p. ej. desde Cuba)
y para que una versión nueva publicada en el CDN no cambie la aplicación sin pruebas.

| Archivo | Paquete npm | Versión | Licencia |
|---|---|---|---|
| `supabase-js-2.120.1.js` | `@supabase/supabase-js` (`dist/umd/supabase.js`) | 2.120.1 | MIT (`LICENSE-supabase-js.txt`) |
| `tus-js-client-4.3.1.min.js` | `tus-js-client` (`dist/tus.min.js`, sin la línea de sourcemap) | 4.3.1 | MIT (`LICENSE-tus-js-client.txt`) |

Para actualizar: `npm pack <paquete>@<versión>`, copiar el archivo con la versión en el nombre, cambiar la
referencia en `index.html`, `fundador.html` e `index_nuevo.html`, y ejecutar las pruebas.
