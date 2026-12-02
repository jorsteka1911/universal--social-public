 # Arquitectura cognitiva modular — 2026-12-02
Informe externo de 15 líneas; referencias y cifras no verificadas independientemente.
1 Metaaprendizaje Reptile/MAML: experimentar con datos sintéticos, no perfilar usuarios sin consentimiento.
2 Hebb: asociaciones autorizadas con decaimiento y límites; coocurrencia no implica causalidad.
3 Entropía: medir junto a exactitud, no prueba de emergencia.
4 Causalidad: redes bayesianas requieren supuestos y validación experimental.
5 Memoria episódica/semántica: interfaces propias, procedencia, permisos, borrado; evaluar Neuromem y compatibilidad real.
6 Simulación: escenarios reproducibles y trayectorias de decisiones.
7 Evolución: evaluar heurísticas aisladas, sin ejecución de código arbitrario ni cambios autónomos.
8 Multiagente: máquina de estados y permisos; LangGraph/CrewAI opcionales.
9 World models: contrato audiovisual y pruebas reales en paralelo.
10 Anticipación: evidencia múltiple, excepción crítica; no exigir tres señales siempre.
11 Arquitectura híbrida: puertos y adaptadores, módulos independientes.
12 FunSearch/EoH: corpus sintético de búsqueda y métricas de precisión/recall/latencia.
13 Replay: conocimiento versionado, corrección y borrado cuando proceda.
14 Homeostasis: medir latencia, solicitudes, bytes y presupuestos sin contratar infraestructura.
15 Verificación: estados pendiente/fallido/verificado, evidencias diferenciadas, revisión. Prototipo local gyste_verificacion.mjs, seis pruebas nuevas, 21/21 combinadas ejecutadas en Node. No ejecuta reparaciones ni autentica fuentes de evidencia; memoria temporal. No integrado en producción.
No se modifica GYSTE público ni Supabase. Próximo paso: persistencia y procedencia autenticada de evidencias, pruebas de integración. No activar pagos.
