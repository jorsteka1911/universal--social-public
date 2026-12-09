# SEMILLA SOCIAL GYSTE — Diseño del sistema de comunidad inicial

**Objetivo (decisión de Jorge, 2026-12-09):** que nadie que se registre en
GYSTE encuentre una red social vacía. Se siembra una comunidad inicial de
**100 perfiles de demostración ficticios** con contenido e interacciones
propias, que se retira progresivamente, **1 a 1**, a medida que entran
usuarios reales. Nada de esto toca el comportamiento de la aplicación
para los usuarios reales: la semilla es *datos marcados*, no código nuevo
en el cliente.

**Reglas innegociables aplicadas**

- Ningún perfil demo suplanta a una persona real: nombres ficticios,
  biografías inventadas y **caras fotorrealistas generadas por IA de
  personas que no existen** (ninguna foto de personas reales).
- Toda fila demo lleva `is_demo = true` en el modelo de datos y toda
  interacción demo queda distinguible en los datos y en las estadísticas.
- La identificación de la semilla vive en el **modelo de datos y en el
  panel de administración** (decisión actualizada de Jorge, 2026-12-09);
  las cuentas oficiales se presentan como lo que son: cuentas temáticas
  de GYSTE («GYSTE Poesía», «GYSTE Mente», …).
- La sustitución **desactiva, nunca borra**: es reversible en todo
  momento, y sus salvaguardas abortan si el plan tocara una sola fila que
  no sea demo.
- Jamás se borra un perfil real ni una publicación de un usuario real:
  el mecanismo solo puede operar sobre filas con `is_demo = true`.
- Sin correos de terceros, sin mensajes no solicitados, sin gastos: todo
  el material se genera en local.

## 1. Arquitectura

```
generar_semilla.py ──> datos/semilla.json ──> (revisión) ──> datos/semilla.sql
 (stdlib, semilla        datos/perfiles_foto.json                │
  determinista)          avatares/*.jpg (88 caras IA)            v
                         avatars-graficos/*.png (reserva)   Supabase (ChatGPT)

modulos/gyste-semilla-sustitucion-v01.mjs  (lógica pura: calcula planes)
modulos/gyste-semilla-panel-v01.mjs        (lógica pura: stats + acciones)
```

- **Generador** (`generar_semilla.py`): crea perfiles, contenido e
  interacciones con IDs UUID deterministas (uuid5 con namespace propio):
  regenerar produce exactamente los mismos datos, y el SQL es
  idempotente (`ON CONFLICT DO NOTHING`).
- **Módulos de lógica pura** (`.mjs`, datos inyectados, sin efectos): el
  integrador los conecta a Supabase; aquí solo calculan y devuelven
  planes/operaciones. Es el mismo patrón que los paquetes anteriores.
- **Integración en la app**: ninguna. Los perfiles demo son filas
  normales con `is_demo = true` y un estado `activo`; la app no necesita
  saber que existen, salvo que el integrador decida ocultar en el cliente
  los perfiles demo inactivos (ver §5).

## 2. Modelo de datos

Campos que la semilla necesita (migración aditiva incluida en
`datos/semilla.sql`, todo con `DEFAULT false` para que lo real nazca en
`false`):

| Tabla (auditada) | Campo nuevo | Uso |
|---|---|---|
| `gyste_profiles` | `is_demo boolean` | marca del perfil |
| `posts` | `is_demo boolean` | marca de la publicación |
| `gyste_follows` | `is_demo boolean` | marca del seguimiento demo |
| `gyste_stories` | `is_demo boolean` | marca de la historia demo |

En `datos/semilla.json`, cada perfil lleva además:

- `tipo`: `"oficial"` (12 cuentas temáticas) o `"personal"` (88).
- `tema`, `personalidad`, `intereses`, `sexo`, `edad` (coherencia del
  avatar y del contenido).
- `avatar_tipo`: `"foto_ia_inexistente"` (los 88 personales) o
  `"grafico_codigo"` (los 12 oficiales, cuentas institucionales: su
  avatar es el gráfico de marca generado por código, no una cara).
- `avatar` / `avatar_grafico`: rutas de la foto y de la reserva gráfica.
- El **estado activo/inactivo** de la sustitución NO vive en la semilla:
  lo gestiona el integrador (columna o tabla de estado; ver SUPOSICIÓN 4).

Contenido generado (cifras reales de esta ejecución):

- **100 perfiles**: 12 oficiales + 88 personales (7–8 por tema).
- **278 publicaciones, las 278 con texto único** (verificado por el
  generador): combinatoria de aperturas, fragmentos curados por tema,
  cierres y un tercer estilo que parte de los intereses del perfil, de
  modo que cada perfil publica distinto según su tema y personalidad.
- **24 historias con encuesta** (2 por tema, con votos demo repartidos).
- **462 comentarios** entre perfiles, **2.615 likes**, **1.194
  reacciones** y **815 relaciones de seguimiento**, todo con
  `is_demo = true` y entre perfiles demo.

Los 12 temas: amor y poesía, psicología, espiritualidad, misterios y
extraterrestres, ciencia y tecnología, deportes, humor, música,
naturaleza, cultura cubana y española, inteligencia artificial y
curiosidades internacionales.

## 3. Avatares

- **88 caras fotorrealistas generadas por IA** (una por perfil personal)
  en `avatares/<usuario>.jpg`, cada una con un prompt coherente con el
  perfil (sexo, edad 19–67, origen cubano/español/latinoamericano,
  rasgos y presentación), guardados en `datos/perfiles_foto.json` con su
  marca `generado: true`. Son personas **inexistentes**: no se usó
  ninguna foto ni referencia real. Muestra verificada visualmente.
- **12 avatares gráficos de marca** para las cuentas oficiales
  (institucionales) y **100 avatares gráficos de reserva** (uno por
  perfil) en `avatars-graficos/`, generados por código (degradado +
  motivos geométricos + iniciales, PNG escrito con la biblioteca
  estándar): si una cara no pudiera subirse, el perfil nunca queda sin
  avatar.
- **Nota de transferencia**: los JPG/PNG son binarios y no viajan por el
  mecanismo de subida de texto a GitHub. Quedan en
  `~/workspace/gyste-semilla-social/avatares/` (88 JPG, ~45 MB en total)
  para que ChatGPT los suba al bucket de avatares; los prompts permiten
  regenerar cualquier cara, y los gráficos se regeneran ejecutando
  `generar_semilla.py`.

## 4. Sustitución progresiva (algoritmo)

Regla de Jorge, forma simple **1 a 1**: cada usuario real activo retira
un perfil personal demo.

```
objetivoPersonalesActivos = max(0, min(totalPersonales, totalPersonales − realesActivos))
```

| Reales activos | Personales demo activos | Total demo visible (con oficiales) |
|---:|---:|---:|
| 0 | 88 | 100 |
| 25 | 63 | 75 |
| 50 | 38 | 50 |
| 75 | 13 | 25 |
| 88 | 0 | 12 |
| 100 | 0 | 12 (solo oficiales) |

- **Definición propuesta de «usuario real activo» — DECISIÓN A
  CONFIRMAR**: cuenta real (`is_demo = false`) con al menos una sesión o
  actividad en los últimos 30 días. Si la app no puede medir actividad,
  alternativa aceptable: total de cuentas reales registradas. Jorge y
  ChatGPT deben fijar una; el módulo recibe el conteo ya calculado y no
  depende de cuál se elija.
- **Orden de desactivación**: primero los personales **menos activos**
  (menor `actividad`; desempate por última actividad más antigua y por
  id, determinista). **Nunca** las cuentas oficiales.
- **Reversibilidad**: si el conteo de reales baja, el plan reactiva
  primero a los personales más activos. Desactivar = `activo = false`;
  el perfil y todo su contenido quedan intactos y recuperables.
- **Salvaguardas (doble capa, probadas)**:
  1. `planSustitucion` aborta con error `SALVAGUARDA_NO_DEMO` si la
     entrada contiene **cualquier** fila con `is_demo !== true`.
  2. `aplicarPlan` aborta si el plan apunta a un id inexistente, a un
     perfil no demo o a una cuenta oficial.
  3. El módulo es lógica pura: calcula planes, no ejecuta nada; la
     persistencia es decisión del integrador, que debe aplicar el plan
     solo sobre filas demo (la condición `is_demo = true` debe ir
     también en el `WHERE` de cualquier UPDATE real).

## 5. Panel de administración

Lógica en `modulos/gyste-semilla-panel-v01.mjs`; la interfaz que la
consume (descripción para el integrador):

- **Resumen**: usuarios reales activos (con la definición elegida),
  personales demo activos/inactivos, objetivo actual y si la sustitución
  está «al día» (`estadoSustitucion`).
- **Estadísticas siempre separadas** (`estadisticasSeparadas`): dos
  columnas —reales y demo— de usuarios, publicaciones, comentarios,
  likes y seguidores. Una fila cuenta como demo si lleva `is_demo` o si
  su autor es demo; ninguna cifra mezcla ambas columnas y ninguna fila
  se cuenta dos veces.
- **Lista de perfiles demo** con su estado y acciones individuales
  (`accionPerfilDemo`): activar/desactivar; si es una cuenta oficial, la
  acción devuelve una **advertencia** (la sustitución automática nunca
  la toca; sería una decisión manual del administrador).
- **Acciones por lote** (`accionLote`): todo-o-nada — valida todos los
  ids antes de devolver operaciones; un solo id no demo aborta el lote
  entero sin plan parcial.
- El panel **no puede** tocar perfiles reales: cualquier intento aborta
  con `SALVAGUARDA_NO_DEMO`.

## 6. Integración propuesta para ChatGPT

1. Revisar las SUPOSICIONES de §7 y ajustar el SQL donde difieran.
2. Ejecutar `datos/semilla.sql` (migración aditiva + perfiles +
   publicaciones + seguidores) en la rama de pruebas.
3. Subir los 88 JPG de `avatares/` al bucket de avatares y mapear
   `avatar_url` (ruta lógica `demo-avatars/<usuario>.jpg` en el SQL).
4. Insertar historias/encuestas, comentarios, likes y reacciones desde
   `datos/semilla.json` con las tablas reales (ver SUPOSICIÓN 3),
   siempre con `is_demo = true` o autor demo verificable.
   **Fechas de las historias (corrección 2026-12-09):** las historias
   NO llevan `created_at`/`expires_at` absolutos en el JSON (con la
   fecha fija original nacían ya caducadas). Llevan marcas relativas
   `creada_hace_horas` (1..20) y `duracion_horas` (24); al insertar:
   `created_at = now() - creada_hace_horas`, `expires_at = created_at
   + duracion_horas`. Así nacen siempre frescas, se cargue la semilla
   cuando se cargue.
5. Decidir dónde vive el estado `activo` de los perfiles demo
   (SUPOSICIÓN 4) y cómo lo respeta el cliente: como mínimo, un perfil
   demo desactivado no debe aparecer en «Para ti», sugerencias,
   buscador ni listados; su contenido histórico puede quedar visible
   donde ya fue enlazado, según criterio de ChatGPT/Jorge.
6. Conectar el conteo de reales activos y el panel a los módulos `.mjs`
   (o portar su lógica) y ejecutar el protocolo en vivo: registrar
   cuentas reales de prueba y comprobar la retirada 1 a 1.

## 7. SUPOSICIONES A CONFIRMAR (no son hechos)

1. **Columnas de `gyste_profiles`** (`user_id, display_name, username,
   avatar_url`): tomadas del contrato auditado en el trabajo de push;
   si difieren, solo cambia la sección 2 del SQL.
2. **`posts.audience = 'public'`**: la columna `audience` consta en el
   `POST_COLUMNS` auditado; el valor concreto para público debe
   confirmarlo ChatGPT (el dominio exacto de audiencias sigue abierto
   desde el paquete de encuestas).
3. **Tablas de encuestas de historias, comentarios, likes y
   reacciones**: sus nombres exactos dependen del SQL de encuestas
   r105/r106 y del modelo de comentarios; por eso esos datos viajan en
   JSON y el SQL no los inserta todavía.
4. **Dónde vive el estado activo/inactivo de un perfil demo**: no
   consta una columna de estado en `gyste_profiles`; el integrador debe
   elegir (columna nueva `demo_activo`, tabla aparte o el mecanismo de
   desactivación de cuentas que ya exista). El módulo trabaja con un
   campo `activo` abstracto.
5. **`actividad` de cada perfil demo** (para el orden de desactivación):
   el integrador puede calcularla de sus publicaciones/interacciones
   demo o asignarla; el módulo solo necesita un número comparable.
6. **Ruta del bucket de avatares**: `demo-avatars/<usuario>.jpg` es una
   ruta lógica; el bucket real auditado para imágenes de perfil es
   `gyste-profile-images` (trabajo de Reels), a confirmar por ChatGPT.

## 8. Pruebas ejecutadas

- Generador ejecutado de verdad: cifras de §2 (100 perfiles, 278 textos
  únicos verificados por conjunto, 24 historias, 462 comentarios, 2.615
  likes, 1.194 reacciones, 815 seguidores, 100 avatares gráficos).
- 88/88 caras generadas y renombradas a su perfil; muestra verificada
  visualmente (retratos fotorrealistas coherentes con edad/sexo/rasgos).
- Node: `node --test tests/sustitucion.test.mjs tests/panel.test.mjs`
  → **13/13** (umbrales 0/25/50/75/100 en cadena, oficiales intocables,
  reversibilidad completa, salvaguardas anti-fila-real en cálculo, en
  aplicación y en lote, estadísticas separadas sin doble conteo,
  entradas inválidas, no-mutación de entradas).
- Node: `node --test tests/historias.test.mjs` → **4/4** (corrección
  2026-12-09: las 24 historias son demo, ninguna lleva fechas
  absolutas, todas llevan marcas relativas válidas y ninguna nace
  caducada en ningún instante de inserción simulado).
- **No ejecutado**: el SQL (no hay Postgres en este entorno), la
  inserción real en Supabase y cualquier verificación en vivo — eso es
  de ChatGPT, como en los paquetes anteriores.

## 9. Limitaciones honestas

- Los textos son originales pero generados por combinatoria curada:
  variedad real (278 únicos) sin ser redacción humana individual; si
  Jorge quiere, una segunda fase puede enriquecer los temas con más
  fragmentos sin tocar el sistema.
- Las caras son coherentes con los atributos del perfil a nivel de
  prompt; no se verificaron las 88 una a una (muestra sí).
- La semilla no crea cuentas de autenticación (auth.users): el
  integrador debe decidir cómo nacen los usuarios demo en Supabase Auth
  sin correos de terceros (p. ej., usuarios internos creados por la vía
  administrativa de Supabase). **Sin esa pieza, los perfiles no pueden
  existir como usuarios**; queda marcada como el primer punto de
  integración, no resuelta aquí.
- Contenido audiovisual demo: no se genera en este paquete (las
  historias son de texto con encuesta); producir Reels demo es trabajo
  de JORDAYKAT/JORSTEKA cuando Jorge lo priorice.
