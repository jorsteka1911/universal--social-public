# GYSTE — continuidad 2026-12-13

Preservar todas las funciones, diseño, datos y producción. No contratar servicios sin autorización. DeepSeek recomendó modularización incremental, RLS, pruebas de regresión, previews y revisión WebRTC/TURN; sus hipótesis de causas requieren verificación.

Rama: qa/gyste-stabilization-20261213. Blob original index.html: 76e5f67878c99a7d24b796f612ed897a913ddd34. Control estructural de 16 funciones: d9a3012e050f16fa5c175cc19e42d8758e812e76. Workflow: c544a3c9e3534ae64e5ff7eb2c8b7cadb257be3c.

Primera ejecución: baseline, offline privacy y Android PWA correctos; regression y creative status fallaron por el mismo test de navegación de llamadas (window is not defined). Creative: 33/34. El test ejecutaba un fragmento HTML en VM sin window ni document.addEventListener. Se añadieron esos mocks sin retirar aserciones ni cambiar la app, commit 9e0dc9222820bdfca8a0128e77fb96ea2a9e72c5. Reejecución pendiente de comprobar.

Siguiente: comprobar resultados CI, investigar otros fallos sin debilitar tests, auditar RLS y credenciales sin modificar datos, inventariar módulos, diseñar pruebas de navegador y dos usuarios, modularizar incrementalmente en rama QA. No declarar llamadas reales verificadas por tests simulados. Semilla Social sigue en código original; no modificarla en esta fase. No promover a producción sin verificación.
