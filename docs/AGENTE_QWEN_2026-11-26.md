# EMMA PC: Qwen como agente conversacional

Estado de implementación y continuidad, 26/11/2026.

## Cambio principal

El cliente de PC envía `agent: true`. Antes de despertar Qwen, un enrutador local separa respuestas inmediatas, conversación y operaciones. Reconoce familias amplias de variantes para INSERT, SELECT, UPDATE y DELETE, elige los recursos nombrados y no extrae ni ejecuta valores. Qwen recibe la solicitud completa únicamente cuando hace falta conversar o preparar una propuesta. Los identificadores de herramientas describen capacidades reales; no limitan las formas de pedirlas. La API anterior se conserva por compatibilidad. Android todavía requiere trasladar y comprobar estos cambios.

Saludos, agradecimientos, despedidas y aclaraciones por falta de acción o dominio se resuelven con cero llamadas al modelo. Una conversación general usa una única llamada liviana sin SQLite. Una operación inequívoca evita la inferencia que antes elegía recursos y pasa directamente al planificador con el dominio y la clase CRUD detectados; por lo tanto, normalmente baja de dos inferencias a una. Preguntas como «¿qué tareas terminé?» se conservan como lectura y las negaciones o preguntas explicativas no se convierten en acciones.

No se añadió una lista de expresiones de hora a la interpretación principal. Se retiró el módulo experimental de formatos flexibles. El modelo recibe el mensaje completo, la fecha local actual, un calendario calculado de referencia (sin analizar frases del usuario), la conversación reciente, las expresiones aprendidas y documentación sobre los formatos internos. Debe convertir lo que entienda a esos formatos. El esquema JSON de respuesta define el protocolo de comunicación, no un repertorio cerrado de intenciones o frases.

Una solicitud completa debe dar una propuesta completa, sin volver a pedir valores presentes. Si falta información real, Qwen pregunta en el chat. Una corrección vuelve al modelo con la propuesta anterior. La aceptación explícita autoriza la propuesta revisada; no autoriza cambios futuros.

## Alcance y ejecución

- Todas las tablas de EMMA se pueden inspeccionar. Los datos de habilidades tienen escritura; auditoría y estado interno se consultan y se modifican mediante las funciones correspondientes del sistema.
- Qwen puede proponer SELECT, WITH, INSERT, UPDATE, DELETE y REPLACE, hasta ocho sentencias por propuesta. No necesita que exista una acción predefinida para cada combinación de filtros, agregación o cambio de datos.
- Las herramientas existentes permiten funciones que no son SQL: documentos, configuración, voz, interfaz y demás capacidades implementadas. Una herramienta adecuada se prefiere a reconstruir su comportamiento por SQL.
- El modelo propone; EMMA no ejecuta ciegamente su respuesta. Se simula la propuesta en una SQLite independiente en memoria, con límites de tiempo y memoria, relaciones e invariantes verificadas.
- El chat muestra los registros y valores que cambiarían. El usuario puede confirmar, cancelar o corregir. `ver detalle SQL` muestra la propuesta técnica pendiente.
- Al confirmar se aplican exactamente los registros revisados, mediante parámetros y una transacción. No se vuelve a ejecutar SQL aleatorio contra la base personal. Cambios concurrentes sobre los registros afectados invalidan la propuesta; mensajes nuevos ajenos a esos registros no la invalidan.
- Hay auditoría aditiva de cambios SQL confirmados. Los borradores caducan a los cinco minutos y no sobreviven al reinicio.
- Consultas SQL y herramientas también requieren confirmación en esta revisión. La conversación sin acciones puede responder directamente.

Los límites que permanecen son de integridad y autorización: no finalizar un carrito vacío, no duplicar gastos, mantener coherentes las compras finalizadas y no borrar otro mes cuando se pidió este mes. No se habilitan DDL, archivos del equipo, carga de extensiones ni conexiones arbitrarias desde SQL. El modelo conserva acceso a las capacidades de EMMA; esto no equivale a control irrestricto del sistema operativo.

El tour sigue siendo una guía: los ejemplos se pueden editar, el usuario elige sus datos y el avance observa la operación real. En demostración se utiliza otra SQLite y se bloquean integraciones externas reales. Las acciones, aclaraciones y confirmaciones permanecen en el chat.

## Archivos principales

| Archivo | Responsabilidad |
|---|---|
| backend/request-router.cjs | Filtro local, variantes CRUD, errores frecuentes, saludos y selección de dominios |
| backend/sql-agent.cjs | Contexto de Qwen, protocolo, propuestas, correcciones, confirmación y auditoría |
| backend/sql-data.cjs | Esquema real, diferencias entre registros y validación de datos/SQL |
| backend/sql-preview-worker.cjs | Simulación aislada de propuestas |
| backend/skill-catalog.json | Catálogo compartido y documentación de tablas, campos, unidades y JSON |
| backend/server.cjs | Ruta principal del agente y puente a herramientas nativas existentes |
| backend/conversation-skills.cjs, backend/skill-router.cjs | Compatibilidad y respuestas contextuales de clientes anteriores |
| frontend/src/App.jsx | Cliente PC con agente y conversación sin formularios automáticos |
| frontend/src/guided-tour.mjs, frontend/src/TourChatCard.jsx | Avance por operaciones efectivas y sugerencia de confirmar |

## Verificación y matriz

Las pruebas con modelo simulado comprueban el protocolo y la aplicación de las operaciones; no demuestran por sí solas la capacidad lingüística del modelo real.

| Funcionalidad | Implementación | Verificación |
|---|---|---|
| PC filtra localmente antes de Qwen y conserva el planificador para operaciones reales | Sí | API con banderas reales; el modelo simulado falla si se intenta reclasificar recursos |
| Saludos y pedidos incompletos sin llamada al modelo | Sí | Respuesta `local`/`router` con `modelCalls: 0` |
| Variantes CRUD y errores ortográficos frecuentes | Sí | Pruebas de INSERT, SELECT, UPDATE, DELETE y operaciones múltiples |
| Extraer todos los valores y no guardar antes de confirmar | Sí | Variantes horarias con modelo simulado; prueba real indicada debajo |
| SQL nuevo, sin enumerar cada operación posible | Sí | Inserciones, modificaciones, consultas y eliminaciones selectivas |
| Borrar tres de cinco y conservar el resto | Sí | API, navegador y SQLite independiente |
| Vaciar carrito de este mes conservando otro mes | Sí | Pruebas automatizadas y Qwen real |
| Cancelación, conflictos y fallo sin cambios parciales | Sí | Pruebas automatizadas |
| Reparación de SQL rechazado mediante error enviado a Qwen | Sí | Prueba de reparación y agotamiento de reintentos; hasta tres propuestas |
| Herramienta nativa después de confirmación | Sí | Configuración de voz por API |
| Tour avanza con SQL confirmado | Sí | Navegador, tarea y consulta posteriores |
| Sin menús automáticos por acción | Sí | Navegador: cero formularios/tarjetas de operación automáticos |
| Vista móvil del cliente web sin desbordamiento horizontal | Sí | Navegador, 390 × 844 |
| Demostración no toca datos personales | Sí | Pruebas API y navegador con bases independientes |
| Migración a aplicación Android | Pendiente | Fuera de esta estabilización de PC |
| Comprensión perfecta de cualquier frase por el modelo pequeño | No garantizable | Ver limitaciones |

Última batería completa: 306/306 pruebas aprobadas. Compilación de frontend aprobada. La comprobación del navegador también confirmó ausencia de errores de ejecución, confirmación única y conservación de productos de otro mes.

## Actualización de fluidez y contexto (28/11/2026)

- Una habilidad local se busca en cualquier parte del mensaje antes de llamar a Qwen. Las variantes de crear, registrar, anotar, agregar, guardar, consultar, editar, completar y eliminar incluyen conjugaciones, voseo y errores frecuentes.
- La frase completa «hoy necesito que crees una tarea para mí, sobre estudiar álgebra mañana a las 19:00» abre directamente el borrador de tarea con descripción, fecha y hora, sin llamada al modelo.
- Si existe un borrador activo, ese estado tiene prioridad absoluta sobre el enrutador. Respuestas como «repasar álgebra», «mañana», «a las 20» o «en transporte» continúan la operación en curso; solo una cancelación explícita la descarta.
- Para conversación abierta, Qwen recibe hasta los últimos cinco mensajes válidos más el mensaje actual. El contexto está limitado en tamaño, sirve para resolver referencias y no constituye autorización para repetir operaciones anteriores.
- El cliente muestra etapas en tiempo real: búsqueda local, interpretación local, consulta al modelo, validación y simulación. Las respuestas conversacionales de Qwen se escriben por fragmentos mientras se generan.
- La cancelación detiene la lectura del cliente, la petición del backend, la inferencia de Ollama y, si corresponde, el proceso de simulación. No se aplican cambios parciales.
- Antes de planificar con Qwen se inspeccionan solo el esquema y una muestra acotada de las tablas relevantes; el snapshot completo se toma recién para la simulación segura. Esto evita que la latencia crezca con toda la base.

No se retiraron confirmaciones, validaciones, límites de memoria ni tiempos máximos. Esos controles no reducen la inteligencia del modelo: protegen los datos y permiten cancelar. La mejora proviene de evitar inferencias redundantes, entregar contexto pertinente y reservar Qwen para los casos que realmente lo necesitan.

Prueba real de Qwen: generó SQL para quitar los cinco productos del carrito del mes actual; antes de confirmar había cinco, después cero y el producto de otro mes se conservó. Duración aproximada: 82 segundos. Se utilizó una base temporal, no la personal.

Prueba real final de tarea completa: «nueva tarea estudiar para mañana a las 7 P.M.» produjo fecha `2026-11-27T19:00:00`. Había cero tareas antes de confirmar; después de «Sí» había una con esa fecha y hora. La prueba comprobó los valores, no solamente la existencia de una respuesta, y utilizó otra base temporal. Duración: 80 segundos aproximadamente.

Durante el ajuste hubo propuestas con columnas inventadas y errores de protocolo: EMMA las rechazó sin modificar registros. También hubo una fecha SQL válida pero semánticamente equivocada en un ensayo aislado. La validación SQL no puede detectar por sí sola todos los malentendidos del modelo. Se reforzó el protocolo y la referencia de calendario en el contexto y la repetición final pasó. La descripción del ensayo real conservó las palabras del horario; la documentación del campo ahora explica que la actividad y la planificación pertenecen a campos distintos, pero la concisión de esa descripción todavía merece una comprobación real adicional.

Evidencias: [batería automatizada](evidencias/agente-qwen-pruebas-2026-11-26.log), [propuesta en escritorio](evidencias/agente-qwen-agent-complete-task.png), [eliminación selectiva](evidencias/agente-qwen-agent-selective-sql.png) y [cliente móvil](evidencias/agente-qwen-agent-mobile.png). Las capturas del navegador utilizaron el modelo simulado para comprobar la interfaz; las pruebas reales del modelo son las descritas arriba.

## Ejecutar y probar

1. Reiniciar EMMA mediante `iniciar-emma.cmd` y recargar la ventana del navegador para cargar el cliente nuevo. Mantener Ollama local disponible con `qwen2.5:1.5b`.
2. Para probar sin datos personales, iniciar `/ayuda comenzar` y comprobar la franja «Demostración · datos aislados».
3. Escribir una tarea propia con descripción, fecha y hora juntas. Revisar la propuesta y confirmar o corregir por el chat.
4. Crear varios productos y pedir borrar un subconjunto identificable; si se pide «tres de cinco» sin indicar cuáles, EMMA debe preguntar.
5. Pedir «limpia todo el carrito de este mes», revisar los registros y confirmar. Finalizar la demostración para eliminar sus datos.

Verificación de desarrollo: `npm --prefix backend test` y `npm --prefix frontend run build`, desde la raíz del proyecto.

## Límites y continuidad

Se mantiene el modelo instalado `qwen2.5:1.5b`, sin descargar otro ni aumentar sus parámetros. Darle contexto y herramientas permite más operaciones; no transforma su capacidad intrínseca. En esta PC las pruebas reales son lentas y el modelo puede inventar columnas o propuestas inválidas. EMMA las comprueba y solicita reparación; si los tres intentos fallan, informa el fallo sin ejecutar. No debe presentarse como comprensión universal ni como rendimiento instantáneo.

El aprendizaje conserva asociaciones confirmadas en SQLite, sin reentrenar Qwen. El agente recibe esas asociaciones como contexto. La oferta automática de aprender que tenía el flujo anterior no se ha verificado en todos los recorridos de este nuevo agente; requiere una prueba dedicada antes de declarar paridad completa con ese comportamiento.

Ninguna prueba de este trabajo requiere limpiar o reemplazar la base personal. Los scripts de verificación crean bases independientes y las eliminan al terminar. Si se retoma el desarrollo, priorizar variaciones reales de fechas/importes y la concisión del campo de descripción, medir latencia del modelo instalado y verificar aprendizaje confirmado en el nuevo flujo antes de portar a Android.
