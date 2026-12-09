# Sustitución reversible de la Semilla Social — implementación y verificación

Entrega de Muse (2026-12-09) · Módulo `modulos/gyste-semilla-sustitucion-v02.mjs`

## 1. Las reglas de Jorge, tal como quedan implementadas

1. **1 a 1 a la subida:** por cada usuario real **activo** que se
   incorpora, se desactiva UN personaje virtual **personal**:
   `personalesActivos = max(88 − realesActivos, 0)`.
2. **Simetría a la bajada:** si los usuarios reales activos
   disminuyen, se **reincorpora** un personaje previamente
   desactivado, hasta volver al objetivo. La operación es la misma
   fórmula en las dos direcciones: el plan compara activos actuales
   contra objetivo y emite `desactivar` o `reactivar` según el signo.
3. **Nunca se elimina nada:** el mecanismo solo cambia el estado
   activo/inactivo del perfil del personaje. El personaje, sus
   publicaciones y sus fotografías no se borran jamás por esta vía —
   el plan ni siquiera tiene campos para tocarlos, y la prueba de
   invariantes lo verifica.
4. **Las 12 cuentas temáticas oficiales permanecen siempre activas:**
   no entran en ningún plan (la salvaguarda de la v01 aborta si un
   plan intenta tocar una oficial).
5. **Estadísticas reales y virtuales siempre separadas:** se reutiliza
   `estadisticasSeparadas` del panel de la semilla (v01, incluido en
   este paquete sin cambios); las cifras reales no se mueven al
   sustituir, y las publicaciones de un personaje desactivado siguen
   contando como demo (su contenido se conserva).
6. **El registro normal de usuarios no se toca:** la sustitución es
   un cálculo por lotes, ajeno y posterior al alta. Ningún alta real
   espera, se bloquea ni se condiciona por ella. Y la identificación
   interna `is_demo` es la base de todo el mecanismo (la salvaguarda
   aborta el cálculo entero si una sola fila de entrada no es demo).

## 2. Revisión del módulo existente: qué cubría y qué le faltaba

La v01 (`gyste-semilla-sustitucion-v01.mjs`, incluida en este paquete
byte a byte) ya cubría más de lo que el encargo sospechaba:

- ✅ La escala completa 0/25/50/75/100 y la fórmula general.
- ✅ **La dirección de reincorporación ya existía**: si los activos
  están por debajo del objetivo, el plan emite `reactivar`. Faltaba
  probarla extremo a extremo en un recorrido subida→bajada (hecho en
  esta entrega) y documentar su orden como contrato.
- ✅ La doble salvaguarda anti-fila-real (`SALVAGUARDA_NO_DEMO` en el
  cálculo y en `aplicarPlan`).
- ❌ **Faltaba la definición operativa de «activo» como código**: la
  v01 recibía `realesActivos` como un número traído de fuera. La v02
  añade `contarRealesActivos` / `esUsuarioRealActivo` (abajo).
- ❌ Faltaba un verificador de invariantes del plan pensado para el
  momento de persistirlo: la v02 añade `verificarInvariantesPlan`.

La v02 **extiende** la v01 importándola (sin lógica paralela): todo
lo que la v01 exporta se reexporta igual, así que el panel del motor
de interacción, que ya importa `planSustitucion` de la v01, sigue
funcionando sin tocarlo.

## 3. Definición operativa de «usuario real activo» (propuesta)

La misma que ya constaba como propuesta en el DISENO.md de la
semilla, ahora implementada y probada:

> Cuenta **no demo** cuya última actividad —la mayor entre
> `ultima_actividad` y `creado_en`, para que un recién registrado
> cuente como activo desde su alta— cae dentro de los **últimos 30
> días**. Sin ninguna marca temporal, no cuenta como activa
> (conservador: no se retiran personajes sin evidencia).

Queda como **propuesta a confirmar por ChatGPT** si en producción
mide la actividad de otra forma; la ventana es un parámetro
(`ventanaDias`, 30 por defecto) y el conteo es una función pura: si
su definición difiere, solo cambia quién alimenta el conteo, no el
mecanismo.

## 4. Orden determinista (contrato)

- **Desactivación:** primero los personales **menos activos**
  (actividad ascendente; desempates: última actividad más antigua
  primero; después, por id). Son los que menos se notan al salir.
- **Reincorporación:** el orden **inverso** — los más activos
  primero. En un recorrido subida→bajada por el mismo camino, el
  conjunto que vuelve es exactamente el que salió (probado: bajada
  100→40 reincorpora 48, empezando por el más activo de los
  retirados, y la bajada a 0 devuelve el estado inicial íntegro).

## 5. Dónde vive el estado (SQL, escrito y NO ejecutado)

`sql/gyste-demo-activo-v01.sql` (+ rollback): una columna aditiva
`gyste_profiles.demo_activo boolean NOT NULL DEFAULT true` y un
índice parcial sobre las filas demo.

- Solo tiene significado en filas `is_demo = true`; en filas reales
  se ignora (y la salvaguarda impide que entren en un plan).
- `DEFAULT true`: los personajes nacen activos, incluidos los que
  cree el disparador de alta de ChatGPT, que no conoce la columna.
- Desactivar = `demo_activo = false` en la fila del personaje;
  reincorporar = volver a `true`. Nada más se escribe.
- Se prefirió la columna a una tabla aparte porque el cliente de
  GYSTE necesita filtrar los demo inactivos en listados y buscador
  leyendo `gyste_profiles`; una tabla en un esquema no expuesto no
  sería legible por la app. El contenido histórico de un personaje
  desactivado puede quedar visible (decisión de producto ya anotada
  en el DISENO de la semilla); lo que la sustitución retira es la
  presencia activa del perfil, no su rastro.

## 6. Pruebas (reales, node --test)

`tests/sustitucion-reversible.test.mjs` — **7/7**:

1. `contarRealesActivos`: de 7 cuentas mixtas cuentan 3 (demo nunca;
   >30 días no; recién registrado sí; sin marcas no).
2. Subida 0→1→25→100 con desactivaciones exactas (el primer real
   retira al personal menos activo) y las 12 oficiales intactas.
3. Bajada 100→40→0: reincorporación de los mismos que salieron, en
   el orden documentado, y estado final idéntico al inicial.
4. El plan solo contiene cambios de estado de perfiles personales
   demo; `verificarInvariantesPlan` rechaza un plan con una oficial
   o con una clave de borrado.
5. Salvaguarda: una fila no demo aborta el cálculo
   (`SALVAGUARDA_NO_DEMO`); `aplicarPlan` se niega a tocar oficiales.
6. Idempotencia: mismo conteo dos veces → el segundo plan es vacío.
   El conteo se hizo con `planSustitucionDesdeCuentas` desde cuentas
   crudas, no con un número traído a mano.
7. Estadísticas separadas antes y después de sustituir: las cifras
   reales no se mueven; las demo reflejan activos 100 → 75 con 25
   reales; las publicaciones demo se conservan.

## 7. Lo que queda en manos de ChatGPT para el vivo

- Aplicar la migración `demo_activo` (tras su revisión) y decidir el
  disparador del recálculo: un trabajo periódico (p. ej. diario) que
  cuente reales activos con la definición acordada, calcule el plan
  con este módulo y lo persista. **Nunca** enganchado al registro.
- Confirmar la definición de «activo» (ventana de 30 días) o indicar
  la suya para ajustar el parámetro.
- Confirmar en la #15 el primer ciclo real de sustitución con las
  cifras del panel (reales activos, personales activos, oficiales
  12/12) y las estadísticas separadas.
